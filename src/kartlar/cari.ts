import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { TEVKIFAT_ORANLARI } from '../cekirdek/kurallar.ts';
import { STOPAJ_TURLERI, type StopajTuru } from '../vergi/stopaj.ts';
import { DefterHatasi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { hesapBakiyesi, hesapEkstresi, type Ekstre } from '../cekirdek/ekstre.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { ibanDuzelt, ibanGecerli, vergiKimligi, type VergiKimlikTuru } from './kimlik.ts';

/**
 * Cari hesaplar (hizmet: cari.hesap). Strateji: cari kart = alt hesap. Müşteri 120 Alıcılar altında,
 * tedarikçi 320 Satıcılar altında kendi alt hesabını alır. Bakiye ayrıca tutulmaz, her zaman defterden hesaplanır.
 * Cari kart silinmez; kullanılmayan cari pasife alınır (kayıtlar 5/10 yıl saklanır, VUK 253 ve TTK 82).
 * Gerçek kişi carinin bilgileri kişisel veridir (KVKK); kartta işaretlenir.
 */
export type CariTuru = 'musteri' | 'tedarikci' | 'musteri-tedarikci';

export interface Cari {
  kod: string;
  tur: CariTuru;
  unvan: string;
  vergiNo?: string;
  kimlikTuru?: VergiKimlikTuru;
  vergiDairesi?: string;
  adres?: string; il?: string; ilce?: string; ulke?: string;
  eposta?: string;
  telefon?: string;
  iban?: string;
  /** Varsayılan vade (gün) */
  vadeGun?: number;
  /**
   * Bu cariye kesilen satış faturasında kalemlere kendiliğinden gelen kısmi tevkifat iş türü (tevkifat tablosu anahtarı).
   * Kalemde değiştirilebilir ya da kaldırılabilir; fatura sınırı altındaki faturada yine uygulanmaz.
   */
  tevkifatIsTuru?: string;
  /** KDV GUT I/C-2.1.3.1'deki belirlenmiş alıcılardan (kamu kurumu, belediye, banka vb.); bilgi ve uyarı için */
  belirlenmisAlici?: boolean;
  /**
   * Akıllı varsayılanlar (hizmet: cari.varsayilanlar). Bir kez girilir, her faturada kendiliğinden gelir; kalemde ya da faturada
   * değiştirilebilir. istisnaKodu: bu cariye KDV %0 kalemde kullanılan GİB istisna kodu (ihracat 301 gibi).
   */
  istisnaKodu?: string;
  /** e-Fatura senaryosu: ticari (alıcı 8 gün içinde kabul/red verebilir) ya da temel. Verilmezse ticari. */
  eFaturaSenaryosu?: 'TICARIFATURA' | 'TEMELFATURA';
  /** Bu cariyle genellikle çalışılan para birimi (ISO); faturada farklı para birimi seçilince uyarılır. */
  paraBirimi?: string;
  /** Bu tedarikçiye yapılan ödemede kesilen stopaj türü (src/vergi/stopaj.ts). Kira ödemesi her tutarda bankadan yapılır. */
  stopajTuru?: StopajTuru;
  /** GİB e-Fatura kayıtlı kullanıcısı mı: evetse satış e-Fatura, değilse e-Arşiv ile kesilir. GİB listesinden sorgu planlı. */
  eFatura?: boolean;
  /** Alıcının birden çok e-Fatura posta kutusu varsa kullanıcının seçtiği etiket (urn:mail:...pk@...). */
  ebelgeEtiketi?: string;
  /** Aynı seçim e-İrsaliye posta kutusu için */
  irsaliyeEtiketi?: string;
  /** 120.xxxx: müşteriden alacak */
  alacakHesabi?: string;
  /** 320.xxxx: tedarikçiye borç */
  borcHesabi?: string;
  /** Gerçek kişi (T.C. kimlik no) ise KVKK kapsamında kişisel veri */
  kisiselVeri: boolean;
  pasif: boolean;
  acilis: string;
}

export type CariGirdisi = Omit<Cari, 'kod' | 'kimlikTuru' | 'alacakHesabi' | 'borcHesabi' | 'kisiselVeri' | 'pasif' | 'acilis'>;

const KART = 'cari';
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);
const musteriMi = (t: CariTuru) => t !== 'tedarikci';
const tedarikciMi = (t: CariTuru) => t !== 'musteri';
/** Deneme firmasında (firma.testFirmasi) GİB test VKN'li cari açılabilir. Firma kartı doğrudan okunur (döngüsel içe aktarma olmasın). */
const testFirmasi = (depo: TamDepo) => depo.kart<{ testFirmasi?: boolean }>('firma', 'firma')?.testFirmasi === true;

