import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { asistanBaglami, hizmetBul, hizmetiAnlat, hizmetinMevzuati, programiTanit } from '../bilgi/index.ts';
import type { Hizmet } from '../bilgi/tipler.ts';
import { maskele, maskeyiAc } from '../guvenlik/guvenlik.ts';
import { kdvBeyani } from '../vergi/kdv.ts';
import { vergiTakvimi, yaklasanlar } from '../vergi/takvim.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { yaslandirma } from '../kartlar/tahsilat.ts';
import { nakitHesaplar } from '../kartlar/nakit.ts';
import { kuyruk } from '../belge/kuyruk.ts';
import { stopajKayitlari } from '../vergi/muhtasar.ts';

/**
 * Asistan (hizmet: asistan.sohbet). İki katmanlı:
 *  1. Yerel cevap: sık sorular (KDV ne kadar, kim borçlu, ne zaman beyan, nasıl yapılır, sen ne yaparsın) yapay zekâya
 *     gitmeden programın kendi verisinden ve bilgi katmanından cevaplanır. İnternet ve model gerekmez.
 *  2. Yapay zekâ: yerel cevap yetmezse, soru ve özet veri maskelenerek (T.C. kimlik no, IBAN, e-posta, telefon) dil modeline
 *     gönderilir. Bunun için işletme sahibinin yurt dışına aktarım onayı gerekir (KVKK 9; araştırma 10).
 *
 * Asistan hiçbir zaman kayıt kesinleştirmez: cevap düz metin ve isteğe bağlı taslaktır. Her soru günlüğe maskeli yazılır.
 * Model sağlayıcısı arayüzle soyutlanır; Anthropic bağlayıcısı resmî SDK ile ayrı pakette yazılacak (bağımlılık onayı bekliyor).
 */
export interface YapayZekaMesaji { rol: 'kullanici' | 'asistan'; metin: string }
export interface YapayZekaIstemcisi {
  readonly ad: string;
  /** Sistem metni ve mesajlarla bir cevap üretir. Hata atarsa asistan yerel cevaba döner. */
  tamamla(g: { sistem: string; mesajlar: YapayZekaMesaji[]; enCokToken: number }): Promise<string>;
}

/** Varsayılan model ayarı; kullanıcı Ayarlar > Asistan'dan değiştirebilir. Anahtar veritabanında tutulmaz (ayar.baglanti). */
export const ASISTAN_AYARI = { saglayici: 'anthropic', model: 'claude-opus-5-5', enCokToken: 16_000 } as const;

export interface AsistanCevabi {
  cevap: string;
  kaynak: 'yerel' | 'yapay-zeka';
  hizmetler: string[];
  mevzuat: string[];
  notlar: string[];
}

const ONAY = 'asistan-ayar';
export const yurtDisiOnayi = (depo: TamDepo) => depo.kart<{ onay: boolean; veren: string; tarih: string }>(ONAY, 'yurt-disi');
/** KVKK 9: yurt dışındaki model sağlayıcısına (maskeli) veri aktarımı için açık onay. Yalnız işletme sahibi verir veya geri alır. */
export function yurtDisiOnayiVer(depo: TamDepo, onay: boolean, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Yurt dışı aktarım onayını işletme sahibi verir');
  depo.islemde(() => {
    depo.kartYaz(ONAY, 'yurt-disi', { onay, veren: `${kim.ad} (${kim.rol})`, tarih: zaman.toISOString() });
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'yapay zekâ yurt dışı aktarım', ayrinti: onay ? 'onay verildi' : 'onay geri alındı' });
  });
}

const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR');
const donemOf = (t: string) => t.slice(0, 7);

