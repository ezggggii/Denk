import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { nakitHesapOku, tlNakitDenetle } from '../kartlar/nakit.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';

/**
 * Kredi kartı ve POS (hizmet: banka.kredi-karti).
 * POS: müşteriden kartla tahsilat 108 POS alacaklarına (bankaya göre alt hesap) yazılır; bloke çözülünce banka hesabına geçer,
 * komisyon 653'e ayrı satır. Taksitli satışta her taksit kendi valörüyle geçer.
 * Firma kredi kartı: kartla yapılan harcama 309 Diğer Mali Borçlar altında karta özel hesaba yazılır; ekstre ödemesi bankadan kapatılır.
 */
export interface Pos { kod: string; ad: string; bankaHesabi: string; hesap: string; komisyonYuzde: string; blokeGun: number }
export interface FirmaKarti { kod: string; ad: string; son4: string; hesap: string; kesimGunu: number; sonOdemeGunu: number }

const POS = 'pos', KARTI = 'firma-karti';
export const poslar = (depo: TamDepo) => depo.kartlar<Pos>(POS);
export const firmaKartlari = (depo: TamDepo) => depo.kartlar<FirmaKarti>(KARTI);

export function posTanimla(depo: TamDepo, g: Omit<Pos, 'kod' | 'hesap'>, kim: Kullanici): Pos {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'POS tanımını işletme sahibi veya mali müşavir yapar');
  const b = nakitHesapOku(depo, g.bankaHesabi);
  if (!b || b.tur !== 'banka') throw new DefterHatasi('BULUNAMADI', 'POS bir banka hesabına bağlı olmalı');
  // POS geçişi TL satır yazar; dövizli ya da pasif banka hesabına bağlanamaz.
  tlNakitDenetle(depo, b);
  if (!/^\d{1,2}(\.\d{1,4})?$/.test(g.komisyonYuzde)) throw new DefterHatasi('POS', 'Komisyon yüzdesi hatalı');
  const n = depo.seriSonraki('alt-hesap-108');
  const p: Pos = { ...g, kod: `P${String(n).padStart(2, '0')}`, hesap: `108.${String(n).padStart(2, '0')}` };
  depo.kartYaz(POS, p.kod, p);
  return p;
}

export function firmaKartiTanimla(depo: TamDepo, g: Omit<FirmaKarti, 'kod' | 'hesap'>, kim: Kullanici): FirmaKarti {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Firma kartını işletme sahibi veya mali müşavir tanımlar');
  if (!/^\d{4}$/.test(g.son4)) throw new DefterHatasi('KART', 'Kartın yalnız son 4 hanesi saklanır');
  const n = depo.seriSonraki('alt-hesap-309');
  const k: FirmaKarti = { ...g, kod: `KK${String(n).padStart(2, '0')}`, hesap: `309.${String(n).padStart(2, '0')}` };
  depo.kartYaz(KARTI, k.kod, k);
  return k;
}

/** POS'tan tahsilat: 108.xx (B) / müşteri carisi (A). Taksit sayısı kadar valör kaydı tutulur. */
export function posTahsilat(depo: TamDepo, defter: Defter, g: { posKodu: string; cariKodu: string; tarih: string; tutar: Kurus; taksit?: number; slipNo: string }, kim: Kullanici): Fis {
  const p = poslar(depo).find(x => x.kod === g.posKodu);
  const c = cariOku(depo, g.cariKodu);
  if (!p || !c?.alacakHesabi) throw new DefterHatasi('BULUNAMADI', 'POS veya müşteri carisi yok');
  if (g.tutar <= 0n) throw new DefterHatasi('TUTAR', 'Tutar pozitif olmalı');
  return defter.kaydet({ tarih: g.tarih, aciklama: `POS tahsilatı ${p.ad} · ${c.unvan}${g.taksit && g.taksit > 1 ? ` · ${g.taksit} taksit` : ''}`, kaynakBelge: g.slipNo, satirlar: [
    { hesap: p.hesap, borc: g.tutar, alacak: 0n }, { hesap: c.alacakHesabi, borc: 0n, alacak: g.tutar }] }, kim);
}

