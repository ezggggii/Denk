import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { tlYaz } from '../cekirdek/para.ts';
import { KURAL_TABLOLARI, type KuralTablosuAdi } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bildir, type Onem } from '../genel/bildirim.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { vergiTakvimi, yaklasanlar } from '../vergi/takvim.ts';
import { stopajKayitlari } from '../vergi/muhtasar.ts';
import { vadeListesi } from '../banka/cekSenet.ts';
import { faturalanmamisIrsaliyeler } from '../satis/siparis.ts';
import { lotDurumu, miktarYaz, stoklar, stokDurumu } from '../stok/stok.ts';
import { kuyruk } from '../belge/kuyruk.ts';
import { ebelgeler } from '../ebelge/entegrator.ts';
import { arsivBelgeleri } from '../belge/arsiv.ts';
import { dijitalDenetim } from '../rapor/denetim.ts';
import { kvkkUyarilari } from '../guvenlik/kvkk.ts';
import { gunAyYil } from '../genel/tarih.ts';
import { eFaturaGecisi } from '../vergi/ebelgeGecis.ts';
import { sgkBildirimleri } from '../bordro/bordro.ts';
import { gelenFaturaKontrolleri } from '../ebelge/gelenKontrol.ts';
import { tebligatUyarilari } from '../vergi/tebligat.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';

/**
 * Süre ve mevzuat uyarıları (hizmet: asistan.mevzuat-uyari). Program her açılışta ve günde bir kez uyarilariUret'i çalıştırır;
 * çıkan uyarılar bildirim kutusuna düşer (aynı uyarı iki kez üretilmez, anahtar sabittir).
 *
 * Kaynaklar: vergi takvimi (beyan ve ödeme günleri), çek-senet vadeleri, faturalanmamış irsaliyeler (7 gün), kritik stok, son kullanma tarihi,
 * okunamayan belgeler, reddedilen ya da hatalı e-belgeler, arşivdeki sözleşme tarihleri, dijital denetimin kritik bulguları ve KVKK
 * süreleri (başvuruya 30 gün, veri ihlalinde Kurul'a 72 saat).
 *
 * Mevzuat değişikliği: Resmî Gazete ve GİB duyuruları izlenir (izleme bağlantısı kullanıcının bilgisayarında çalışır), bulunan
 * değişiklik "kural önerisi" olarak kaydedilir. Öneri mali müşavir onayı olmadan hiçbir hesaba girmez; onaylanan öneri kural
 * tablosuna program güncellemesiyle (kaynak ve tarih bilgisiyle) eklenir. "Yeni kural doğrulanmadan uygulanmaz."
 */
export interface UyariOzeti { uretilen: number; toplam: number }