/** Sayısal, kişisel veri içermeyen işletme özeti: modele bağlam olarak gider. */
export function veriOzeti(depo: TamDepo, bugun: string): string[] {
  const fisler = depo.fisler();
  const s: string[] = [];
  try { const k = kdvBeyani(depo, donemOf(bugun)); s.push(`${donemOf(bugun)} KDV: hesaplanan ${tlYaz(k.hesaplananToplam)} TL, indirilecek ${tlYaz(k.indirilecekToplam)} TL, ödenecek ${tlYaz(k.odenecek)} TL, devreden ${tlYaz(k.sonrakiDevreden)} TL`); } catch { /* firma yok */ }
  const nakit = nakitHesaplar(depo).reduce((a, h) => a + hesapBakiyesi(fisler, h.hesap, bugun), 0n);
  s.push(`Kasa ve banka toplamı: ${tlYaz(nakit)} TL`);
  const y = yaslandirma(depo, bugun);
  const gec = y.reduce((a, x) => a + x.g1_30 + x.g31_60 + x.g61_90 + x.g90, 0n);
  s.push(`Açık alacak: ${tlYaz(y.reduce((a, x) => a + x.toplam, 0n))} TL (vadesi geçen ${tlYaz(gec)} TL, ${y.filter(x => x.toplam > 0n).length} müşteri)`);
  s.push(`Onay bekleyen belge: ${kuyruk(depo, 'okundu').length}, okunamayan: ${kuyruk(depo, 'okunamadi').length}`);
  const f = firmaOku(depo);
  if (f) for (const t of yaklasanlar(vergiTakvimi(f, Number(bugun.slice(0, 4)), stopajKayitlari(depo).length > 0), bugun, 15)) s.push(`Yaklaşan: ${t.ad} (${t.donem}) son gün ${t.sonGun}`);
  return s;
}

function kaynakli(h: Hizmet[]) { return { hizmetler: h.map(x => x.kod), mevzuat: [...new Set(h.flatMap(x => hizmetinMevzuati(x).map(m => m.kisa)))] }; }

/** Yapay zekâ gerektirmeyen cevap; bulamazsa undefined. */
export function yerelCevap(depo: TamDepo, soru: string, bugun: string): AsistanCevabi | undefined {
  const q = kucuk(soru);
  const notlar: string[] = [];
  if (/(sen )?ne yapars|neler yapabil|bu program ne/.test(q)) return { cevap: programiTanit(), kaynak: 'yerel', hizmetler: [], mevzuat: [], notlar };
  if (/kdv/.test(q) && /(ne kadar|öde|devre|hesapla)/.test(q)) {
    const k = kdvBeyani(depo, donemOf(bugun));
    const c = k.odenecek > 0n ? `${k.donem} için şu ana kadarki kayıtlara göre ödenecek KDV ${tlYaz(k.odenecek)} TL.` : `${k.donem} için şu an ödenecek KDV yok; sonraki döneme ${tlYaz(k.sonrakiDevreden)} TL devrediyor.`;
    if (k.uyarilar.length) notlar.push(...k.uyarilar);
    notlar.push('Ay bitmeden yeni belgeler tutarı değiştirir; kesin tutar beyanname hazırlığında çıkar.');
    return { cevap: `${c} Hesaplanan ${tlYaz(k.hesaplananToplam)} TL, indirilecek ${tlYaz(k.indirilecekToplam)} TL, önceki dönemden devreden ${tlYaz(k.oncekiDevreden)} TL.`, kaynak: 'yerel', hizmetler: ['vergi.kdv'], mevzuat: ['KDVK 29-34'], notlar };
  }
  if (/(kim|kimler).*(borçlu|ödemedi|ödemeyen)|geciken tahsilat|alacak/.test(q)) {
    const y = yaslandirma(depo, bugun).filter(x => x.g1_30 + x.g31_60 + x.g61_90 + x.g90 > 0n).sort((a, b) => Number(b.g90 + b.g61_90 - a.g90 - a.g61_90));
    if (!y.length) return { cevap: 'Vadesi geçmiş alacağınız yok.', kaynak: 'yerel', hizmetler: ['cari.tahsilat'], mevzuat: [], notlar };
    const satir = y.slice(0, 10).map(x => `${x.unvan}: ${tlYaz(x.g1_30 + x.g31_60 + x.g61_90 + x.g90 as Kurus)} TL vadesi geçmiş`);
    return { cevap: ['Vadesi geçen alacaklar:', ...satir].join('\n'), kaynak: 'yerel', hizmetler: ['cari.tahsilat'], mevzuat: [], notlar };
  }
  if (/(ne zaman|son gün|beyanname|vergi takvimi)/.test(q)) {
    const f = firmaOku(depo);
    if (!f) return undefined;
    const t = yaklasanlar(vergiTakvimi(f, Number(bugun.slice(0, 4)), stopajKayitlari(depo).length > 0), bugun, 31);
    return { cevap: t.length ? ['Önümüzdeki 31 gün:', ...t.map(x => `${x.sonGun}: ${x.ad} (${x.donem})`)].join('\n') : 'Önümüzdeki 31 günde beyan günü yok.', kaynak: 'yerel', hizmetler: ['vergi.takvim'], mevzuat: ['VUK 18'], notlar: ['Süre uzatma sirkülerleri yayımlandıkça takvime işlenir.'] };
  }
  if (/(nasıl|nerede|nereden|ne işe yarar)/.test(q)) {
    const h = hizmetBul(soru, 2);
    if (!h.length) return undefined;
    return { cevap: h.map(hizmetiAnlat).join('\n\n'), kaynak: 'yerel', ...kaynakli(h), notlar };
  }
  return undefined;
}

