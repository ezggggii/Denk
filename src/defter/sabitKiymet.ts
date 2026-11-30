import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { AMORTISMAN, BINEK_OTO, VUK_TUTARLARI } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Demirbaş ve amortisman (hizmet: defter.sabit-kiymet; VUK 313-321).
 * - Maliyeti doğrudan gider sınırını aşmayan alım gider yazılabilir (VUK 313); aşan aktifleştirilir.
 * - Faydalı ömür ve oran GİB listesinden (kural tablosu); normal (eşit) veya azalan bakiyeler (normal oranın 2 katı, en çok %50).
 * - Amortisman yıllıktır ve ilk yılda tam ayrılır; binek otomobilde ilk yıl kıst (ay hesabı) uygulanır, kalan son yıla aktarılır.
 * - Binek otomobilde amortismana esas tutar sınırı aşan kısım KKEG'dir (GVK 40/5).
 * - Özel maliyet (264) amortismanı 268'e, diğerleri 257'ye. Gider hesabı varsayılan 770.
 * - Satışta birikmiş amortisman kapatılır, kâr 679, zarar 689 (sabit kıymet satış kâr/zararı).
 */
export type AmortismanYontemi = 'normal' | 'azalan';
export interface SabitKiymet {
  kod: string; ad: string; sinif: string; hesap: string; alisTarihi: string; maliyet: Kurus;
  omur: number; yontem: AmortismanYontemi; giderHesabi: string; binek: boolean;
  /** Binek: ÖTV ve KDV maliyete eklendi mi (amortisman sınırı buna göre) */
  vergilerMaliyette?: boolean;
  satildi?: { tarih: string; bedel: Kurus; yevmiyeNo: number };
  ayrilan: { yil: number; tutar: Kurus; kkeg: Kurus; yevmiyeNo: number }[];
}

const KART = 'sabit-kiymet';
export const sabitKiymetler = (depo: TamDepo) => depo.kartlar<SabitKiymet>(KART);
export const sabitKiymetOku = (depo: TamDepo, kod: string) => depo.kart<SabitKiymet>(KART, kod);

/** Alımda: gider mi, aktif mi? */
export function giderMiAktifMi(maliyet: Kurus, tarih: string): { karar: 'gider' | 'aktif'; neden: string } {
  const sinir = VUK_TUTARLARI.gecerli(tarih).deger.dogrudanGiderSiniri;
  return maliyet <= sinir ? { karar: 'gider', neden: `Maliyet ${tlYaz(sinir)} TL doğrudan gider sınırını aşmıyor; doğrudan gider yazılabilir (VUK 313)` }
    : { karar: 'aktif', neden: `Maliyet ${tlYaz(sinir)} TL sınırını aşıyor; demirbaş olarak aktifleştirilip amortismana tabi tutulmalı` };
}

export function sabitKiymetEkle(depo: TamDepo, g: Omit<SabitKiymet, 'kod' | 'omur' | 'ayrilan' | 'giderHesabi'> & { omur?: number; giderHesabi?: string }, kim: Kullanici): SabitKiymet {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Demirbaş kartını işletme sahibi veya mali müşavir açar');
  if (!/^(25[0-8]|26[0-4])/.test(g.hesap)) throw new DefterHatasi('HESAP', 'Demirbaş 25x veya 26x hesabında olmalı');
  if (g.maliyet <= 0n) throw new DefterHatasi('TUTAR', 'Maliyet pozitif olmalı');
  const omur = g.omur ?? AMORTISMAN.gecerli(g.alisTarihi).deger.omurler.get(g.sinif);
  if (!omur) throw new DefterHatasi('OMUR', `${g.sinif} için faydalı ömür listede yok; mali müşavir ömrü girmeli`);
  if (g.hesap.startsWith('250')) throw new DefterHatasi('HESAP', 'Arsa ve arazi amortismana tabi değildir');
  const kod = `D${String(depo.seriSonraki('sabit-kiymet')).padStart(5, '0')}`;
  const k: SabitKiymet = { ...g, kod, omur, giderHesabi: g.giderHesabi ?? '770', ayrilan: [] };
  depo.kartYaz(KART, kod, k);
  return k;
}

