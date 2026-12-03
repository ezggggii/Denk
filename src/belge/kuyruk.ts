import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { VUK_TUTARLARI, kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariAc, cariBul } from '../kartlar/cari.ts';
import { vergiKimligi } from '../kartlar/kimlik.ts';
import { alisFaturasiKaydet, faturaOku } from './fatura.ts';
import { ublCoz, karekodCoz } from '../ebelge/ubl.ts';

/**
 * Belge kuyruğu (hizmetler: belge.yukle, belge.kanallar, belge.onay, belge.durum, belge.cop).
 *
 * Her kanaldan (yükleme, e-posta, WhatsApp, klasör, QR, gelen e-Fatura) gelen belge aynı kuyruğa düşer:
 * geldi → okundu / okunamadı → onaylandı (fiş yazıldı) | mükerrer | çöpte.
 * - Önce yapılandırılmış veri okunur (UBL XML, karekod JSON); yoksa görüntü okuma (yapay zekâ) sonucu dışarıdan verilir.
 * - Asistan kaydı kesinleştiremez; onay bir kişi ya da mali müşavirin belirlediği otomatik onay limiti içinde "sistem" verir.
 * - Aynı VKN + belge no ikinci kez gelirse mükerrer işaretlenir, kayda alınmaz.
 * - Kullanıcı bir satıcının belgesini hangi gider hesabına onayladıysa sonraki belgelerde o hesap önerilir (öğrenme).
 * - Yalnız taslak silinir; silinen taslak çöp kutusuna gider, süresi (varsayılan 30 gün) dolunca temizlenir. Kesin kayıt çöpe gitmez.
 * - Okunan KDV oranı geçerli oranlardan biri değilse belge onaylanamaz; düzeltilmesi istenir.
 * - Doğrudan gider sınırını aşan demirbaş niteliğindeki alım gider yazılmadan önce uyarılır (VUK 313).
 */
export type Kanal = 'yukleme' | 'eposta' | 'whatsapp' | 'klasor' | 'qr' | 'e-fatura' | 'mobil' | 'api';
export type BelgeTuru = 'alis-faturasi' | 'perakende-fis' | 'z-raporu' | 'dekont' | 'diger';
export type KuyrukDurumu = 'okundu' | 'okunamadi' | 'mukerrer' | 'onaylandi' | 'silindi';

export interface KdvGrubu { oran: bigint; matrah: Kurus; kdv: Kurus }
export interface OkunanBelge {
  tur: BelgeTuru;
  vkn?: string; unvan?: string; no?: string; tarih?: string; ettn?: string;
  kdvGruplari: KdvGrubu[];
  toplam: Kurus;
  /** Alan bazında güven (0-100); okuyucu verir. Yapılandırılmış veride 100. */
  guven: number;
  tevkifat?: Kurus;
}

export interface KuyrukBelgesi {
  id: string; kanal: Kanal; geldi: string; dosyaAdi: string; gonderen?: string;
  durum: KuyrukDurumu; okunan?: OkunanBelge; hata?: string;
  oneri?: { giderHesabi: string; neden: string };
  mukerrerOlan?: string; yevmiyeNo?: number; onaylayan?: string; silindi?: string; uyarilar: string[];
}

const KART = 'kuyruk', OGRENME = 'kuyruk-ogrenme', AYAR = 'otomatik-onay';
export const kuyrukOku = (depo: TamDepo, id: string) => depo.kart<KuyrukBelgesi>(KART, id);
export const kuyruk = (depo: TamDepo, durum?: KuyrukDurumu) => depo.kartlar<KuyrukBelgesi>(KART).filter(b => !durum || b.durum === durum);

