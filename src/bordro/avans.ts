import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import type { Personel } from './bordro.ts';

/**
 * Personel avansı (hizmet: bordro.izin-avans; 4857 s.K. md. 32; Tekdüzen hesap planı 196 Personel Avansları).
 * Avans verilince 196 borç / kasa ya da banka alacak. Aylık bordro kesinleşirken o güne kadar verilmiş ve kapanmamış avans, kişinin
 * net ücretinden düşülür: 335 borç değil, 335'e net eksik avans yazılır ve 196 alacaklanır (tek fiş). Avans net ücreti aşarsa kalanı
 * sonraki aya devreder. Avans ücretin kendisidir, vergi ve SGK matrahını değiştirmez.
 */
export interface Avans {
  no: number; personel: string; tarih: string; tutar: Kurus; odemeHesabi: string; yevmiyeNo: number;
  /** Bordrolarda mahsup edilen kısımlar. */
  mahsuplar: { donem: string; tutar: Kurus; yevmiyeNo: number }[];
  aciklama?: string;
}

const KART = 'personel-avans';
const anahtar = (no: number) => String(no).padStart(9, '0');
export const avanslar = (depo: TamDepo, personel?: string) =>
  depo.kartlar<Avans>(KART).filter(a => !personel || a.personel === personel).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.no - b.no);
export const avansKalani = (a: Avans): Kurus => a.tutar - a.mahsuplar.reduce((t, m) => t + m.tutar, 0n);

/** Avans verir: 196 borç, kasa (100) ya da banka (102) alacak. */
export function avansVer(depo: TamDepo, defter: Defter, g: { personel: string; tarih: string; tutar: Kurus; odemeHesabi: string; aciklama?: string }, kim: Kullanici): { avans: Avans; fis: Fis } {
  if (g.tutar <= 0n) throw new DefterHatasi('TUTAR', 'Avans tutarı pozitif olmalı');
  if (!/^10[02](\.|$)/.test(g.odemeHesabi)) throw new DefterHatasi('HESAP', 'Avans kasadan (100) ya da bankadan (102) ödenir');
  const p = depo.kart<Personel>('personel', g.personel);
  if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${g.personel}`);
  if (g.tarih < p.giris || (p.cikis && g.tarih > p.cikis)) throw new DefterHatasi('TARIH', `${p.ad}: avans çalıştığı dönemin dışında`);
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `${p.ad} ücret avansı`, kaynakBelge: `AVANS-${p.kod}-${g.tarih}`, satirlar: [
      { hesap: '196', borc: g.tutar, alacak: 0n, aciklama: `${p.ad} avans` },
      { hesap: g.odemeHesabi, borc: 0n, alacak: g.tutar, aciklama: 'Avans ödemesi' },
    ] }, kim);
    const avans: Avans = { no: depo.seriSonraki('personel-avans'), personel: p.kod, tarih: g.tarih, tutar: g.tutar, odemeHesabi: g.odemeHesabi, yevmiyeNo: fis.yevmiyeNo, mahsuplar: [], ...(g.aciklama ? { aciklama: g.aciklama } : {}) };
    depo.kartYaz(KART, anahtar(avans.no), avans);
    return { avans, fis };
  });
}

/**
 * Bordroda düşülecek avans planı: `sonGun`e kadar verilmiş açık avanslar eskiden yeniye, kişinin net ücreti kadar.
 * `sinir` verilirse en çok o kadar düşülür (kullanıcı "bu ay şu kadarını kes" dediğinde).
 */
export function avansMahsupPlani(depo: TamDepo, personel: string, sonGun: string, net: Kurus, sinir?: Kurus): { toplam: Kurus; kalemler: { no: number; tutar: Kurus }[]; devreden: Kurus } {
  let kalan = sinir !== undefined && sinir < net ? sinir : net;
  if (kalan < 0n) kalan = 0n;
  const kalemler: { no: number; tutar: Kurus }[] = [];
  let acik = 0n;
  for (const a of avanslar(depo, personel).filter(x => x.tarih <= sonGun)) {
    const k = avansKalani(a);
    if (k <= 0n) continue;
    acik += k;
    const t = k < kalan ? k : kalan;
    if (t > 0n) { kalemler.push({ no: a.no, tutar: t }); kalan -= t; }
  }
  const toplam = kalemler.reduce((t, x) => t + x.tutar, 0n);
  return { toplam, kalemler, devreden: acik - toplam };
}

/** Planı avans kartlarına işler (bordroKaydet çağırır, aynı işlem içinde). */
export function avansMahsupYaz(depo: TamDepo, kalemler: { no: number; tutar: Kurus }[], donem: string, yevmiyeNo: number): void {
  for (const k of kalemler) {
    const a = depo.kart<Avans>(KART, anahtar(k.no))!;
    depo.kartYaz(KART, anahtar(k.no), { ...a, mahsuplar: [...a.mahsuplar, { donem, tutar: k.tutar, yevmiyeNo }] });
  }
}