function yetki(kim: Kullanici) {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü cari kart açamaz veya değiştiremez`);
}

/** Bilgi alanlarını kontrol eder; hata listesini döndürür. */
export function cariHatalari(g: Partial<CariGirdisi>, testVkn = false): string[] {
  const h: string[] = [];
  if (g.unvan !== undefined && !g.unvan.trim()) h.push('Unvan boş olamaz');
  if (g.vergiNo !== undefined && !vergiKimligi(g.vergiNo, { testVkn })) h.push(`Vergi numarası geçersiz: ${g.vergiNo}`);
  if (g.eposta !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.eposta)) h.push(`E-posta geçersiz: ${g.eposta}`);
  if (g.iban !== undefined && !ibanGecerli(g.iban)) h.push('IBAN geçersiz');
  for (const e of [g.ebelgeEtiketi, g.irsaliyeEtiketi]) if (e !== undefined && !/^urn:mail:\S+@\S+$/.test(e)) h.push(`Posta kutusu etiketi biçimi hatalı: ${e} (örnek: urn:mail:defaultpk@firma.com)`);
  if (g.vadeGun !== undefined && (!Number.isInteger(g.vadeGun) || g.vadeGun < 0 || g.vadeGun > 365)) h.push('Vade 0 ile 365 gün arasında olmalı');
  if (g.tevkifatIsTuru && !TEVKIFAT_ORANLARI.tumu().some(k => k.deger.has(g.tevkifatIsTuru!))) h.push(`Tevkifat iş türü tabloda yok: ${g.tevkifatIsTuru}`);
  if (g.istisnaKodu && !/^\d{3}$/.test(g.istisnaKodu)) h.push(`İstisna kodu 3 haneli GİB kodu olmalı: ${g.istisnaKodu}`);
  if (g.eFaturaSenaryosu && !['TICARIFATURA', 'TEMELFATURA'].includes(g.eFaturaSenaryosu)) h.push(`e-Fatura senaryosu ticari ya da temel olmalı: ${g.eFaturaSenaryosu}`);
  if (g.paraBirimi && !/^[A-Z]{3}$/.test(g.paraBirimi)) h.push(`Para birimi ISO kodu olmalı: ${g.paraBirimi}`);
  if (g.stopajTuru && !STOPAJ_TURLERI.some(t => t.tur === g.stopajTuru)) h.push(`Stopaj türü tanınmıyor: ${g.stopajTuru} (${STOPAJ_TURLERI.map(t => t.tur).join(', ')})`);
  return h;
}

/**
 * Bir sonraki boş alt hesabı açar: 120 → 120.0001, 120.0002... Başka programdan aktarılan carinin kendi hesabı
 * (genel.gecis) ya da defterde kullanılmış bir kod denk gelirse o numara atlanır; iki cari aynı hesabı paylaşmaz.
 */
function altHesapAc(depo: TamDepo, ana: '120' | '320'): string {
  const dolu = new Set(depo.kartlar<Cari>(KART).flatMap(c => [c.alacakHesabi, c.borcHesabi]));
  const defterde = (h: string) => depo.fisler().some(f => f.satirlar.some(s => s.hesap === h));
  for (;;) {
    const n = depo.seriSonraki(`alt-hesap-${ana}`);
    if (n > 9999) throw new DefterHatasi('ALT_HESAP', `${ana} altında boş alt hesap kalmadı`);
    const h = `${ana}.${String(n).padStart(4, '0')}`;
    if (!dolu.has(h) && !defterde(h)) return h;
  }
}

/** Aktarılan carinin önceki programdaki hesabı: 120/320 altında, plana uygun ve başka cariye ait olmamalı. */
function hazirHesap(depo: TamDepo, h: string | undefined, ana: '120' | '320'): string | undefined {
  if (h === undefined) return undefined;
  if (!h.startsWith(`${ana}.`) || !anaHesap(h)) throw new DefterHatasi('CARI', `Cari hesabı ${ana} altında bir alt hesap olmalı: ${h}`);
  const sahibi = depo.kartlar<Cari>(KART).find(c => c.alacakHesabi === h || c.borcHesabi === h);
  if (sahibi) throw new DefterHatasi('CARI_TEKRAR', `${h} hesabı zaten ${sahibi.kod} ${sahibi.unvan} carisine ait`);
  return h;
}

function denetim(depo: TamDepo, kim: Kullanici, islem: string, ayrinti: string, zaman: Date) {
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem, ayrinti });
}

export const cariOku = (depo: TamDepo, kod: string) => depo.kart<Cari>(KART, kod);
export const cariler = (depo: TamDepo, pasifDahil = false) => depo.kartlar<Cari>(KART).filter(c => pasifDahil || !c.pasif);
export const cariBul = (depo: TamDepo, vergiNo: string) => depo.kartlar<Cari>(KART).find(c => c.vergiNo === vergiNo.replace(/\s/g, ''));

/**
 * Yeni cari açar ve alt hesaplarını otomatik verir. Aynı vergi numarasıyla ikinci cari açılmaz.
 * `hesaplar`: yalnız başka programdan geçişte (genel.gecis) carinin eski programdaki muhasebe hesabı korunur.
 */
export function cariAc(depo: TamDepo, g: CariGirdisi, kim: Kullanici, zaman = new Date(), hesaplar: { alacakHesabi?: string; borcHesabi?: string } = {}): Cari {
  yetki(kim);
  if (!g.unvan?.trim()) throw new DefterHatasi('CARI', 'Unvan boş olamaz');
  const hatalar = cariHatalari(g, testFirmasi(depo));
  if (hatalar.length) throw new DefterHatasi('CARI', hatalar.join('; '));
  const vergiNo = g.vergiNo?.replace(/\s/g, '');
  if (vergiNo) {
    const var_ = cariBul(depo, vergiNo);
    if (var_) throw new DefterHatasi('CARI_TEKRAR', `${vergiNo} vergi numarasıyla zaten bir cari var: ${var_.kod} ${var_.unvan}`);
  }
  return depo.islemde(() => {
    const kod = `C${String(depo.seriSonraki('cari')).padStart(5, '0')}`;
    const kimlikTuru = vergiNo ? vergiKimligi(vergiNo, { testVkn: testFirmasi(depo) })! : undefined;
    const c: Cari = {
      ...g, kod, unvan: g.unvan.trim(),
      ...(vergiNo ? { vergiNo, kimlikTuru } : {}),
      ...(g.iban ? { iban: ibanDuzelt(g.iban) } : {}),
      ...(musteriMi(g.tur) ? { alacakHesabi: hazirHesap(depo, hesaplar.alacakHesabi, '120') ?? altHesapAc(depo, '120') } : {}),
      ...(tedarikciMi(g.tur) ? { borcHesabi: hazirHesap(depo, hesaplar.borcHesabi, '320') ?? altHesapAc(depo, '320') } : {}),
      kisiselVeri: kimlikTuru === 'tckn', pasif: false, acilis: turkiyeGunu(zaman),
    };
    for (const a of ['tevkifatIsTuru', 'istisnaKodu', 'eFaturaSenaryosu', 'paraBirimi', 'stopajTuru'] as const) if (!c[a]) delete c[a];
    depo.kartYaz(KART, kod, c);
    denetim(depo, kim, 'cari açılış', `${kod} ${c.unvan} · ${[c.alacakHesabi, c.borcHesabi].filter(Boolean).join(', ')}`, zaman);
    return c;
  });
}

/**
 * Cari bilgilerini günceller. Kod ve alt hesaplar değişmez. Tür yalnız genişler
 * (müşteri, tedarikçi de olursa 320 alt hesabı açılır); hesabı kapatmak hareketleri yetim bırakacağı için yapılmaz.
 */
export function cariGuncelle(depo: TamDepo, kod: string, degisiklik: Partial<CariGirdisi>, kim: Kullanici, zaman = new Date()): Cari {
  yetki(kim);
  const eski = cariOku(depo, kod);
  if (!eski) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${kod}`);
  const hatalar = cariHatalari(degisiklik, testFirmasi(depo));
  if (hatalar.length) throw new DefterHatasi('CARI', hatalar.join('; '));
  const tur = degisiklik.tur ?? eski.tur;
  if ((musteriMi(eski.tur) && !musteriMi(tur)) || (tedarikciMi(eski.tur) && !tedarikciMi(tur))) {
    throw new DefterHatasi('CARI_TUR', 'Cari türü daraltılamaz; açılmış alt hesap kapanmaz');
  }
  const vergiNo = degisiklik.vergiNo?.replace(/\s/g, '');
  if (vergiNo && vergiNo !== eski.vergiNo) {
    const var_ = cariBul(depo, vergiNo);
    if (var_) throw new DefterHatasi('CARI_TEKRAR', `${vergiNo} vergi numarasıyla zaten bir cari var: ${var_.kod}`);
  }
  return depo.islemde(() => {
    const yeni: Cari = { ...eski, ...degisiklik, tur, kod };
    if (vergiNo) { yeni.vergiNo = vergiNo; yeni.kimlikTuru = vergiKimligi(vergiNo, { testVkn: testFirmasi(depo) })!; yeni.kisiselVeri = yeni.kimlikTuru === 'tckn'; }
    if (degisiklik.iban) yeni.iban = ibanDuzelt(degisiklik.iban);
    // Boş metin varsayılanı kaldırır.
    for (const a of ['tevkifatIsTuru', 'istisnaKodu', 'eFaturaSenaryosu', 'paraBirimi', 'stopajTuru'] as const) if ((degisiklik as Record<string, unknown>)[a] === '') delete yeni[a];
    if (musteriMi(tur) && !yeni.alacakHesabi) yeni.alacakHesabi = altHesapAc(depo, '120');
    if (tedarikciMi(tur) && !yeni.borcHesabi) yeni.borcHesabi = altHesapAc(depo, '320');
    depo.kartYaz(KART, kod, yeni);
    const degisen = (Object.keys(yeni) as (keyof Cari)[]).filter(k => JSON.stringify(eski[k]) !== JSON.stringify(yeni[k]));
    denetim(depo, kim, 'cari değişiklik', `${kod} · ${degisen.join(', ') || 'değişiklik yok'}`, zaman);
    return yeni;
  });
}

