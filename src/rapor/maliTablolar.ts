import type { Fis } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import type { Kurus } from '../cekirdek/para.ts';

/**
 * Gelir tablosu ve bilanço (hizmet: rapor.mali-tablolar; MSUGT ayrıntılı biçim). Defterden anında üretilir.
 * Bilanço: aktif (1-2), pasif (3-4-5). Kapanmamış 6/7 bakiyesi (69x dahil) bu yıl için 590/591'e, önceki yıllar için 570/580'e yansıtılır,
 * böylece aktif = pasif her an kontrol edilebilir. Gelir tablosu: brüt satışlar → net satışlar → brüt kâr → faaliyet kârı →
 * olağan kâr → dönem kârı.
 */
export interface TabloSatiri { kod: string; ad: string; tutar: Kurus }
export interface GelirTablosu {
  satirlar: TabloSatiri[];
  brutSatislar: Kurus; indirimler: Kurus; netSatislar: Kurus; satislarinMaliyeti: Kurus; brutKar: Kurus;
  faaliyetGiderleri: Kurus; faaliyetKari: Kurus; digerGelirler: Kurus; digerGiderler: Kurus; finansmanGiderleri: Kurus;
  olaganKar: Kurus; olaganDisiGelir: Kurus; olaganDisiGider: Kurus; donemKari: Kurus;
}

function bakiyeler(fisler: readonly Fis[], bas: string, bit: string, kapanisDahil = false): Map<string, Kurus> {
  const m = new Map<string, Kurus>();
  for (const f of fisler) if (f.tarih >= bas && f.tarih <= bit && (kapanisDahil || !f.kaynakBelge?.startsWith('KAPANIS-'))
    // Bilanço kapanış fişi (31 Aralık, src/defter/kapanis.ts) bütün hesapları sıfırlar: o günün bilançosu onu saymaz; sonraki
    // tarihlerde 1 Ocak açılış fişi onu geri açtığı için ikisi birlikte okunur.
    && !(f.kaynakBelge?.startsWith('KAPANIS-BILANCO') && f.tarih >= bit)) for (const s of f.satirlar) {
    const k = s.hesap.slice(0, 3); m.set(k, (m.get(k) ?? 0n) + s.borc - s.alacak);
  }
  return m;
}

export function gelirTablosu(fisler: readonly Fis[], bas: string, bit: string): GelirTablosu {
  const b = bakiyeler(fisler, bas, bit);
  const top = (on: string[], isaret: 1n | -1n) => [...b].filter(([k]) => on.some(o => k.startsWith(o))).reduce((a, [, v]) => a + isaret * v, 0n);
  // 7/A maliyet hesapları (7xx) yansıtma yapılmadan raporlanırsa faaliyet gideri sayılır
  const brutSatislar = top(['60'], -1n), indirimler = top(['61'], 1n), satislarinMaliyeti = top(['62'], 1n);
  // 78 grubu (780 finansman gideri, 781 yansıtma, 782 fark) finansman giderine gider: 780 → 781 → 660 yansıtması iki satırı da doğru bırakır.
  const faaliyetGiderleri = top(['63', '7'], 1n) - top(['78'], 1n);
  const digerGelirler = top(['64'], -1n), digerGiderler = top(['65'], 1n), finansmanGiderleri = top(['66', '78'], 1n);
  const olaganDisiGelir = top(['67'], -1n), olaganDisiGider = top(['68'], 1n);
  const netSatislar = brutSatislar - indirimler, brutKar = netSatislar - satislarinMaliyeti, faaliyetKari = brutKar - faaliyetGiderleri;
  const olaganKar = faaliyetKari + digerGelirler - digerGiderler - finansmanGiderleri;
  const donemKari = olaganKar + olaganDisiGelir - olaganDisiGider;
  const satirlar = [...b].filter(([k]) => /^[67]/.test(k) && b.get(k)).sort(([a], [c]) => a.localeCompare(c)).map(([kod, v]) => ({ kod, ad: anaHesap(kod)?.ad ?? kod, tutar: anaHesap(kod)?.normal === 'alacak' ? -v : v }));
  return { satirlar, brutSatislar, indirimler, netSatislar, satislarinMaliyeti, brutKar, faaliyetGiderleri, faaliyetKari, digerGelirler, digerGiderler, finansmanGiderleri, olaganKar, olaganDisiGelir, olaganDisiGider, donemKari };
}

export interface Bilanco { aktif: TabloSatiri[]; pasif: TabloSatiri[]; aktifToplam: Kurus; pasifToplam: Kurus; donemKari: Kurus; dengede: boolean }

/** Bilanço, tarih itibarıyla (yılbaşından itibaren kâr dahil). */
export function bilanco(fisler: readonly Fis[], tarih: string): Bilanco {
  // Bilanço hesapları kapanış fişleriyle birlikte okunur (590'a aktarılan kâr, yeni yılda 590 → 570 aktarımı).
  const yilBasi = `${tarih.slice(0, 4)}-01-01`;
  const b = bakiyeler(fisler, '0000-01-01', tarih, true);
  const donemKari = gelirTablosu(fisler, yilBasi, tarih).donemKari;
  // Kapanmamış sonuç = 6/7 hesaplarında (69x dahil, vergi karşılığı 691 gibi) kalan bakiye; bu yıl 590/591'e, önceki yıllar 570/580'e.
  const sonuc = (m: Map<string, Kurus>) => -[...m].filter(([k]) => /^[67]/.test(k)).reduce((a, [, v]) => a + v, 0n);
  const buYil = sonuc(bakiyeler(fisler, yilBasi, tarih, true));
  const gecmis = sonuc(b) - buYil;
  const aktif: TabloSatiri[] = [], pasif: TabloSatiri[] = [];
  for (const [kod, v] of [...b].sort(([a], [c]) => a.localeCompare(c))) {
    if (!v || /^[6789]/.test(kod)) continue;
    const h = anaHesap(kod);
    if (/^[12]/.test(kod)) aktif.push({ kod, ad: h?.ad ?? kod, tutar: v });
    else pasif.push({ kod, ad: h?.ad ?? kod, tutar: -v });
  }
  if (buYil) pasif.push({ kod: buYil > 0n ? '590' : '591', ad: buYil > 0n ? 'Dönem Net Kârı' : 'Dönem Net Zararı (-)', tutar: buYil });
  if (gecmis) pasif.push({ kod: gecmis > 0n ? '570' : '580', ad: 'Kapanmamış önceki dönem sonucu', tutar: gecmis });
  const aktifToplam = aktif.reduce((a, x) => a + x.tutar, 0n), pasifToplam = pasif.reduce((a, x) => a + x.tutar, 0n);
  return { aktif, pasif, aktifToplam, pasifToplam, donemKari, dengede: aktifToplam === pasifToplam };
}
