import { DefterHatasi, type Defter, type DovizBilgisi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { hesabaDahil, hesapBakiyesi, hesapEkstresi } from '../cekirdek/ekstre.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { ibanBankaKodu, ibanDuzelt, ibanGecerli } from './kimlik.ts';
import { kkegKalemi } from '../vergi/kkeg.ts';
import { tevsikBildir } from '../vergi/tevsik.ts';
import { bildir } from '../genel/bildirim.ts';
import { kurFarkiHatirlat } from '../belge/kurFarki.ts';

/**
 * Kasa ve banka hesapları (hizmet: banka.hesap). Her kasa 100 Kasa, her banka hesabı 102 Bankalar altında
 * kendi alt hesabını alır. Dövizli hesapta her hareket döviz tutarı ve kuruyla yazılır (VUK 280: TCMB döviz alış kuru).
 * Kasa ve banka fişleri hesaba ve yıla göre ayrı serilerden numara alır; numara atlamaz, tekrar etmez, geri gitmez.
 * Kasa hesabı alacak bakiyesi veremez (kasada olmayan para ödenemez); program buna izin vermez.
 */
export type NakitTuru = 'kasa' | 'banka';

export interface NakitHesap {
  kod: string;
  tur: NakitTuru;
  ad: string;
  /** ISO 4217: TRY, USD, EUR... */
  paraBirimi: string;
  /** 100.01, 102.03 gibi */
  hesap: string;
  iban?: string;
  /** IBAN'daki 5 haneli banka (EFT) kodu */
  bankaKodu?: string;
  banka?: string;
  sube?: string;
  pasif: boolean;
  acilis: string;
}

export interface NakitGirdisi {
  tur: NakitTuru;
  ad: string;
  paraBirimi?: string;
  iban?: string;
  banka?: string;
  sube?: string;
}

const KART = 'nakit';
const ACABILIR = new Set(['sahip', 'mali-musavir']);
const ISLEYEBILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);

export const nakitHesapOku = (depo: TamDepo, kod: string) => depo.kart<NakitHesap>(KART, kod);
export const nakitHesaplar = (depo: TamDepo, pasifDahil = false) => depo.kartlar<NakitHesap>(KART).filter(h => pasifDahil || !h.pasif);

/** Yeni kasa ya da banka hesabı açar, alt hesabını otomatik verir. */
export function nakitHesapAc(depo: TamDepo, g: NakitGirdisi, kim: Kullanici, zaman = new Date()): NakitHesap {
  if (!ACABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', 'Kasa ve banka hesabını yalnız işletme sahibi veya mali müşavir açar');
  const h: string[] = [];
  const paraBirimi = (g.paraBirimi ?? 'TRY').toUpperCase();
  if (!g.ad.trim()) h.push('Hesap adı boş olamaz');
  if (!/^[A-Z]{3}$/.test(paraBirimi)) h.push(`Para birimi ISO kodu olmalı: ${g.paraBirimi}`);
  if (g.tur === 'banka') {
    if (!g.iban) h.push('Banka hesabı için IBAN zorunlu');
    else if (!ibanGecerli(g.iban)) h.push('IBAN geçersiz');
    else if (nakitHesaplar(depo, true).some(x => x.iban === ibanDuzelt(g.iban!))) h.push('Bu IBAN ile açılmış bir hesap zaten var');
  } else if (g.iban) h.push('Kasa hesabında IBAN olmaz');
  if (h.length) throw new DefterHatasi('NAKIT', h.join('; '));

  return depo.islemde(() => {
    const ana = g.tur === 'kasa' ? '100' : '102';
    const n = depo.seriSonraki(`alt-hesap-${ana}`);
    if (n > 99) throw new DefterHatasi('ALT_HESAP', `${ana} altında boş alt hesap kalmadı`);
    const kod = `${g.tur === 'kasa' ? 'K' : 'B'}${String(n).padStart(2, '0')}`;
    const hesap: NakitHesap = {
      kod, tur: g.tur, ad: g.ad.trim(), paraBirimi, hesap: `${ana}.${String(n).padStart(2, '0')}`,
      ...(g.iban ? { iban: ibanDuzelt(g.iban), ...(ibanBankaKodu(g.iban) ? { bankaKodu: ibanBankaKodu(g.iban)! } : {}) } : {}),
      ...(g.banka ? { banka: g.banka } : {}), ...(g.sube ? { sube: g.sube } : {}),
      pasif: false, acilis: turkiyeGunu(zaman),
    };
    depo.kartYaz(KART, kod, hesap);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'nakit hesap açılış', ayrinti: `${kod} ${hesap.ad} · ${hesap.hesap} · ${paraBirimi}` });
    return hesap;
  });
}