const GUNLUK = 'asistan-gunluk';
/**
 * Soruyu cevaplar. Önce yerel; olmazsa ve istemci + yurt dışı onayı varsa yapay zekâ. Model cevabındaki maskeler geri açılır,
 * böylece kullanıcı kendi verisini görür ama modele gitmez.
 */
export async function asistanaSor(depo: TamDepo, soru: string, g: { kim: Kullanici; bugun: string; istemci?: YapayZekaIstemcisi; gecmis?: YapayZekaMesaji[]; zaman?: Date }): Promise<AsistanCevabi> {
  if (!soru.trim()) throw new DefterHatasi('SORU', 'Soru boş');
  const zaman = g.zaman ?? new Date();
  const maske = maskele(soru);
  const yaz = (c: AsistanCevabi) => { depo.kartYaz(GUNLUK, `${zaman.toISOString()}-${depo.seriSonraki('asistan-gunluk')}`, { zaman: zaman.toISOString(), kim: g.kim.id, soru: maske.metin, kaynak: c.kaynak, hizmetler: c.hizmetler }); return c; };
  const yerel = yerelCevap(depo, soru, g.bugun);
  if (yerel) return yaz(yerel);
  const ilgili = hizmetBul(soru);
  const temel = { hizmetler: ilgili.map(h => h.kod), mevzuat: kaynakli(ilgili).mevzuat };
  if (!g.istemci) return yaz({ cevap: ilgili.length ? `Bununla ilgili bölümler:\n\n${ilgili.map(hizmetiAnlat).join('\n\n')}` : 'Bu soruyu kendi verimden cevaplayamadım.', kaynak: 'yerel', ...temel, notlar: ['Yapay zekâ bağlantısı kurulmamış.'] });
  if (!yurtDisiOnayi(depo)?.onay) return yaz({ cevap: ilgili.length ? ilgili.map(hizmetiAnlat).join('\n\n') : 'Bu soruyu kendi verimden cevaplayamadım.', kaynak: 'yerel', ...temel, notlar: ['Yapay zekâya göndermek için işletme sahibinin yurt dışı aktarım onayı gerekiyor (Ayarlar > Asistan).'] });
  const sistem = [asistanBaglami(soru), '', `Bugün: ${g.bugun}`, 'İşletmenin güncel özeti (sayısal, kişisel veri yok):', ...veriOzeti(depo, g.bugun).map(x => `- ${x}`), '',
    'Kurallar: Kayıt kesinleştirme, yalnız taslak öner. Mevzuat cevabında madde numarası ver; emin değilsen belirsizliği söyle ve mali müşavire danışılmasını öner. [TCKN-1] gibi işaretler maskelenmiş kişisel veridir, olduğu gibi kullan.'].join('\n');
  const mesajlar = [...(g.gecmis ?? []).map(m => ({ ...m, metin: maskele(m.metin).metin })), { rol: 'kullanici' as const, metin: maske.metin }];
  try {
    const ham = await g.istemci.tamamla({ sistem, mesajlar, enCokToken: ASISTAN_AYARI.enCokToken });
    return yaz({ cevap: maskeyiAc(ham, maske.harita), kaynak: 'yapay-zeka', ...temel, notlar: [`${g.istemci.ad} ile üretildi; kayıt yapılmadı.`] });
  } catch (e) {
    return yaz({ cevap: ilgili.length ? ilgili.map(hizmetiAnlat).join('\n\n') : 'Yapay zekâya ulaşılamadı.', kaynak: 'yerel', ...temel, notlar: [`Yapay zekâya ulaşılamadı: ${(e as Error).message}`] });
  }
}

export const asistanGunlugu = (depo: TamDepo) => depo.kartlar<{ zaman: string; kim: string; soru: string; kaynak: string; hizmetler: string[] }>(GUNLUK);