/** XML (UBL) ya da karekod JSON'unu okur; tanımazsa undefined döner (görüntü okumaya bırakılır). */
export function yapilandirilmisOku(icerik: string): OkunanBelge | undefined {
  const s = icerik.trim();
  if (s.startsWith('<')) {
    const o = ublCoz(s);
    const g = new Map<bigint, KdvGrubu>();
    for (const k of o.kalemler) { const x = g.get(k.kdvOrani) ?? { oran: k.kdvOrani, matrah: 0n, kdv: 0n }; x.matrah += k.matrah; x.kdv += k.kdv; g.set(k.kdvOrani, x); }
    return { tur: 'alis-faturasi', vkn: o.satici.vkn, unvan: o.satici.unvan, no: o.no, tarih: o.tarih, ettn: o.ettn, kdvGruplari: [...g.values()], toplam: o.toplam.odenecek, guven: o.uyarilar.length ? 70 : 100, ...(o.toplam.tevkifat ? { tevkifat: o.toplam.tevkifat } : {}) };
  }
  if (s.startsWith('{')) {
    const q = karekodCoz(s);
    const kdvGruplari = [...q.kdvler.entries()].map(([oran, kdv]) => ({ oran, kdv, matrah: oran ? (kdv * 100n) / oran : 0n }));
    // Karekod yalnız toplam matrahı verir; oranlara bölüştürme KDV'den yapılır, kalan kuruş ilk gruba.
    const fark = q.matrah - kdvGruplari.reduce((a, x) => a + x.matrah, 0n);
    if (kdvGruplari[0]) kdvGruplari[0].matrah += fark; else kdvGruplari.push({ oran: 0n, matrah: q.matrah, kdv: 0n });
    return { tur: 'alis-faturasi', vkn: q.vkn, no: q.no, tarih: q.tarih, ...(q.ettn ? { ettn: q.ettn } : {}), kdvGruplari, toplam: q.odenecek, guven: 95 };
  }
  return undefined;
}

function mukerrerMi(depo: TamDepo, o: OkunanBelge, haric?: string): string | undefined {
  if (!o.vkn || !o.no) return undefined;
  const d = kuyruk(depo).find(b => b.id !== haric && b.durum !== 'silindi' && b.durum !== 'mukerrer' && b.okunan?.vkn === o.vkn && b.okunan?.no === o.no);
  if (d) return d.id;
  if (faturaOku(depo, `alis:${o.vkn}:${o.no}`)) return `alis:${o.vkn}:${o.no}`;
  return undefined;
}

function oneriBul(depo: TamDepo, o: OkunanBelge): { giderHesabi: string; neden: string } {
  const og = o.vkn ? depo.kart<{ hesap: string; adet: number }>(OGRENME, o.vkn) : undefined;
  if (og) return { giderHesabi: og.hesap, neden: `Bu satıcının önceki ${og.adet} belgesi ${og.hesap} hesabına onaylandı` };
  if (o.tur === 'z-raporu') return { giderHesabi: '600', neden: 'Z raporu satış hasılatıdır' };
  return { giderHesabi: '770', neden: 'Varsayılan genel yönetim gideri; hesap seçin' };
}

export interface BelgeGirdisi { kanal: Kanal; dosyaAdi: string; icerik?: string; gonderen?: string; /** Görüntü okuyucunun (yapay zekâ) sonucu */ okunan?: OkunanBelge }

/** Belgeyi kuyruğa alır, okur, mükerrer kontrolü yapar ve hesap önerir. */
export function belgeEkle(depo: TamDepo, g: BelgeGirdisi, zaman = new Date()): KuyrukBelgesi {
  const id = `B${String(depo.seriSonraki('kuyruk')).padStart(7, '0')}`;
  const b: KuyrukBelgesi = { id, kanal: g.kanal, geldi: zaman.toISOString(), dosyaAdi: g.dosyaAdi, ...(g.gonderen ? { gonderen: g.gonderen } : {}), durum: 'okunamadi', uyarilar: [] };
  try {
    const o = g.okunan ?? (g.icerik ? yapilandirilmisOku(g.icerik) : undefined);
    if (!o) b.hata = 'Belge okunamadı; daha net bir fotoğraf ya da e-belgenin XML\'ini gönderin';
    else {
      b.okunan = o; b.durum = 'okundu'; b.oneri = oneriBul(depo, o);
      const m = mukerrerMi(depo, o, id);
      if (m) { b.durum = 'mukerrer'; b.mukerrerOlan = m; b.uyarilar.push(`Aynı belge daha önce geldi: ${m}`); }
      for (const x of o.kdvGruplari) if (o.tarih && !kdvOraniGecerliMi(o.tarih, x.oran)) b.uyarilar.push(`%${x.oran} KDV oranı ${o.tarih} tarihinde geçerli değil; okuma hatası olabilir`);
      if (o.vkn && !vergiKimligi(o.vkn)) b.uyarilar.push(`Satıcı vergi numarası geçersiz görünüyor: ${o.vkn}`);
      const t = o.kdvGruplari.reduce((a, x) => a + x.matrah + x.kdv, 0n) - (o.tevkifat ?? 0n);
      if (t !== o.toplam) b.uyarilar.push(`KDV grupları toplamı (${tlYaz(t)}) belge toplamıyla (${tlYaz(o.toplam)}) tutmuyor`);
      if (o.guven < 80) b.uyarilar.push(`Okuma güveni düşük (%${o.guven}); alanları kontrol edin`);
    }
  } catch (e) { b.hata = (e as Error).message; }
  depo.kartYaz(KART, id, b);
  return b;
}