/** Hesaptaki döviz bakiyesi (döviz kuruşu), birim bazında. */
export function dovizBakiyesi(fisler: readonly Fis[], hesap: string, tarih = '9999-12-31'): Map<string, bigint> {
  const m = new Map<string, bigint>();
  for (const f of fisler) {
    if (f.tarih > tarih) continue;
    for (const s of f.satirlar) {
      if (!s.doviz || !hesabaDahil(s.hesap, hesap)) continue;
      m.set(s.doviz.birim, (m.get(s.doviz.birim) ?? 0n) + (s.borc > 0n ? s.doviz.tutar : -s.doviz.tutar));
    }
  }
  return m;
}

export interface NakitHareketi {
  hesapKodu: string;
  tarih: string;
  /** giriş: tahsil (hesap borçlanır), çıkış: tediye (hesap alacaklanır) */
  yon: 'giris' | 'cikis';
  /** Karşı hesap: 120.0001, 320.0002, 600, 770... */
  karsiHesap: string;
  /**
   * Birden fazla karşı satır gerekiyorsa (banka masrafı, BSMV ayrı satır): karsiHesap yerine bunlar kullanılır,
   * toplamları tutara eşit olmalı.
   */
  karsiSatirlar?: { hesap: string; tutar: Kurus; aciklama?: string }[];
  /** TL tutar (kuruş). Dövizli hesapta döviz × kur ile tutmalı. */
  tutar: Kurus;
  doviz?: DovizBilgisi;
  aciklama: string;
}

/**
 * Kasa tahsil/tediye ya da banka giriş/çıkış fişi yazar. Belge numarasını hesabın yıllık serisinden alır;
 * numara ve fiş aynı işlemdedir, fiş yazılamazsa numara da harcanmaz.
 * @param defter aynı depo üzerinde kurulmuş defter
 */
export function nakitHareketiKaydet(depo: TamDepo, defter: Defter, g: NakitHareketi, kim: Kullanici): Fis {
  if (!ISLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü kasa/banka fişi yazamaz`);
  const h = nakitHesapOku(depo, g.hesapKodu);
  if (!h) throw new DefterHatasi('BULUNAMADI', `Kasa/banka hesabı yok: ${g.hesapKodu}`);
  if (h.pasif) throw new DefterHatasi('PASIF', `${h.kod} pasif hesaba hareket yazılamaz`);
  if (g.tutar <= 0n) throw new DefterHatasi('NEGATIF', 'Tutar pozitif olmalı');
  // Ceza ve gecikme zammı gibi vergiden düşülemeyen gider ödemesi 689'a (KKEG) yazılır (hizmet: vergi.kkeg).
  const kkegNotu: string[] = [];
  const karsilar = (g.karsiSatirlar ?? [{ hesap: g.karsiHesap, tutar: g.tutar }]).map(k => {
    const kk = g.yon === 'cikis' ? kkegKalemi(g.tarih, k.aciklama ?? g.aciklama, k.hesap) : undefined;
    if (!kk) return k;
    kkegNotu.push(`${k.aciklama ?? g.aciklama}: ${kk.ad}, 689'a yazıldı (${kk.dayanak})`);
    return { ...k, hesap: '689' };
  });
  if (karsilar.some(k => hesabaDahil(k.hesap, h.hesap))) throw new DefterHatasi('KARSI', 'Karşı hesap hareketin kendi hesabı olamaz');
  if (karsilar.some(k => k.tutar <= 0n)) throw new DefterHatasi('NEGATIF', 'Karşı satır tutarı pozitif olmalı');
  if (karsilar.reduce((a, k) => a + k.tutar, 0n) !== g.tutar) throw new DefterHatasi('DENGE', 'Karşı satırların toplamı hareket tutarına eşit olmalı');
  if (h.paraBirimi === 'TRY' && g.doviz) throw new DefterHatasi('DOVIZ', `${h.kod} TL hesabıdır; döviz bilgisi verilmez`);
  if (h.paraBirimi !== 'TRY' && g.doviz?.birim !== h.paraBirimi) throw new DefterHatasi('DOVIZ', `${h.kod} ${h.paraBirimi} hesabıdır; her hareket ${h.paraBirimi} tutarı ve kuruyla yazılır`);

  if (h.tur === 'kasa' && g.yon === 'cikis') kasaEksiyeDusmez(depo.fisler(), h, g);
  // Girişte karşı hesap bir kasaysa para o kasadan çıkar (kasadan bankaya yatırma); o kasa da eksiye düşmemeli.
  if (g.yon === 'giris') {
    const kasalar = nakitHesaplar(depo, true).filter(x => x.tur === 'kasa');
    for (const kasa of kasalar) {
      const cikan = karsilar.filter(k => k.hesap === kasa.hesap).reduce((a, k) => a + k.tutar, 0n);
      if (cikan > 0n) kasaEksiyeDusmez(depo.fisler(), kasa, { tarih: g.tarih, tutar: cikan });
    }
  }

  const giris = g.yon === 'giris';
  const nakitSatiri = { hesap: h.hesap, borc: giris ? g.tutar : 0n, alacak: giris ? 0n : g.tutar, ...(g.doviz ? { doviz: g.doviz } : {}) };
  const karsiSatirlar = karsilar.map(k => ({ hesap: k.hesap, borc: giris ? 0n : k.tutar, alacak: giris ? k.tutar : 0n, ...(k.aciklama ? { aciklama: k.aciklama } : {}) }));
  const yil = g.tarih.slice(0, 4);
  const seri = `${h.kod}-${yil}-${giris ? 'TAH' : 'TED'}`;

  return depo.islemde(() => {
    const no = depo.seriSonraki(seri);
    const fis = defter.kaydet({
      tarih: g.tarih, aciklama: g.aciklama, kaynakBelge: `${seri}-${String(no).padStart(6, '0')}`,
      satirlar: giris ? [nakitSatiri, ...karsiSatirlar] : [...karsiSatirlar, nakitSatiri],
    }, kim);
    for (const n of kkegNotu) bildir(depo, { anahtar: `kkeg:${fis.yevmiyeNo}:${n}`, tur: 'kkeg', baslik: 'Vergiden düşülemeyen gider ayrıldı', metin: n, onem: 'bilgi', tarih: g.tarih, hizmet: 'vergi.kkeg' });
    // Nakit sınırı: kasa hareketi o gün aynı tarafla 30.000 TL'yi aşarsa ya da kira kasadan ödenirse bildirim (hizmet: banka.tevsik).
    if (h.tur === 'kasa' || karsilar.some(k => /^100(\.|$)/.test(k.hesap))) tevsikBildir(depo, g.tarih);
    // Dövizli faturası olan cariyle tahsilat/ödeme: kur farkı faturası hatırlatması (hizmet: fatura.kur-farki).
    kurFarkiHatirlat(depo, karsilar.map(k => k.hesap), g.tarih, fis.yevmiyeNo);
    return fis;
  });
}