export function uyarilariUret(depo: TamDepo, bugun: string): UyariOzeti {
  let uretilen = 0, toplam = 0;
  const ekle = (anahtar: string, tur: string, baslik: string, metin: string, onem: Onem, hizmet: string, sonTarih?: string) => {
    toplam++;
    if (bildir(depo, { anahtar, tur, baslik, metin, onem, tarih: bugun, hizmet, ...(sonTarih ? { sonTarih } : {}) })) uretilen++;
  };
  const gunFarki = (t: string) => Math.round((Date.parse(t) - Date.parse(bugun)) / 86_400_000);

  const firma = firmaOku(depo);
  if (firma) {
    const yil = Number(bugun.slice(0, 4));
    const isveren = stopajKayitlari(depo).length > 0;
    const takvim = [...vergiTakvimi(firma, yil - 1, isveren), ...vergiTakvimi(firma, yil, isveren)];
    for (const t of yaklasanlar(takvim, bugun, 7)) {
      const g = gunFarki(t.sonGun);
      ekle(`takvim:${t.ad}:${t.donem}`, 'vergi-gunu', `${t.ad} (${t.donem})`, `Son gün ${gunAyYil(t.sonGun)}${g === 0 ? ', bugün' : `, ${g} gün kaldı`}`, g <= 2 ? 'kritik' : 'uyari', 'vergi.takvim', t.sonGun);
    }
  }
  const v = vadeListesi(depo, bugun, 7);
  for (const e of v.yaklasan) ekle(`evrak:${e.no}:vade`, 'cek-senet', `${e.seriNo} vadesi ${e.vade}`, `${tlYaz(e.tutar)} TL ${e.durum === 'verildi' ? 'ödenecek' : 'tahsil edilecek'}`, e.durum === 'verildi' ? 'kritik' : 'uyari', 'banka.cek-senet', e.vade);
  for (const e of v.gecmis) ekle(`evrak:${e.no}:gecti`, 'cek-senet', `${e.seriNo} vadesi geçti`, `${e.vade} vadeli ${tlYaz(e.tutar)} TL evrakın durumu güncellenmeli`, 'kritik', 'banka.cek-senet');
  for (const i of faturalanmamisIrsaliyeler(depo, bugun).filter(x => x.durum !== 'normal')) {
    ekle(`irsaliye:${i.no}:${i.durum}`, 'fatura-suresi', `${i.no} faturalanmalı`, `Sevkten ${i.gecenGun} gün geçti; fatura 7 gün içinde düzenlenir (VUK 231/5)`, i.durum === 'sure-gecti' ? 'kritik' : 'uyari', 'satis.siparis-irsaliye');
  }
  for (const s of stoklar(depo)) {
    if (s.kritikSeviye === undefined) continue;
    const d = stokDurumu(depo, s.kod, bugun);
    if (d.miktar <= s.kritikSeviye) ekle(`stok:${s.kod}:${bugun.slice(0, 7)}`, 'kritik-stok', `${s.ad} kritik seviyede`, 'Sipariş verme zamanı', 'uyari', 'stok.kart');
  }
  // Son kullanma tarihi: elde kalan lot 30 gün içinde dolacaksa uyarı, dolmuşsa kritik (satılmamalı, fire ya da iade).
  for (const s of stoklar(depo).filter(x => x.takip === 'lot')) for (const l of lotDurumu(depo, s.kod, undefined, bugun)) {
    if (!l.skt) continue;
    const g = gunFarki(l.skt);
    if (g < 0) ekle(`lot:${s.kod}:${l.no}:gecti`, 'son-kullanma', `${s.ad} ${l.no} son kullanma tarihi geçti`, `Eldeki miktar ${miktarYaz(l.miktar)}; satılmamalı, fire ya da iade olarak kaydedin`, 'kritik', 'stok.lot', l.skt);
    else if (g <= 30) ekle(`lot:${s.kod}:${l.no}:yaklasti`, 'son-kullanma', `${s.ad} ${l.no} son kullanma tarihi yaklaşıyor`, `${gunAyYil(l.skt)} (${g} gün kaldı); eldeki miktar ${miktarYaz(l.miktar)}`, g <= 7 ? 'kritik' : 'uyari', 'stok.lot', l.skt);
  }
  for (const b of kuyruk(depo, 'okunamadi')) ekle(`belge:${b.id}:okunamadi`, 'belge', 'Belge okunamadı', `${b.dosyaAdi ?? b.id} yeniden çekilmeli ya da elle girilmeli`, 'uyari', 'belge.durum');
  for (const e of ebelgeler(depo, 'belirsiz')) ekle(`ebelge:${e.faturaNo}:belirsiz`, 'e-belge', `${e.faturaNo} gönderim sonucu belirsiz`, 'Bağlantı koptu; program entegratöre sorup gerekirse aynı belge numarasıyla yeniden gönderecek. Faturayı yeniden kesmeyin.', 'uyari', 'ebelge.gonder-al');
  for (const e of [...ebelgeler(depo, 'red'), ...ebelgeler(depo, 'hata').filter(x => !x.geciciHata || !x.sonrakiDeneme)]) ekle(`ebelge:${e.faturaNo}:${e.durum}`, 'e-belge', `${e.faturaNo} e-belge ${e.durum === 'red' ? 'reddedildi' : 'gönderilemedi'}`, e.durum === 'red' ? 'Alıcı faturayı reddetti; iptal ya da düzeltme gerekir' : 'Entegratör hatası; yeniden gönderin', 'kritik', 'ebelge.gonder-al');
  for (const a of arsivBelgeleri(depo)) for (const t of a.onemliTarihler) {
    const g = gunFarki(t.tarih);
    if (g >= 0 && g <= 30) ekle(`arsiv:${a.no}:${t.tarih}`, 'belge-tarihi', `${a.ad}: ${t.aciklama}`, `${t.tarih} (${g} gün kaldı)`, g <= 7 ? 'kritik' : 'uyari', 'belge.diger', t.tarih);
  }
  for (const b of dijitalDenetim(depo, bugun).filter(x => x.seviye === 'kritik')) ekle(`denetim:${b.kod}:${b.baslik}`, 'denetim', b.baslik, b.ayrinti, 'kritik', b.hizmet);
  // e-Fatura / e-Defter geçiş eşiği (hizmet: ebelge.tur-kontrolu)
  if (firma) {
    const g = eFaturaGecisi(depo, bugun);
    if (g.durum !== 'gerekmez') ekle(`efatura-gecis:${bugun.slice(0, 4)}:${g.durum}`, 'e-belge', g.durum === 'yaklasiyor' ? 'e-Fatura eşiğine yaklaşıyorsunuz' : 'e-Fatura ve e-Defter zorunlu hâle geliyor', g.neden, g.durum === 'yaklasiyor' ? 'uyari' : 'kritik', 'ebelge.tur-kontrolu', g.eFaturaBaslangic);
  }
  // SGK işe giriş ve işten ayrılış bildirimleri (hizmet: bordro.sgk-bildirim)
  for (const b of sgkBildirimleri(depo, bugun)) {
    if (b.durum === 'zamaninda') continue;
    const kalan = gunFarki(b.sonGun);
    if (b.durum === 'bekliyor' && kalan > 3) continue;
    ekle(`sgk:${b.personel}:${b.tur}:${b.durum}`, 'sgk', `${b.ad}: SGK ${b.tur === 'giris' ? 'işe giriş' : 'işten ayrılış'} bildirgesi`, b.metin, b.durum === 'bekliyor' && kalan > 0 ? 'uyari' : 'kritik', 'bordro.sgk-bildirim', b.sonGun);
  }
  // Gelen e-Faturada sorun varsa 8 günlük yanıt süresi dolmadan (hizmet: ebelge.gelen-kontrol)
  for (const k of gelenFaturaKontrolleri(depo, bugun)) {
    ekle(`gelen-kontrol:${k.ettn}`, 'e-belge', `${k.satici} faturası ${k.no}: kontrol edin`, `${k.bulgular.map(b => b.metin).join(' ')} ${k.yol}`, k.bulgular.some(b => b.ciddi) ? 'kritik' : 'uyari', 'ebelge.gelen-kontrol', k.sonGun);
  }
  // Ortaklara borç (131) dönem sonunda bakiye veriyorsa adat faizi faturası hatırlatması (hizmet: rapor.adat)
  if (firma && /-(03|06|09|12)-(2[5-9]|3[01])$/.test(bugun)) {
    const b = hesapBakiyesi(depo.fisler(), '131', bugun);
    if (b > 0n) ekle(`adat:${bugun.slice(0, 7)}`, 'adat', 'Ortaklara borç hesabında bakiye var', `131 hesabı ${tlYaz(b)} TL borç bakiyesi veriyor. Dönem sonunda adat faizi hesaplayıp ortağa fatura kesin (KVK 13, örtülü kazanç); yoksa vergi incelemesinde faiz ve KDV cezalı istenir.`, 'uyari', 'rapor.adat');
  }
  const tb = tebligatUyarilari(depo, bugun); uretilen += tb; toplam += tb;
  const kvkk = kvkkUyarilari(depo, bugun);
  uretilen += kvkk; toplam += kvkk;
  return { uretilen, toplam };
}