/** Okunan alanları kullanıcı düzeltir (onaydan önce). */
export function belgeDuzelt(depo: TamDepo, id: string, okunan: OkunanBelge, kim: Kullanici): KuyrukBelgesi {
  if (kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', 'Salt okunur kullanıcı belge düzeltemez');
  const b = kuyrukOku(depo, id);
  if (!b || (b.durum !== 'okundu' && b.durum !== 'okunamadi')) throw new DefterHatasi('DURUM', `${id} düzeltilebilir durumda değil`);
  const yeni: KuyrukBelgesi = { ...b, okunan: { ...okunan, guven: 100 }, durum: 'okundu', oneri: b.oneri ?? oneriBul(depo, okunan), uyarilar: [] };
  delete yeni.hata;
  const m = mukerrerMi(depo, okunan, id);
  if (m) { yeni.durum = 'mukerrer'; yeni.mukerrerOlan = m; }
  depo.kartYaz(KART, id, yeni);
  return yeni;
}

export interface OnayGirdisi { giderHesabi?: string; /** Fiş ve Z raporunda ödeme/tahsil hesabı (100, 102.01...) */ karsiHesap?: string }

/** Belgeyi onaylar ve kaydeder. Asistan onaylayamaz. */
export function belgeOnayla(depo: TamDepo, defter: Defter, id: string, g: OnayGirdisi, kim: Kullanici, simdi = new Date()): { belge: KuyrukBelgesi; fis: Fis; uyarilar: string[] } {
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', 'Asistan ve salt okunur kullanıcı belge onaylayamaz');
  const b = kuyrukOku(depo, id);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${id}`);
  if (b.durum !== 'okundu') throw new DefterHatasi('DURUM', `${id} onaylanamaz: ${b.durum}`);
  const o = b.okunan!;
  const tarih = o.tarih;
  if (!tarih) throw new DefterHatasi('ALAN', 'Belge tarihi okunmadı; düzeltin');
  for (const x of o.kdvGruplari) if (!kdvOraniGecerliMi(tarih, x.oran)) throw new DefterHatasi('KDV_ORANI', `%${x.oran} KDV oranı geçerli değil; düzeltin`);
  const hesap = g.giderHesabi ?? b.oneri!.giderHesabi;
  if (!anaHesap(hesap)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${hesap}`);
  const uyarilar: string[] = [];
  const sinir = VUK_TUTARLARI.gecerli(tarih).deger.dogrudanGiderSiniri;
  const matrahT = o.kdvGruplari.reduce((a, x) => a + x.matrah, 0n);
  if (hesap.startsWith('7') && matrahT > sinir) uyarilar.push(`Tutar doğrudan gider sınırını (${tlYaz(sinir)} TL) aşıyor; demirbaş ise 255 hesabına alınıp amortismana tabi tutulmalı`);

  return depo.islemde(() => {
    let fis: Fis;
    if (o.tur === 'alis-faturasi') {
      if (!o.vkn || !o.no) throw new DefterHatasi('ALAN', 'Faturada satıcı VKN ve belge no zorunlu');
      const cari = cariBul(depo, o.vkn) ?? cariAc(depo, { tur: 'tedarikci', unvan: o.unvan ?? `Satıcı ${o.vkn}`, vergiNo: o.vkn }, kim, simdi);
      const r = alisFaturasiKaydet(depo, defter, { cariKodu: cari.kod, no: o.no, tarih, kalemler: o.kdvGruplari.filter(x => x.matrah > 0n).map(x => ({
        aciklama: `${b.dosyaAdi} %${x.oran}`, miktar: '1', birim: 'C62', birimFiyat: x.matrah, kdvOrani: x.oran, hesap, ...(x.oran === 0n ? { istisnaKodu: '350' } : {}),
      })) }, kim, simdi);
      uyarilar.push(...r.uyarilar);
      fis = r.fis;
    } else if (o.tur === 'perakende-fis' || o.tur === 'z-raporu') {
      const karsi = g.karsiHesap ?? '100';
      const satis = o.tur === 'z-raporu';
      const satirlar: FisSatiri[] = [];
      for (const x of o.kdvGruplari) {
        satirlar.push({ hesap: satis ? '600' : hesap, borc: satis ? 0n : x.matrah, alacak: satis ? x.matrah : 0n });
        if (x.kdv) satirlar.push({ hesap: `${satis ? '391' : '191'}.${x.oran.toString().padStart(2, '0')}`, borc: satis ? 0n : x.kdv, alacak: satis ? x.kdv : 0n, kdvMatrahi: x.matrah });
      }
      satirlar.push({ hesap: karsi, borc: satis ? o.toplam : 0n, alacak: satis ? 0n : o.toplam });
      fis = defter.kaydet({ tarih, aciklama: `${satis ? 'Z raporu' : 'Gider fişi'} ${o.no ?? b.dosyaAdi}`, kaynakBelge: o.no ?? b.id, satirlar: satis ? [satirlar.at(-1)!, ...satirlar.slice(0, -1)] : satirlar, ...(b.okunan!.guven < 100 ? { asistanGuveni: b.okunan!.guven } : {}) }, kim);
    } else throw new DefterHatasi('TUR', `${o.tur} belgesi bu ekrandan kaydedilmez (dekont: Kasa ve Banka > Hareketler)`);
    if (o.vkn && o.tur === 'alis-faturasi') {
      const og = depo.kart<{ hesap: string; adet: number }>(OGRENME, o.vkn);
      depo.kartYaz(OGRENME, o.vkn, { hesap, adet: og?.hesap === hesap ? og.adet + 1 : 1 });
    }
    const yeni: KuyrukBelgesi = { ...b, durum: 'onaylandi', yevmiyeNo: fis.yevmiyeNo, onaylayan: kim.id, uyarilar: [...b.uyarilar, ...uyarilar] };
    depo.kartYaz(KART, id, yeni);
    depo.denetimEkle({ zaman: simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'belge onayı', ayrinti: `${id} → #${fis.yevmiyeNo}${hesap !== b.oneri?.giderHesabi ? ` (öneri ${b.oneri?.giderHesabi} değiştirildi: ${hesap})` : ''}` });
    return { belge: yeni, fis, uyarilar };
  });
}

