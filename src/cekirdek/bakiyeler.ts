import { anaHesap } from './hesapPlani.ts';
import type { Fis } from './defter.ts';
import type { Kurus } from './para.ts';

export interface BakiyeSatiri {
  hesap: string;
  ad: string;
  borc: Kurus;
  alacak: Kurus;
  borcBakiye: Kurus;
  alacakBakiye: Kurus;
}

export interface HesapBakiyeleri {
  satirlar: BakiyeSatiri[];
  toplam: { borc: Kurus; alacak: Kurus; borcBakiye: Kurus; alacakBakiye: Kurus };
  dengede: boolean;
}

/**
 * Hesap bakiyeleri listesi. Ters kayıtlar dahil tüm fişler toplanır, böylece iptal edilen fiş ile iptali birbirini sıfırlar.
 * @param duzey 3 = ana hesap, 6 = "770.01" gibi alt hesap düzeyi (nokta dahil karakter sayısı).
 *   Kesim bölüm ortasına düşerse bölümün sonuna uzatılır: 120.0001 ile 120.0002 "120.000" altında birleşmesin.
 */
export function bakiyeleriCikar(fisler: readonly Fis[], bas: string, bit: string, duzey = 3): HesapBakiyeleri {
  const m = new Map<string, { borc: Kurus; alacak: Kurus }>();
  for (const f of fisler) {
    if (f.tarih < bas || f.tarih > bit) continue;
    for (const s of f.satirlar) {
      const nokta = s.hesap.indexOf('.', duzey);
      const k = duzey >= s.hesap.length || s.hesap[duzey] === '.' ? s.hesap.slice(0, duzey) : s.hesap.slice(0, nokta < 0 ? undefined : nokta);
      const t = m.get(k) ?? { borc: 0n, alacak: 0n };
      t.borc += s.borc; t.alacak += s.alacak;
      m.set(k, t);
    }
  }
  const satirlar = [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([hesap, t]) => {
    const fark = t.borc - t.alacak;
    return { hesap, ad: anaHesap(hesap)?.ad ?? hesap, borc: t.borc, alacak: t.alacak, borcBakiye: fark > 0n ? fark : 0n, alacakBakiye: fark < 0n ? -fark : 0n };
  });
  const toplam = satirlar.reduce((a, s) => ({ borc: a.borc + s.borc, alacak: a.alacak + s.alacak, borcBakiye: a.borcBakiye + s.borcBakiye, alacakBakiye: a.alacakBakiye + s.alacakBakiye }),
    { borc: 0n, alacak: 0n, borcBakiye: 0n, alacakBakiye: 0n });
  return { satirlar, toplam, dengede: toplam.borc === toplam.alacak && toplam.borcBakiye === toplam.alacakBakiye };
}