/** Kasadan çıkış, hareket tarihinde ya da sonraki herhangi bir günde kasayı eksiye düşürüyorsa reddedilir. */
export function kasaEksiyeDusmez(fisler: readonly Fis[], h: NakitHesap, g: Pick<NakitHareketi, 'tarih' | 'tutar' | 'doviz'>) {
  const e = hesapEkstresi(fisler, h.hesap);
  const satirlar = [...e.satirlar.map(s => ({ tarih: s.tarih, tl: s.borc - s.alacak })), { tarih: g.tarih, tl: -g.tutar }]
    .sort((a, b) => a.tarih.localeCompare(b.tarih));
  let b = e.devir;
  for (const s of satirlar) {
    b += s.tl;
    if (b < 0n) throw new DefterHatasi('KASA_EKSI', `${h.kod} kasası ${s.tarih} tarihinde eksiye düşer; kasada olmayan para çıkamaz`);
  }
  if (g.doviz) {
    const kalan = (dovizBakiyesi(fisler, h.hesap).get(g.doviz.birim) ?? 0n) - g.doviz.tutar;
    if (kalan < 0n) throw new DefterHatasi('KASA_EKSI', `${h.kod} kasasında yeterli ${g.doviz.birim} yok`);
  }
}

/**
 * Yalnız TL tutarla fiş yazan işlemler (çek/senet tahsil-ödeme, kart ekstresi, POS) için kasa/banka denetimi:
 * pasif hesap ve dövizli hesap kabul edilmez (döviz satırı olmadan dövizli hesaba yazılırsa döviz bakiyesi bozulur);
 * `cikis` verilirse kasa eksiye düşürülmez.
 */
export function tlNakitDenetle(depo: TamDepo, h: NakitHesap, cikis?: { tarih: string; tutar: Kurus }) {
  if (h.pasif) throw new DefterHatasi('PASIF', `${h.kod} pasif hesaba hareket yazılamaz`);
  if (h.paraBirimi !== 'TRY') throw new DefterHatasi('DOVIZ', `${h.kod} ${h.paraBirimi} hesabıdır; bu işlem yalnız TL kasa/banka hesabıyla yapılır`);
  if (cikis && h.tur === 'kasa') kasaEksiyeDusmez(depo.fisler(), h, cikis);
}

export function nakitBakiyesi(fisler: readonly Fis[], h: NakitHesap, tarih?: string): { tl: Kurus; doviz?: bigint } {
  const tl = hesapBakiyesi(fisler, h.hesap, tarih);
  return h.paraBirimi === 'TRY' ? { tl } : { tl, doviz: dovizBakiyesi(fisler, h.hesap, tarih).get(h.paraBirimi) ?? 0n };
}