// ── Otomatik onay (hizmet: musavir.ai-onay) ──

export interface OtomatikOnayAyari { acik: boolean; enAzGuven: number; azamiTutar: Kurus; turler: BelgeTuru[]; belirleyen: string; tarih: string }
export const otomatikOnayAyari = (depo: TamDepo) => depo.kart<OtomatikOnayAyari>(AYAR, AYAR);

/** Otomatik onay limitini yalnız mali müşavir belirler. */
export function otomatikOnayAyarla(depo: TamDepo, a: Omit<OtomatikOnayAyari, 'belirleyen' | 'tarih'>, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Otomatik onay limitini yalnız mali müşavir belirler');
  if (a.enAzGuven < 80 || a.enAzGuven > 100) throw new DefterHatasi('AYAR', 'Güven eşiği 80 ile 100 arasında olmalı');
  if (a.azamiTutar < 0n) throw new DefterHatasi('AYAR', 'Tutar limiti eksi olamaz');
  const k: OtomatikOnayAyari = { ...a, belirleyen: kim.id, tarih: zaman.toISOString() };
  depo.kartYaz(AYAR, AYAR, k);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'otomatik onay ayarı', ayrinti: `${a.acik ? 'açık' : 'kapalı'} · güven ≥ %${a.enAzGuven} · ≤ ${tlYaz(a.azamiTutar)} TL · ${a.turler.join(', ')}` });
}