/** Cariyi pasife alır (silmez). Bakiyesi sıfır olmayan cari pasife alınamaz. */
export function cariPasifeAl(depo: TamDepo, kod: string, kim: Kullanici, zaman = new Date()): Cari {
  yetki(kim);
  const c = cariOku(depo, kod);
  if (!c) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${kod}`);
  const b = cariBakiyesi(depo.fisler(), c);
  if (b.alacak !== 0n || b.borc !== 0n) throw new DefterHatasi('CARI_BAKIYE', `${kod} carinin açık bakiyesi var; önce kapatılmalı`);
  return depo.islemde(() => {
    const yeni = { ...c, pasif: true };
    depo.kartYaz(KART, kod, yeni);
    denetim(depo, kim, 'cari pasif', `${kod} ${c.unvan}`, zaman);
    return yeni;
  });
}

export interface CariBakiye {
  /** Müşteriden alacağımız (120 alt hesabının borç bakiyesi) */
  alacak: Kurus;
  /** Tedarikçiye borcumuz (320 alt hesabının alacak bakiyesi) */
  borc: Kurus;
  /** alacak - borç: artıysa bize borçlu, eksiyse biz borçluyuz */
  net: Kurus;
}

export function cariBakiyesi(fisler: readonly Fis[], c: Cari, tarih?: string): CariBakiye {
  const alacak = c.alacakHesabi ? hesapBakiyesi(fisler, c.alacakHesabi, tarih) : 0n;
  const borc = c.borcHesabi ? -hesapBakiyesi(fisler, c.borcHesabi, tarih) : 0n;
  return { alacak, borc, net: alacak - borc };
}

/** Carinin 120 ve 320 hareketlerini tek ekstrede, yürüyen bakiyeyle verir. */
export function cariEkstresi(fisler: readonly Fis[], c: Cari, bas?: string, bit?: string): Ekstre {
  return hesapEkstresi(fisler, [c.alacakHesabi, c.borcHesabi].filter((h): h is string => !!h), bas, bit);
}
