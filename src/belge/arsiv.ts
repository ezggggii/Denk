import { createHash } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { SAKLAMA_SURELERI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Diğer belgeler arşivi (hizmet: belge.diger). Kayıt gerektirmeyen ama saklanması zorunlu belgeler: sözleşme, vergi levhası,
 * SGK bildirgesi, beyanname ve tahakkuk, ticaret sicil gazetesi... Dosyanın kendisi yerel klasörde durur, burada özeti
 * (SHA-256), türü, önemli tarihleri ve saklama süresi tutulur. Saklama süresi dolmadan arşivden çıkarılamaz.
 *
 * Saklama süresi (SAKLAMA_SURELERI): VUK 253 belgeleri ilgili olduğu yılı izleyen yıldan başlayarak 5 yıl;
 * TTK 82 ve SGK (5510 md. 86) belgeleri 10 yıl. Sözleşme gibi birden çok kanuna giren belgede en uzunu uygulanır.
 */
export type ArsivTuru = 'sozlesme' | 'vergi-levhasi' | 'sgk-bildirge' | 'beyanname' | 'tahakkuk' | 'ticaret-sicil' | 'banka-dekontu' | 'diger';
export interface ArsivBelgesi {
  no: string; tur: ArsivTuru; ad: string; tarih: string; ozet: string; dosyaAdi: string;
  /** Sözleşme bitişi, yenileme, ihbar süresi gibi önemli tarihler: uyarı üreticisi bunlardan bildirim çıkarır. */
  onemliTarihler: { tarih: string; aciklama: string }[];
  etiketler: string[];
  saklamaBitisi: string;
  ekleyen: string; eklenme: string;
  paylasildi: boolean;
}

const KART = 'arsiv';
const KANUN: Record<ArsivTuru, readonly ('vuk' | 'ttk' | 'sgk')[]> = {
  'sozlesme': ['vuk', 'ttk'], 'vergi-levhasi': ['vuk'], 'sgk-bildirge': ['sgk'], 'beyanname': ['vuk'], 'tahakkuk': ['vuk'],
  'ticaret-sicil': ['ttk'], 'banka-dekontu': ['vuk', 'ttk'], 'diger': ['vuk', 'ttk'],
};

/** Saklama süresinin bittiği gün: belge yılını izleyen yılbaşından itibaren en uzun süre. */
export function saklamaBitisi(tur: ArsivTuru, tarih: string): string {
  const s = SAKLAMA_SURELERI.gecerli(tarih).deger;
  const yil = Math.max(...KANUN[tur].map(k => s[k]));
  return `${Number(tarih.slice(0, 4)) + yil}-12-31`;
}

export const arsivBelgeleri = (depo: TamDepo, tur?: ArsivTuru) => depo.kartlar<ArsivBelgesi>(KART).filter(b => !tur || b.tur === tur);
export const arsivOku = (depo: TamDepo, no: string) => depo.kart<ArsivBelgesi>(KART, no);

export function arsiveEkle(depo: TamDepo, g: { tur: ArsivTuru; ad: string; tarih: string; dosyaAdi: string; icerik: Uint8Array | string; onemliTarihler?: ArsivBelgesi['onemliTarihler']; etiketler?: string[] }, kim: Kullanici, zaman = new Date()): ArsivBelgesi {
  if (kim.rol === 'salt-okunur' || kim.rol === 'asistan') throw new DefterHatasi('YETKI', 'Arşive belge ekleme yetkiniz yok');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih)) throw new DefterHatasi('TARIH', 'Belge tarihi YYYY-AA-GG olmalı');
  if (!g.ad.trim()) throw new DefterHatasi('BELGE', 'Belge adı boş olamaz');
  const ozet = createHash('sha256').update(g.icerik).digest('hex');
  if (arsivBelgeleri(depo).some(b => b.ozet === ozet)) throw new DefterHatasi('MUKERRER', 'Bu dosya arşivde zaten var');
  const no = `ARS${String(depo.seriSonraki('arsiv')).padStart(6, '0')}`;
  const b: ArsivBelgesi = {
    no, tur: g.tur, ad: g.ad.trim(), tarih: g.tarih, ozet, dosyaAdi: g.dosyaAdi, onemliTarihler: g.onemliTarihler ?? [], etiketler: g.etiketler ?? [],
    saklamaBitisi: saklamaBitisi(g.tur, g.tarih), ekleyen: `${kim.ad} (${kim.rol})`, eklenme: zaman.toISOString(), paylasildi: false,
  };
  depo.islemde(() => {
    depo.kartYaz(KART, no, b);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: b.ekleyen, islem: 'arşive belge', ayrinti: `${no} ${b.tur} ${b.ad}` });
  });
  return b;
}

/** Belgeyi mali müşavirle paylaşır (aynı veriyi görür; ayrı kopya yok). */
export function arsivPaylas(depo: TamDepo, no: string, kim: Kullanici) {
  const b = arsivOku(depo, no);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Arşivde yok: ${no}`);
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Belgeyi işletme sahibi paylaşır');
  depo.kartYaz(KART, no, { ...b, paylasildi: true });
}

/** Arşivden çıkarma: yalnız saklama süresi dolmuşsa ve işletme sahibi isterse. */
export function arsivdenCikar(depo: TamDepo, no: string, kim: Kullanici, bugun: string, zaman = new Date()) {
  const b = arsivOku(depo, no);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Arşivde yok: ${no}`);
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Belgeyi arşivden işletme sahibi çıkarır');
  if (bugun <= b.saklamaBitisi) throw new DefterHatasi('SAKLAMA', `${b.ad} ${b.saklamaBitisi} tarihine kadar saklanmak zorunda`);
  depo.islemde(() => {
    depo.kartSil(KART, no);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'arşivden çıkarma', ayrinti: `${no} ${b.ad} (süre ${b.saklamaBitisi})` });
  });
}

/** Belgenin dosyası değişmiş mi? (dosya yerel klasörde; özet karşılaştırılır) */
export const arsivDogrula = (b: ArsivBelgesi, icerik: Uint8Array | string) => createHash('sha256').update(icerik).digest('hex') === b.ozet;