/** Bir yılın amortismanını hesaplar (kayıt yapmaz). */
export function yillikAmortisman(k: SabitKiymet, yil: number): { tutar: Kurus; kkeg: Kurus; kalan: Kurus; sonYil: boolean } {
  const alisYili = Number(k.alisTarihi.slice(0, 4));
  if (yil < alisYili) return { tutar: 0n, kkeg: 0n, kalan: k.maliyet, sonYil: false };
  const onceki = k.ayrilan.filter(a => a.yil < yil).reduce((a, x) => a + x.tutar + x.kkeg, 0n);
  const kalan = k.maliyet - onceki;
  if (kalan <= 0n || (k.satildi && Number(k.satildi.tarih.slice(0, 4)) <= yil)) return { tutar: 0n, kkeg: 0n, kalan, sonYil: true };
  const sira = yil - alisYili + 1;
  const kist = k.binek ? 13 - Number(k.alisTarihi.slice(5, 7)) : 12; // binek: alış ayı dahil kalan aylar
  let tutar: Kurus;
  const sonYil = sira >= k.omur + (k.binek && kist < 12 ? 1 : 0);
  if (sonYil) tutar = kalan;
  else if (k.yontem === 'normal') {
    const yillik = oranla(k.maliyet, 1n, BigInt(k.omur));
    tutar = sira === 1 && kist < 12 ? oranla(yillik, BigInt(kist), 12n) : yillik;
    if (tutar > kalan) tutar = kalan;
  } else {
    const t = AMORTISMAN.gecerli(k.alisTarihi).deger;
    const oranB = Math.min(Math.round((t.azalanKatsayi * 10_000) / k.omur), t.azalanAzamiOran * 100); // yüzde × 100
    tutar = oranla(kalan, BigInt(oranB), 10_000n);
    if (sira === 1 && kist < 12) tutar = oranla(tutar, BigInt(kist), 12n);
  }
  // Binek sınırı: amortismana esas tutar sınırı aşarsa, aşan orana isabet eden kısım KKEG
  let kkeg = 0n;
  if (k.binek) {
    const b = BINEK_OTO.gecerli(k.alisTarihi).deger;
    const sinir = k.vergilerMaliyette ? b.amortismanOtvKdvDahil : b.amortismanOtvKdvHaric;
    if (k.maliyet > sinir) { const kabul = oranla(tutar, sinir, k.maliyet); kkeg = tutar - kabul; tutar = kabul; }
  }
  return { tutar, kkeg, kalan, sonYil };
}

/** Yıl sonu amortisman fişi: gider (B) [+ 689 KKEG (B)] / 257 veya 268 (A). Yalnız mali müşavir. */
export function amortismanAyir(depo: TamDepo, defter: Defter, yil: number, kim: Kullanici): Fis | undefined {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Amortisman fişini mali müşavir kaydeder');
  const kartlar = sabitKiymetler(depo).filter(k => !k.ayrilan.some(a => a.yil === yil));
  const hesaplar = kartlar.map(k => ({ k, h: yillikAmortisman(k, yil) })).filter(x => x.h.tutar + x.h.kkeg > 0n);
  if (!hesaplar.length) return undefined;
  const satirlar: FisSatiri[] = [];
  for (const { k, h } of hesaplar) {
    const birikmis = k.hesap.startsWith('26') ? '268' : '257';
    if (h.tutar) satirlar.push({ hesap: k.giderHesabi, borc: h.tutar, alacak: 0n, aciklama: `${k.kod} ${k.ad}` });
    if (h.kkeg) satirlar.push({ hesap: '689', borc: h.kkeg, alacak: 0n, aciklama: `${k.kod} binek amortismanı KKEG` });
    satirlar.push({ hesap: birikmis, borc: 0n, alacak: h.tutar + h.kkeg, aciklama: `${k.kod} ${k.ad}` });
  }
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: `${yil}-12-31`, aciklama: `${yil} yılı amortismanları`, kaynakBelge: `AMORTISMAN-${yil}`, satirlar }, kim);
    for (const { k, h } of hesaplar) depo.kartYaz(KART, k.kod, { ...k, ayrilan: [...k.ayrilan, { yil, tutar: h.tutar, kkeg: h.kkeg, yevmiyeNo: fis.yevmiyeNo }] });
    return fis;
  });
}

/** Demirbaş satışı: bedel KDV hariç; tahsil hesabı ve KDV ayrı satır. */
export function sabitKiymetSat(depo: TamDepo, defter: Defter, kod: string, g: { tarih: string; bedel: Kurus; kdvOrani: bigint; karsiHesap: string }, kim: Kullanici): Fis {
  const k = sabitKiymetOku(depo, kod);
  if (!k || k.satildi) throw new DefterHatasi('DURUM', `${kod} satılabilir durumda değil`);
  const birikmis = k.ayrilan.reduce((a, x) => a + x.tutar + x.kkeg, 0n);
  const net = k.maliyet - birikmis;
  const kdv = oranla(g.bedel, g.kdvOrani, 100n);
  const fark = g.bedel - net;
  const bh = k.hesap.startsWith('26') ? '268' : '257';
  const satirlar: FisSatiri[] = [
    { hesap: g.karsiHesap, borc: g.bedel + kdv, alacak: 0n },
    ...(birikmis ? [{ hesap: bh, borc: birikmis, alacak: 0n }] : []),
    ...(fark < 0n ? [{ hesap: '689', borc: -fark, alacak: 0n, aciklama: 'Sabit kıymet satış zararı' }] : []),
    { hesap: k.hesap, borc: 0n, alacak: k.maliyet },
    ...(fark > 0n ? [{ hesap: '679', borc: 0n, alacak: fark, aciklama: 'Sabit kıymet satış kârı' }] : []),
    ...(kdv ? [{ hesap: `391.${g.kdvOrani.toString().padStart(2, '0')}`, borc: 0n, alacak: kdv, kdvMatrahi: g.bedel }] : []),
  ];
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Demirbaş satışı ${k.kod} ${k.ad}`, kaynakBelge: k.kod, satirlar }, kim);
    depo.kartYaz(KART, kod, { ...k, satildi: { tarih: g.tarih, bedel: g.bedel, yevmiyeNo: fis.yevmiyeNo } });
    return fis;
  });
}