/** Bloke çözülünce banka hesabına geçiş; komisyon tanımdaki orandan, banka ekstresindeki tutar verilirse o kullanılır. */
export function posHesabaGecis(depo: TamDepo, defter: Defter, g: { posKodu: string; tarih: string; brut: Kurus; komisyon?: Kurus }, kim: Kullanici): Fis {
  const p = poslar(depo).find(x => x.kod === g.posKodu);
  if (!p) throw new DefterHatasi('BULUNAMADI', 'POS yok');
  const bekleyen = hesapBakiyesi(depo.fisler(), p.hesap, g.tarih);
  if (g.brut > bekleyen) throw new DefterHatasi('TUTAR', 'Geçen tutar POS alacağından büyük olamaz');
  const [t, k = ''] = p.komisyonYuzde.split('.');
  const komisyon = g.komisyon ?? oranla(g.brut, BigInt(t! + k), 100n * 10n ** BigInt(k.length));
  const banka = nakitHesapOku(depo, p.bankaHesabi)!;
  // Eski tanımlarda dövizli/pasif banka kalmış olabilir; TL satır yalnız TL hesaba yazılır.
  tlNakitDenetle(depo, banka);
  const satirlar: FisSatiri[] = [{ hesap: banka.hesap, borc: g.brut - komisyon, alacak: 0n }];
  if (komisyon) satirlar.push({ hesap: '653', borc: komisyon, alacak: 0n, aciklama: 'POS komisyonu' });
  satirlar.push({ hesap: p.hesap, borc: 0n, alacak: g.brut });
  return defter.kaydet({ tarih: g.tarih, aciklama: `POS hesaba geçiş ${p.ad}`, kaynakBelge: `${p.kod}-${g.tarih}`, satirlar }, kim);
}

/** Firma kartıyla harcama: gider + KDV (B) / 309.xx (A). */
export function kartHarcamasi(depo: TamDepo, defter: Defter, g: { kartKodu: string; tarih: string; giderHesabi: string; matrah: Kurus; kdvOrani: bigint; belgeNo: string; aciklama: string }, kim: Kullanici): Fis {
  const k = firmaKartlari(depo).find(x => x.kod === g.kartKodu);
  if (!k) throw new DefterHatasi('BULUNAMADI', 'Firma kartı yok');
  const kdv = oranla(g.matrah, g.kdvOrani, 100n);
  return defter.kaydet({ tarih: g.tarih, aciklama: `${k.ad} · ${g.aciklama}`, kaynakBelge: g.belgeNo, satirlar: [
    { hesap: g.giderHesabi, borc: g.matrah, alacak: 0n },
    ...(kdv ? [{ hesap: `191.${g.kdvOrani.toString().padStart(2, '0')}`, borc: kdv, alacak: 0n, kdvMatrahi: g.matrah }] : []),
    { hesap: k.hesap, borc: 0n, alacak: g.matrah + kdv }] }, kim);
}

/** Kart ekstresi ödemesi: 309.xx (B) / banka (A). */
export function kartEkstreOdemesi(depo: TamDepo, defter: Defter, g: { kartKodu: string; bankaHesabi: string; tarih: string; tutar: Kurus }, kim: Kullanici): Fis {
  const k = firmaKartlari(depo).find(x => x.kod === g.kartKodu);
  const b = nakitHesapOku(depo, g.bankaHesabi);
  if (!k || !b) throw new DefterHatasi('BULUNAMADI', 'Kart veya banka hesabı yok');
  // Ödeme kasadan yapılıyorsa kasa eksiye düşmemeli; dövizli/pasif hesap kabul edilmez.
  tlNakitDenetle(depo, b, { tarih: g.tarih, tutar: g.tutar });
  return defter.kaydet({ tarih: g.tarih, aciklama: `${k.ad} ekstre ödemesi`, kaynakBelge: `${k.kod}-${g.tarih}`, satirlar: [
    { hesap: k.hesap, borc: g.tutar, alacak: 0n }, { hesap: b.hesap, borc: 0n, alacak: g.tutar }] }, kim);
}
