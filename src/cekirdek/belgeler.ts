import { DefterHatasi, type FisGirdisi } from './defter.ts';
import { kdvOraniGecerliMi } from './kurallar.ts';
import { oranla, type Kurus } from './para.ts';

export interface FaturaSatiri {
  aciklama: string;
  /** KDV hariç satır tutarı (miktar × birim fiyat − iskonto), kuruş. */
  matrah: Kurus;
  kdvOrani: bigint;
}

export interface Fatura {
  no: string;
  tarih: string;
  cariHesap: string; // örn. "120.0003"
  satirlar: FaturaSatiri[];
}

/**
 * KDV satır bazında hesaplanır ve yuvarlanır, sonra toplanır.
 * NOT: UBL-TR'deki yuvarlama kuralı (satır mı toplam mı) araştırma kuyruğunda; doğrulanınca burası kesinleşecek.
 */
export function faturaToplamlari(f: Fatura) {
  const kdvler = new Map<bigint, { matrah: Kurus; kdv: Kurus }>();
  for (const s of f.satirlar) {
    if (s.matrah <= 0n) throw new DefterHatasi('TUTAR', `Satır tutarı pozitif olmalı: ${s.aciklama}`);
    if (!kdvOraniGecerliMi(f.tarih, s.kdvOrani)) throw new DefterHatasi('KDV_ORANI', `%${s.kdvOrani} KDV oranı ${f.tarih} tarihinde geçerli değil`);
    const t = kdvler.get(s.kdvOrani) ?? { matrah: 0n, kdv: 0n };
    t.matrah += s.matrah; t.kdv += oranla(s.matrah, s.kdvOrani, 100n);
    kdvler.set(s.kdvOrani, t);
  }
  let matrah = 0n, kdv = 0n;
  for (const t of kdvler.values()) { matrah += t.matrah; kdv += t.kdv; }
  return { kdvler, matrah, kdv, toplam: matrah + kdv };
}

/** Satış faturası → yevmiye fişi: 120 Alıcılar (B) / 600 Yurt İçi Satışlar (A) + 391 Hesaplanan KDV (A). */
export function satisFaturasiFisi(f: Fatura, satisHesabi = '600'): FisGirdisi {
  const t = faturaToplamlari(f);
  const satirlar = [
    { hesap: f.cariHesap, borc: t.toplam, alacak: 0n, aciklama: f.no },
    { hesap: satisHesabi, borc: 0n, alacak: t.matrah, aciklama: f.no },
  ];
  for (const [oran, v] of t.kdvler) if (v.kdv > 0n) satirlar.push({ hesap: `391.${oran.toString().padStart(2, '0')}`, borc: 0n, alacak: v.kdv, aciklama: `%${oran} KDV` });
  return { tarih: f.tarih, aciklama: `Satış faturası ${f.no}`, kaynakBelge: f.no, satirlar };
}

/** Alış / gider faturası → fiş: gider veya stok hesabı (B) + 191 İndirilecek KDV (B) / 320 Satıcılar (A). */
export function alisFaturasiFisi(f: Fatura, giderHesabi: string): FisGirdisi {
  const t = faturaToplamlari(f);
  const satirlar = [{ hesap: giderHesabi, borc: t.matrah, alacak: 0n, aciklama: f.no }];
  for (const [oran, v] of t.kdvler) if (v.kdv > 0n) satirlar.push({ hesap: `191.${oran.toString().padStart(2, '0')}`, borc: v.kdv, alacak: 0n, aciklama: `%${oran} KDV` });
  satirlar.push({ hesap: f.cariHesap, borc: 0n, alacak: t.toplam, aciklama: f.no });
  return { tarih: f.tarih, aciklama: `Alış faturası ${f.no}`, kaynakBelge: f.no, satirlar };
}