// ── Mevzuat değişikliği önerileri ──
export type OneriDurumu = 'bekliyor' | 'onaylandi' | 'reddedildi' | 'uygulandi';
export interface KuralOnerisi {
  no: number; tablo: KuralTablosuAdi | 'yeni'; ozet: string; kaynak: string; yururluk: string;
  /** Kim buldu: izleme servisi, asistan ya da kullanıcı */
  bulan: string; durum: OneriDurumu; karar?: { kim: string; tarih: string; not: string };
}
const ONERI = 'kural-onerisi';
export const kuralOnerileri = (depo: TamDepo, durum?: OneriDurumu) => depo.kartlar<KuralOnerisi>(ONERI).filter(o => !durum || o.durum === durum);

/** İzleme servisinin ya da asistanın bulduğu değişikliği kaydeder ve bildirim üretir. Hiçbir hesabı değiştirmez. */
export function kuralOnerisiEkle(depo: TamDepo, g: Omit<KuralOnerisi, 'no' | 'durum' | 'karar'>, bugun: string): KuralOnerisi {
  if (g.tablo !== 'yeni' && !(g.tablo in KURAL_TABLOLARI)) throw new DefterHatasi('TABLO', `Kural tablosu yok: ${g.tablo}`);
  if (!/^https?:\/\//.test(g.kaynak) && !/Resmî Gazete|GİB|sirküler|tebliğ/i.test(g.kaynak)) throw new DefterHatasi('KAYNAK', 'Öneri resmî kaynak göstermeli (Resmî Gazete, GİB bağlantısı)');
  const o: KuralOnerisi = { ...g, no: depo.seriSonraki('kural-onerisi'), durum: 'bekliyor' };
  depo.islemde(() => {
    depo.kartYaz(ONERI, String(o.no).padStart(6, '0'), o);
    bildir(depo, { anahtar: `kural-onerisi:${o.no}`, tur: 'mevzuat', baslik: 'Yeni mevzuat değişikliği', metin: `${o.ozet} (${o.yururluk} itibarıyla). Mali müşavir onayı bekliyor.`, onem: 'uyari', tarih: bugun, hizmet: 'asistan.mevzuat-uyari' });
  });
  return o;
}

/** Mali müşavir öneriyi onaylar ya da reddeder. Onay, kural tablosunun güncellenmesi için program güncellemesine iş açar. */
export function kuralOnerisiKarar(depo: TamDepo, no: number, onay: boolean, not: string, kim: Kullanici, zaman = new Date()): KuralOnerisi {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Mevzuat değişikliğini mali müşavir onaylar');
  const a = String(no).padStart(6, '0');
  const o = depo.kart<KuralOnerisi>(ONERI, a);
  if (!o || o.durum !== 'bekliyor') throw new DefterHatasi('DURUM', 'Karar bekleyen öneri yok');
  const y: KuralOnerisi = { ...o, durum: onay ? 'onaylandi' : 'reddedildi', karar: { kim: `${kim.ad} (${kim.rol})`, tarih: zaman.toISOString(), not } };
  depo.islemde(() => {
    depo.kartYaz(ONERI, a, y);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: y.karar!.kim, islem: 'kural önerisi', ayrinti: `#${no} ${y.durum}: ${o.ozet}` });
  });
  return y;
}
