import { DefterHatasi } from '../cekirdek/defter.ts';
import { GELIR_VERGISI_TARIFESI, GECIKME_ZAMMI, KURUMLAR_VERGISI_ORANI, STOPAJ_ORANLARI } from '../cekirdek/kurallar.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';

/**
 * Vergi hesaplayıcıları (hizmet: vergi.hesaplayici). Mihsap'taki hesaplayıcıların karşılıkları ve fazlası.
 * Hepsi kural tablosundan okur; tarih verilmeden hesap yapılmaz.
 */

/** Gelir vergisi (GVK 103): artan oranlı tarife; ücret gelirinde ücret tarifesi. */
export function gelirVergisi(matrah: Kurus, yil: number, ucret = false): { vergi: Kurus; dilimler: { oran: number; matrah: Kurus; vergi: Kurus }[]; ortalamaOran: string } {
  if (matrah < 0n) throw new DefterHatasi('TUTAR', 'Matrah eksi olamaz');
  const t = GELIR_VERGISI_TARIFESI.gecerli(`${yil}-06-30`).deger[ucret ? 'ucret' : 'ucretDisi'];
  let alt = 0n, vergi = 0n;
  const dilimler: { oran: number; matrah: Kurus; vergi: Kurus }[] = [];
  for (const d of t) {
    const ust = d.sinir ?? matrah;
    if (matrah <= alt) break;
    const parca = (matrah < ust ? matrah : ust) - alt;
    if (parca > 0n) { const v = oranla(parca, BigInt(d.oran), 100n); dilimler.push({ oran: d.oran, matrah: parca, vergi: v }); vergi += v; }
    if (d.sinir === null) break;
    alt = d.sinir;
  }
  const ort = matrah ? Number((vergi * 10_000n) / matrah) / 100 : 0;
  return { vergi, dilimler, ortalamaOran: ort.toFixed(2) };
}

/** Kurumlar vergisi (KVK 32). */
export function kurumlarVergisi(matrah: Kurus, yil: number): Kurus {
  if (matrah <= 0n) return 0n;
  return oranla(matrah, BigInt(KURUMLAR_VERGISI_ORANI.gecerli(`${yil}-06-30`).deger.genel), 100n);
}

/**
 * Finansman gider kısıtlaması (GVK 41/9, KVK 11/1-i): yabancı kaynak öz kaynağı aşıyorsa, aşan kısma isabet eden
 * finansman giderinin %10'u kanunen kabul edilmeyen giderdir. Kısıtlama oranı Cumhurbaşkanı kararıyla belirlenir (%10, doğrulanacak).
 */
export function finansmanGiderKisitlamasi(g: { yabanciKaynak: Kurus; ozKaynak: Kurus; finansmanGideri: Kurus; oranYuzde?: number }): { asan: Kurus; isabetEden: Kurus; kkeg: Kurus } {
  const asan = g.yabanciKaynak > g.ozKaynak ? g.yabanciKaynak - g.ozKaynak : 0n;
  if (!asan || !g.yabanciKaynak) return { asan: 0n, isabetEden: 0n, kkeg: 0n };
  const isabetEden = oranla(g.finansmanGideri, asan, g.yabanciKaynak);
  return { asan, isabetEden, kkeg: oranla(isabetEden, BigInt(g.oranYuzde ?? 10), 100n) };
}

/** Gecikme zammı (6183 m. 51): her ay ve ay kesri için aylık oran; ay kesri gün hesabıyla (doğrulanacak: kesir ay uygulaması). */
export function gecikmeZammi(asil: Kurus, vade: string, odeme: string): { gun: number; zam: Kurus; oran: string } {
  if (odeme <= vade) return { gun: 0, zam: 0n, oran: '0' };
  const gun = Math.round((Date.parse(odeme) - Date.parse(vade)) / 86_400_000);
  const oran = GECIKME_ZAMMI.gecerli(vade).deger.aylik;
  const [t, k = ''] = oran.split('.');
  // aylık oran × gün / 30
  const zam = oranla(asil * BigInt(gun), BigInt(t! + k), 30n * 100n * 10n ** BigInt(k.length));
  return { gun, zam, oran };
}

/** Kira stopajı: netten brüte ve brütten nete (işyeri kirası). */
export function kiraBrutNet(tutar: Kurus, yon: 'brutten-nete' | 'netten-brute', tarih: string): { brut: Kurus; stopaj: Kurus; net: Kurus } {
  const oran = BigInt(STOPAJ_ORANLARI.gecerli(tarih).deger.get('kira-isyeri')!);
  if (yon === 'brutten-nete') { const s = oranla(tutar, oran, 100n); return { brut: tutar, stopaj: s, net: tutar - s }; }
  const brut = oranla(tutar, 100n, 100n - oran);
  return { brut, stopaj: brut - tutar, net: tutar };
}
