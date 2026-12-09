/**
 * Ürün kimliği. Ürün adı: Denk. Ad yalnız buradan değişir.
 * Alan adı (denk.app) alınmadı, yer tutucudur; arayüzde, belgelerde ve e-posta adreslerinde
 * ad doğrudan yazılmaz, buradan okunur. Ad değişirse yalnızca bu dosya değişir.
 */
export const URUN = {
  ad: 'Denk',
  kisaAd: 'denk',
  belgeEpostaAlani: 'belge.denk.app',
  mobilAd: 'Denk Cep',
} as const;
