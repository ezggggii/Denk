import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Bildirimler (hizmet: genel.bildirim). Programın kendiliğinden ürettiği uyarılar (vergi günü, vadesi gelen çek, kritik stok,
 * okunamayan belge, e-belge hatası...) tek kutuda toplanır. Aynı anahtarla ikinci bildirim üretilmez; okundu işareti kişiye özeldir.
 */
export type Onem = 'bilgi' | 'uyari' | 'kritik';
export interface Bildirim { anahtar: string; tur: string; baslik: string; metin: string; onem: Onem; tarih: string; hizmet: string; okuyanlar: string[]; sonTarih?: string }

const KART = 'bildirim';
export const bildirimler = (depo: TamDepo, kullanici?: string, okunmamis = false) =>
  depo.kartlar<Bildirim>(KART).filter(b => !okunmamis || !kullanici || !b.okuyanlar.includes(kullanici)).sort((a, b) => b.tarih.localeCompare(a.tarih) || a.anahtar.localeCompare(b.anahtar));

/** Bildirim ekler; aynı anahtar varsa eklemez ve false döner. */
export function bildir(depo: TamDepo, b: Omit<Bildirim, 'okuyanlar'>): boolean {
  if (depo.kart(KART, b.anahtar)) return false;
  depo.kartYaz(KART, b.anahtar, { ...b, okuyanlar: [] });
  return true;
}
export function okundu(depo: TamDepo, anahtar: string, kullanici: string) {
  const b = depo.kart<Bildirim>(KART, anahtar);
  if (b && !b.okuyanlar.includes(kullanici)) depo.kartYaz(KART, anahtar, { ...b, okuyanlar: [...b.okuyanlar, kullanici] });
}
