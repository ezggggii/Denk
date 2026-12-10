import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { stokOku } from './stok.ts';

/**
 * Fiyat listeleri (hizmet: stok.fiyat; rakip karşılığı R11).
 *
 * Bir liste: geçerlilik aralığı, KDV dahil mi, para birimi ve ürün fiyatları (isteğe bağlı miktar basamaklarıyla:
 * 10 adet ve üstü başka fiyat). Liste belirli carilere bağlanabilir (bayi, toptan müşteri); bağlı olmayan "genel" listedir.
 * Fiyat bulma sırası: carinin listesi > genel liste > stok kartındaki satış fiyatı. Aynı seviyede birden çok geçerli liste
 * varsa en geç başlayan kazanır (yeni zam listesi eskisini kendiliğinden geçer). Fiyat yalnız öneridir: faturada değiştirilebilir.
 */
export interface FiyatSatiri { stokKodu: string; fiyat: Kurus; /** Bu miktar ve üstünde (ölçekli, MIKTAR_OLCEGI) */ enAzMiktar?: bigint }
export interface FiyatListesi {
  kod: string; ad: string;
  /** TRY ya da ISO döviz kodu; fiyatlar o paranın kuruşu */
  paraBirimi: string;
  kdvDahil: boolean;
  baslangic: string; bitis?: string;
  cariKodlari?: string[];
  satirlar: FiyatSatiri[];
  pasif: boolean;
}

const KART = 'fiyat-listesi';
const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir']);

export const fiyatListesiOku = (depo: TamDepo, kod: string) => depo.kart<FiyatListesi>(KART, kod);
export const fiyatListeleri = (depo: TamDepo) => depo.kartlar<FiyatListesi>(KART).filter(l => !l.pasif);

export function fiyatListesiKaydet(depo: TamDepo, g: Omit<FiyatListesi, 'pasif'> & { pasif?: boolean }, kim: Kullanici): FiyatListesi {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü fiyat listesi düzenleyemez`);
  if (!/^[A-Z0-9-]{2,12}$/.test(g.kod)) throw new DefterHatasi('FIYAT', 'Liste kodu 2-12 büyük harf, rakam ya da tire olmalı');
  if (!g.ad.trim()) throw new DefterHatasi('FIYAT', 'Liste adı boş olamaz');
  if (!/^[A-Z]{3}$/.test(g.paraBirimi)) throw new DefterHatasi('FIYAT', `Para birimi hatalı: ${g.paraBirimi}`);
  const t = /^\d{4}-\d{2}-\d{2}$/;
  if (!t.test(g.baslangic) || (g.bitis && (!t.test(g.bitis) || g.bitis < g.baslangic))) throw new DefterHatasi('FIYAT', 'Geçerlilik tarihleri hatalı');
  for (const c of g.cariKodlari ?? []) if (!cariOku(depo, c)) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${c}`);
  const gorulen = new Set<string>();
  for (const s of g.satirlar) {
    if (!stokOku(depo, s.stokKodu)) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${s.stokKodu}`);
    if (s.fiyat < 0n) throw new DefterHatasi('FIYAT', `${s.stokKodu}: fiyat eksi olamaz`);
    if (s.enAzMiktar !== undefined && s.enAzMiktar <= 0n) throw new DefterHatasi('FIYAT', `${s.stokKodu}: miktar basamağı pozitif olmalı`);
    const anahtar = `${s.stokKodu}|${s.enAzMiktar ?? 0n}`;
    if (gorulen.has(anahtar)) throw new DefterHatasi('FIYAT', `${s.stokKodu} aynı miktar basamağında iki kez var`);
    gorulen.add(anahtar);
  }
  const l: FiyatListesi = { ...g, ad: g.ad.trim(), satirlar: g.satirlar.map(s => ({ ...s })), pasif: g.pasif ?? false };
  depo.kartYaz(KART, l.kod, l);
  return l;
}

export interface BulunanFiyat {
  /** KDV hariç birim fiyat (liste KDV dahilse KDV ayrılmış olarak) */
  birimFiyat: Kurus;
  paraBirimi: string;
  kaynak: 'cari-listesi' | 'genel-liste' | 'stok-karti';
  listeKodu?: string;
}

/**
 * Ürün için geçerli fiyatı bulur. Miktar verilirse en yüksek uygun basamak seçilir. KDV dahil listede fiyat
 * stok kartının KDV oranıyla ayrıştırılır (faturaya KDV hariç birim fiyat girer). Para birimi istenirse yalnız o
 * paradaki listeler denenir.
 */
export function fiyatBul(depo: TamDepo, stokKodu: string, o: { tarih: string; cariKodu?: string; miktar?: bigint; paraBirimi?: string }): BulunanFiyat | undefined {
  const kart = stokOku(depo, stokKodu);
  if (!kart) throw new DefterHatasi('BULUNAMADI', `Stok yok: ${stokKodu}`);
  const gecerli = fiyatListeleri(depo).filter(l => l.baslangic <= o.tarih && (!l.bitis || o.tarih <= l.bitis) && (!o.paraBirimi || l.paraBirimi === o.paraBirimi));
  const sec = (l: FiyatListesi[]) => {
    for (const x of [...l].sort((a, b) => b.baslangic.localeCompare(a.baslangic) || a.kod.localeCompare(b.kod))) {
      const s = x.satirlar.filter(y => y.stokKodu === stokKodu && (y.enAzMiktar ?? 0n) <= (o.miktar ?? 0n))
        .sort((a, b) => Number((b.enAzMiktar ?? 0n) - (a.enAzMiktar ?? 0n)))[0];
      if (s) return { l: x, s };
    }
    return undefined;
  };
  const cariye = o.cariKodu ? sec(gecerli.filter(l => l.cariKodlari?.includes(o.cariKodu!))) : undefined;
  const bulunan = cariye ?? sec(gecerli.filter(l => !l.cariKodlari?.length));
  if (bulunan) {
    const f = bulunan.l.kdvDahil ? oranla(bulunan.s.fiyat, 100n, 100n + kart.kdvOrani) : bulunan.s.fiyat;
    return { birimFiyat: f, paraBirimi: bulunan.l.paraBirimi, kaynak: cariye ? 'cari-listesi' : 'genel-liste', listeKodu: bulunan.l.kod };
  }
  if (kart.satisFiyati !== undefined && (!o.paraBirimi || o.paraBirimi === 'TRY')) return { birimFiyat: kart.satisFiyati, paraBirimi: 'TRY', kaynak: 'stok-karti' };
  return undefined;
}