/** Ayar içindeki, uyarısız ve öğrenilmiş hesabı olan belgeleri "sistem" adına onaylar. */
export function otomatikOnayla(depo: TamDepo, defter: Defter, simdi = new Date()): { onaylanan: string[]; atlanan: { id: string; neden: string }[] } {
  const a = otomatikOnayAyari(depo);
  const onaylanan: string[] = [], atlanan: { id: string; neden: string }[] = [];
  if (!a?.acik) return { onaylanan, atlanan };
  const sistem: Kullanici = { id: 'sistem', ad: 'Otomatik onay', rol: 'sistem' };
  for (const b of kuyruk(depo, 'okundu')) {
    const o = b.okunan!;
    const neden = !a.turler.includes(o.tur) ? 'belge türü kapsam dışı'
      : o.guven < a.enAzGuven ? `güven %${o.guven}` : o.toplam > a.azamiTutar ? 'tutar limit üstünde'
      : b.uyarilar.length ? 'uyarı var' : !b.oneri?.neden.startsWith('Bu satıcının') && o.tur !== 'z-raporu' ? 'hesap henüz öğrenilmedi' : undefined;
    if (neden) { atlanan.push({ id: b.id, neden }); continue; }
    try { belgeOnayla(depo, defter, b.id, {}, sistem, simdi); onaylanan.push(b.id); } catch (e) { atlanan.push({ id: b.id, neden: (e as Error).message }); }
  }
  return { onaylanan, atlanan };
}

// ── Çöp kutusu ──

export function belgeSil(depo: TamDepo, id: string, kim: Kullanici, zaman = new Date()) {
  const b = kuyrukOku(depo, id);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${id}`);
  if (b.durum === 'onaylandi') throw new DefterHatasi('KESIN', 'Kaydedilmiş belge silinemez; kaydı ters kayıtla iptal edin');
  if (b.durum === 'silindi') return b;
  const yeni = { ...b, durum: 'silindi' as const, silindi: zaman.toISOString(), onceki: b.durum };
  depo.kartYaz(KART, id, yeni);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'taslak silindi', ayrinti: id });
  return yeni;
}
export function copuGeriAl(depo: TamDepo, id: string) {
  const b = kuyrukOku(depo, id) as (KuyrukBelgesi & { onceki?: KuyrukDurumu }) | undefined;
  if (!b || b.durum !== 'silindi') throw new DefterHatasi('DURUM', `${id} çöpte değil`);
  const yeni: KuyrukBelgesi = { ...b, durum: b.onceki ?? 'okundu' };
  delete yeni.silindi;
  depo.kartYaz(KART, id, yeni);
  return yeni;
}
/** Süresi dolan taslakları kalıcı olarak boşaltır (içerik silinir, iz kalır). */
export function copuTemizle(depo: TamDepo, simdi = new Date(), gun = 30): number {
  let n = 0;
  for (const b of kuyruk(depo, 'silindi')) {
    if (b.okunan && (simdi.getTime() - Date.parse(b.silindi!)) / 86_400_000 >= gun) {
      const yeni = { ...b }; delete yeni.okunan; delete yeni.oneri; depo.kartYaz(KART, b.id, yeni); n++;
    }
  }
  return n;
}

/** İşlem durumu: kanal ve durum bazında sayılar. */
export function kuyrukDurumu(depo: TamDepo) {
  const kanal: Record<string, number> = {}, durum: Record<string, number> = {};
  for (const b of kuyruk(depo)) { kanal[b.kanal] = (kanal[b.kanal] ?? 0) + 1; durum[b.durum] = (durum[b.durum] ?? 0) + 1; }
  return { kanal, durum, okunamayan: kuyruk(depo, 'okunamadi').map(b => ({ id: b.id, dosya: b.dosyaAdi, gonderen: b.gonderen, hata: b.hata })) };
}
