/**
 * Para: tüm tutarlar kuruş cinsinden bigint olarak tutulur.
 * Kayan noktalı sayı (number) hiçbir tutar hesabında kullanılmaz.
 */
export type Kurus = bigint;

const TR_TUTAR = /^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+(,\d{1,2})?$/;

/** "1.269,50" veya "1269,5" gibi Türkçe yazımı kuruşa çevirir. */
export function tlOku(metin: string): Kurus {
  const s = metin.trim().replace(/\s*(₺|TL)$/i, '');
  if (!TR_TUTAR.test(s)) throw new Error(`Geçersiz tutar: "${metin}"`);
  const negatif = s.startsWith('-');
  const [tam, kesir = ''] = s.replace('-', '').replace(/\./g, '').split(',');
  const k = BigInt(tam) * 100n + BigInt((kesir + '00').slice(0, 2));
  return negatif ? -k : k;
}

/** Kuruşu "1.269,50" biçiminde yazar. */
export function tlYaz(k: Kurus): string {
  const negatif = k < 0n;
  const m = negatif ? -k : k;
  const tam = (m / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const kesir = (m % 100n).toString().padStart(2, '0');
  return `${negatif ? '-' : ''}${tam},${kesir}`;
}

/**
 * Tutarı pay/payda oranıyla çarpar, yarım kuruşu sıfırdan uzağa yuvarlar.
 * Örnek: KDV %20 → oranla(matrah, 20n, 100n); tevkifat 7/10 → oranla(kdv, 7n, 10n).
 */
export function oranla(tutar: Kurus, pay: bigint, payda: bigint): Kurus {
  if (payda <= 0n) throw new Error('Payda pozitif olmalı');
  const ham = tutar * pay;
  const negatif = ham < 0n;
  const m = negatif ? -ham : ham;
  const sonuc = (m * 2n + payda) / (payda * 2n);
  return negatif ? -sonuc : sonuc;
}

/** KDV dahil tutardan matrahı ve KDV'yi ayırır; ikisinin toplamı her zaman dahil tutara eşittir. */
export function kdvAyir(dahil: Kurus, oranYuzde: bigint): { matrah: Kurus; kdv: Kurus } {
  const matrah = oranla(dahil, 100n, 100n + oranYuzde);
  return { matrah, kdv: dahil - matrah };
}
