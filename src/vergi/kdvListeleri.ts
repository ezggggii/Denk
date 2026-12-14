import { DefterHatasi } from '../cekirdek/defter.ts';
import { KDV_LISTELERI, KDV_ORANLARI, type KdvListeSirasi } from '../cekirdek/kurallar.ts';

/**
 * İndirimli KDV oranı rehberi (hizmet: vergi.kdv-listeleri; 2007/13033 s. BKK ekli I ve II sayılı listeler).
 * Ürün ya da hizmet adından (anahtar kelime) ve varsa GTİP numarasından listelerdeki sırayı bulur, o tarihteki oranı söyler.
 * GTİP eşleşmesi güçlüdür (öneri "gtip"), yalnız kelime eşleşmesi zayıftır ("kelime"): kesin karar kullanıcının.
 * Hiçbir zaman faturayı engellemez; stok kartı ve fatura satırı için uyarı üretir.
 */
export interface KdvListeEslesmesi { sira: KdvListeSirasi; oran: bigint; dayanak: 'gtip' | 'kelime' }
export interface KdvOraniKontrolu { oneri?: bigint; eslesmeler: KdvListeEslesmesi[]; uyarilar: string[] }

const kucuk = (s: string) => s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Anahtar kelime metinde kelime başında geçiyor mu; 4 harften kısa kelimeler tam kelime olarak aranır ("su" ≠ "sucuk"). */
function kelimeVar(metin: string, kelime: string): boolean {
  const k = kucuk(kelime).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^| )${k}${k.length < 4 ? '( |$)' : ''}`, 'u').test(metin);
}

/** Listeye göre oran: I → KDV_ORANLARI'nın ilk oranı, II → ikincisi; listede yoksa genel oran (sonuncusu). */
export function listeOrani(liste: 'I' | 'II' | 'genel', tarih: string): bigint {
  const o = KDV_ORANLARI.gecerli(tarih).deger;
  return liste === 'I' ? o[0]! : liste === 'II' ? o[1]! : o[o.length - 1]!;
}

export function kdvListesiAra(g: { ad: string; gtip?: string }, tarih: string): KdvListeEslesmesi[] {
  const sirala = KDV_LISTELERI.gecerli(tarih).deger;
  const gtip = g.gtip?.replace(/\D/g, '');
  if (g.gtip !== undefined && (!gtip || gtip.length < 4 || gtip.length > 12)) throw new DefterHatasi('GTIP', `GTİP 4-12 haneli olmalı: ${g.gtip}`);
  const metin = kucuk(g.ad);
  const out: KdvListeEslesmesi[] = [];
  for (const s of sirala) {
    const oran = listeOrani(s.liste, tarih);
    if (gtip && s.gtip?.some(p => gtip.startsWith(p)) && !s.haric?.some(h => gtip.startsWith(h))) out.push({ sira: s, oran, dayanak: 'gtip' });
    else if (!gtip && metin && s.anahtar.some(k => kelimeVar(metin, k))) out.push({ sira: s, oran, dayanak: 'kelime' });
  }
  return out;
}

/**
 * Seçilen oranı listelerle karşılaştırır. GTİP verilmiş ve hiçbir sıraya girmiyorsa genel oran önerilir (GTİP'siz hizmet
 * sıraları ayrıca kelimeyle aranır). İndirimli oran seçilmiş ama dayanak bulunamamışsa uyarır.
 */
export function kdvOraniKontrol(g: { ad: string; gtip?: string }, oran: bigint, tarih: string): KdvOraniKontrolu {
  let eslesmeler = kdvListesiAra(g, tarih);
  // GTİP'li aramada, GTİP'i olmayan (hizmet ve tanımla belirlenen) sıralar için kelimeyle de bak
  if (g.gtip) eslesmeler = [...eslesmeler, ...kdvListesiAra({ ad: g.ad }, tarih).filter(e => !e.sira.gtip)];
  const genel = listeOrani('genel', tarih);
  const uyarilar: string[] = [];
  const kesin = eslesmeler.filter(e => e.dayanak === 'gtip');
  const oranlar = [...new Set((kesin.length ? kesin : eslesmeler).map(e => e.oran))];
  let oneri: bigint | undefined;
  if (kesin.length && oranlar.length === 1) oneri = oranlar[0];
  else if (g.gtip && !eslesmeler.length) oneri = genel;
  else if (eslesmeler.length && oranlar.length === 1) oneri = oranlar[0];
  const ad = (e: KdvListeEslesmesi) => `${e.sira.liste} sayılı liste ${e.sira.sira} (${e.sira.ozet})`;
  if (oneri !== undefined && oneri !== oran) {
    const e = (kesin.length ? kesin : eslesmeler)[0];
    uyarilar.push(e ? `%${oran} seçildi; ${ad(e)} kapsamında görünüyor, oran %${oneri} olmalı.` : `%${oran} seçildi; GTİP indirimli listelerde yok, genel oran %${oneri}.`);
  }
  if (oranlar.length > 1) uyarilar.push(`Birden çok sıraya uyuyor (${eslesmeler.map(e => `${e.sira.liste}/${e.sira.sira} %${e.oran}`).join(', ')}); GTİP girin ya da mali müşavire sorun.`);
  if (oran !== genel && oran !== 0n && !eslesmeler.some(e => e.oran === oran)) uyarilar.push(`%${oran} indirimli oran seçildi ama listelerde dayanağı bulunamadı; GTİP girin ya da dayanağı açıklamaya yazın.`);
  if (!kesin.length && eslesmeler.length && oneri !== undefined) uyarilar.push('Eşleşme yalnız ürün adından; sıranın ayrıntılı şartları (GTİP, alıcı, alan sınırı) kontrol edilmeli.');
  return { ...(oneri !== undefined ? { oneri } : {}), eslesmeler, uyarilar };
}
