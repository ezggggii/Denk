import { NACE_KDV_KONTROLU } from '../cekirdek/kurallar.ts';
import type { Firma } from '../kartlar/firma.ts';

/**
 * NACE koduna uygun KDV oranı uyarısı (yükümlülük: nace-kdv; hizmet: fatura.satis).
 *
 * GİB kontrolü ertelendi ve resmî eşleşme tablosu yok (bkz. NACE_KDV_KONTROLU). Program yine de hazır: satıcının ana ve ek
 * faaliyet kodlarından en az biri için tabloda eşleşme varsa ve kalemin oranı bunların hiçbirine uymuyorsa, fatura kesilmeden
 * önce uyarır. Kalem "oran kontrolü dışı" (GİB 555) işaretliyse uyarmaz. İade ve tevkifatlı kalemler GİB duyurusuna göre kontrol
 * dışıdır. Kontrol yürürlüğe girince faaliyet kodu girilmemiş firmaya ayrıca uyarı verir. Hiçbir durumda faturayı engellemez.
 */
export interface NaceKalemi { aciklama: string; kdvOrani: bigint; tevkifatIsTuru?: string; oranKontroluDisi?: boolean }

export function naceKdvUyarilari(firma: Pick<Firma, 'nace' | 'ekNaceKodlari'>, kalemler: readonly NaceKalemi[], tarih: string, tablo = NACE_KDV_KONTROLU.gecerli(tarih).deger): string[] {
  const uyarilar: string[] = [];
  const kodlar = [firma.nace, ...(firma.ekNaceKodlari ?? [])].filter((x): x is string => !!x);
  if (!kodlar.length) {
    if (tablo.yururlukte) uyarilar.push('Firmanın faaliyet (NACE) kodu girilmemiş; GİB e-Faturada KDV oranını faaliyet koduna göre kontrol ediyor. Ayarlar > Firma bilgilerinden girin.');
    return uyarilar;
  }
  // En uzun (en özel) eşleşme kazanır: "56.10.03" girdisi "56.10" girdisinden önce gelir.
  const izinli = (kod: string) => tablo.eslesmeler.filter(e => kod === e.nace || kod.startsWith(`${e.nace}.`)).sort((a, b) => b.nace.length - a.nace.length)[0]?.oranlar;
  const listeler = kodlar.map(izinli).filter((x): x is readonly bigint[] => !!x);
  if (!listeler.length) return uyarilar;
  if (listeler.length < kodlar.length) return uyarilar; // eşleşmesi bilinmeyen bir kod varsa o kod her oranı karşılayabilir; yanlış uyarı verilmez
  const tumOranlar = new Set(listeler.flat());
  for (const k of kalemler) {
    if (k.oranKontroluDisi || k.tevkifatIsTuru || k.kdvOrani === 0n) continue;
    if (!tumOranlar.has(k.kdvOrani)) {
      uyarilar.push(`"${k.aciklama}" kaleminde %${k.kdvOrani} KDV, faaliyet kodlarınızla (${kodlar.join(', ')}) uyuşmuyor; beklenen ${[...tumOranlar].map(o => `%${o}`).join(' ya da ')}. `
        + (tablo.yururlukte ? 'GİB bu faturayı reddedebilir. ' : '') + 'Oran doğruysa kalemi "oran kontrolü dışı" (555) işaretleyin ya da mali müşavirinize danışın.');
    }
  }
  return uyarilar;
}
