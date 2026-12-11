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
  const ort = matrah ? Number(oranla(vergi, 10_000n, matrah)) / 100 : 0; // yarım kuruş gibi yarım baz puan yukarı yuvarlanır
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

/**
 * Gecikme zammı (6183 m. 51): vadeden itibaren her tam ay için o ayın başında geçerli aylık oran, ay kesri için gün hesabıyla
 * (aylık oran × gün / 30) her güne o gün geçerli oran. Bir aylık süre içinde oran değişirse o ayın tamamına eski oran uygulanır
 * (PwC Vergi Bülteni 2025/33'teki genel kural; doğrulanacak). Yeni oran geçmişe yürümez. Tek yuvarlama en sonda yapılır.
 */
export function gecikmeZammi(asil: Kurus, vade: string, odeme: string): { gun: number; zam: Kurus; oran: string; parcalar: { bas: string; bit: string; oran: string; ay?: number; gun?: number }[] } {
  if (odeme <= vade) return { gun: 0, zam: 0n, oran: '0', parcalar: [] };
  const gun = Math.round((Date.parse(odeme) - Date.parse(vade)) / 86_400_000);
  const yuzBin = (t: string) => { const [a, b = ''] = GECIKME_ZAMMI.gecerli(t).deger.aylik.split('.'); return BigInt(a!) * 100n + BigInt((b + '00').slice(0, 2)); }; // %4,5 → 450
  const ayEkle = (t: string) => {
    const [y, a, g] = t.split('-').map(Number);
    const son = new Date(Date.UTC(y!, a! + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y!, a!, Math.min(g!, son))).toISOString().slice(0, 10);
  };
  const gunEkle = (t: string, n: number) => new Date(Date.parse(`${t}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const parcalar: { bas: string; bit: string; oran: string; ay?: number; gun?: number }[] = [];
  let pay = 0n, bas = vade;
  for (let sonraki = ayEkle(bas); sonraki <= odeme; bas = sonraki, sonraki = ayEkle(bas)) {
    pay += yuzBin(bas) * 30n;
    parcalar.push({ bas, bit: sonraki, oran: GECIKME_ZAMMI.gecerli(bas).deger.aylik, ay: 1 });
  }
  for (let t = bas; t < odeme; t = gunEkle(t, 1)) {
    const gunlukGun = gunEkle(t, 1); // gecikmenin işlediği gün
    pay += yuzBin(gunlukGun);
    const o = GECIKME_ZAMMI.gecerli(gunlukGun).deger.aylik, son = parcalar.at(-1);
    if (son && son.gun !== undefined && son.oran === o) { son.gun++; son.bit = gunlukGun; } else parcalar.push({ bas: t, bit: gunlukGun, oran: o, gun: 1 });
  }
  return { gun, zam: oranla(asil * pay, 1n, 30n * 100n * 100n), oran: GECIKME_ZAMMI.gecerli(odeme).deger.aylik, parcalar };
}

/** Kira stopajı: netten brüte ve brütten nete (işyeri kirası). */
export function kiraBrutNet(tutar: Kurus, yon: 'brutten-nete' | 'netten-brute', tarih: string): { brut: Kurus; stopaj: Kurus; net: Kurus } {
  const oran = BigInt(STOPAJ_ORANLARI.gecerli(tarih).deger.get('kira-isyeri')!);
  if (yon === 'brutten-nete') { const s = oranla(tutar, oran, 100n); return { brut: tutar, stopaj: s, net: tutar - s }; }
  const brut = oranla(tutar, 100n, 100n - oran);
  return { brut, stopaj: brut - tutar, net: tutar };
}
