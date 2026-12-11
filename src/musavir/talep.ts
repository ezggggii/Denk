import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bildir } from '../genel/bildirim.ts';

/**
 * Mali Müşavirim (hizmet: musavir.isletme-tarafi). İşletme ile müşavir aynı veritabanını görür; e-posta ve telefon trafiği
 * yerine talepler ve mesajlar burada durur. Müşavir eksik belge ister → işletmeye bildirim düşer → işletme belgeyi yükleyip
 * talebe bağlar → müşavir kapatır. Her adım tarihli ve kim yaptıysa adıyla saklanır.
 */
export type TalepTuru = 'eksik-belge' | 'bilgi' | 'onay' | 'odeme';
export type TalepDurumu = 'acik' | 'yanitlandi' | 'kapandi';
export interface Talep {
  no: number; tur: TalepTuru; baslik: string; ayrinti: string; donem?: string; sonTarih?: string;
  acan: string; acilis: string; durum: TalepDurumu;
  yanitlar: { kim: string; zaman: string; metin: string; belgeler: string[] }[];
}
export interface Mesaj { no: number; kim: string; rol: string; zaman: string; metin: string; okundu: string[] }

const TALEP = 'talep', MESAJ = 'mesaj';
const anahtar = (no: number) => String(no).padStart(6, '0');
const kimYaz = (k: Kullanici) => `${k.ad} (${k.rol})`;

export const talepler = (depo: TamDepo) => depo.kartlar<Talep>(TALEP);
export const acikTalepler = (depo: TamDepo) => talepler(depo).filter(t => t.durum !== 'kapandi');

export function talepAc(depo: TamDepo, g: { tur: TalepTuru; baslik: string; ayrinti: string; donem?: string; sonTarih?: string }, kim: Kullanici, zaman = new Date()): Talep {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Talebi mali müşavir açar');
  if (!g.baslik.trim()) throw new DefterHatasi('TALEP', 'Başlık boş olamaz');
  const t: Talep = { ...g, no: depo.seriSonraki('talep'), acan: kimYaz(kim), acilis: zaman.toISOString(), durum: 'acik', yanitlar: [] };
  depo.islemde(() => {
    depo.kartYaz(TALEP, anahtar(t.no), t);
    bildir(depo, { anahtar: `talep:${t.no}`, tur: 'musavir-talebi', baslik: `Mali müşavirinizden: ${t.baslik}`, metin: t.ayrinti, onem: t.tur === 'eksik-belge' ? 'uyari' : 'bilgi', tarih: turkiyeGunu(zaman), hizmet: 'musavir.isletme-tarafi', ...(t.sonTarih ? { sonTarih: t.sonTarih } : {}) });
  });
  return t;
}

/** İşletme talebi yanıtlar; belge kuyruğundaki belge kimlikleri eklenebilir. */
export function talepYanitla(depo: TamDepo, no: number, metin: string, belgeler: string[], kim: Kullanici, zaman = new Date()): Talep {
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', 'Talebi işletme yanıtlar');
  const t = depo.kart<Talep>(TALEP, anahtar(no));
  if (!t || t.durum === 'kapandi') throw new DefterHatasi('DURUM', 'Açık talep yok');
  for (const b of belgeler) if (!depo.kart('kuyruk', b)) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${b}`);
  const y: Talep = { ...t, durum: kim.rol === 'mali-musavir' ? t.durum : 'yanitlandi', yanitlar: [...t.yanitlar, { kim: kimYaz(kim), zaman: zaman.toISOString(), metin, belgeler }] };
  depo.kartYaz(TALEP, anahtar(no), y);
  return y;
}

export function talepKapat(depo: TamDepo, no: number, kim: Kullanici) {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Talebi mali müşavir kapatır');
  const t = depo.kart<Talep>(TALEP, anahtar(no));
  if (!t) throw new DefterHatasi('BULUNAMADI', `Talep yok: ${no}`);
  depo.kartYaz(TALEP, anahtar(no), { ...t, durum: 'kapandi' });
}

export function mesajGonder(depo: TamDepo, metin: string, kim: Kullanici, zaman = new Date()): Mesaj {
  if (!metin.trim()) throw new DefterHatasi('MESAJ', 'Mesaj boş');
  if (kim.rol === 'asistan') throw new DefterHatasi('YETKI', 'Asistan müşavire kullanıcı adına mesaj gönderemez');
  const m: Mesaj = { no: depo.seriSonraki('mesaj'), kim: kim.ad, rol: kim.rol, zaman: zaman.toISOString(), metin: metin.trim(), okundu: [kim.id] };
  depo.kartYaz(MESAJ, anahtar(m.no), m);
  return m;
}
export const mesajlar = (depo: TamDepo) => depo.kartlar<Mesaj>(MESAJ);
export function mesajlariOku(depo: TamDepo, kim: Kullanici) {
  for (const m of mesajlar(depo)) if (!m.okundu.includes(kim.id)) depo.kartYaz(MESAJ, anahtar(m.no), { ...m, okundu: [...m.okundu, kim.id] });
}
