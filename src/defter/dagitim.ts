import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Peşin ödenen gider ve peşin tahsil edilen gelirin aylara dağıtımı (hizmet: defter.donem-sonu; dönemsellik ilkesi, MSUGT).
 * Örnek: 24 aylık kira, sigorta poliçesi, yıllık yazılım lisansı; peşin alınan kira geliri.
 * Açılışta önümüzdeki 12 ayın payı 180 (gelirde 380), kalanı 280 (480). Her ay: o ayın payı gidere (gelire) yazılır ve 13. ayın
 * payı 280'den 180'e (480'den 380'e) aktarılır; böylece 180/380 her ay sonunda tam olarak gelecek 12 ayı gösterir.
 * Tutar aylara eşit bölünür, kuruş farkı son aya. Bir ay iki kez işlenmez (kart üstünde işlenen aylar).
 */
export type DagitimTuru = 'gider' | 'gelir';
export interface Dagitim {
  no: string; tur: DagitimTuru; aciklama: string; tutar: Kurus; ilkAy: string; aySayisi: number;
  /** Gider ya da gelir hesabı (770, 760, 600, 649...). */
  hesap: string;
  paylar: Kurus[];
  islenen: { ay: string; yevmiyeNo: number }[];
  acilisNo: number;
}
const KART = 'dagitim';
export const dagitimlar = (depo: TamDepo) => depo.kartlar<Dagitim>(KART);
export const dagitimOku = (depo: TamDepo, no: string) => depo.kart<Dagitim>(KART, no);

const ayEkle = (ay: string, n: number) => { const [y, a] = ay.split('-').map(Number); const t = y! * 12 + a! - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const aySonu = (ay: string) => { const [y, a] = ay.split('-').map(Number); return `${ay}-${String(new Date(Date.UTC(y!, a!, 0)).getUTCDate()).padStart(2, '0')}`; };

/** Eşit paylar; kalan kuruşlar son aya. */
export function dagitimPaylari(tutar: Kurus, aySayisi: number): Kurus[] {
  const pay = tutar / BigInt(aySayisi);
  return Array.from({ length: aySayisi }, (_, i) => (i === aySayisi - 1 ? tutar - pay * BigInt(aySayisi - 1) : pay));
}

/**
 * Dağıtımı açar ve açılış fişini yazar. `karsiHesap`: ödeme/tahsil hesabı (100, 102, 320, 120...).
 * Gider: 180 (+280) / karsiHesap. Gelir: karsiHesap / 380 (+480).
 */
export function dagitimAc(depo: TamDepo, defter: Defter, g: { tur: DagitimTuru; tarih: string; aciklama: string; tutar: Kurus; ilkAy: string; aySayisi: number; hesap: string; karsiHesap: string }, kim: Kullanici): { dagitim: Dagitim; fis: Fis } {
  if (g.tutar <= 0n) throw new DefterHatasi('TUTAR', 'Tutar pozitif olmalı');
  if (!Number.isInteger(g.aySayisi) || g.aySayisi < 2 || g.aySayisi > 120) throw new DefterHatasi('AY', 'Ay sayısı 2-120 arası olmalı');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(g.ilkAy)) throw new DefterHatasi('AY', 'İlk ay YYYY-AA olmalı');
  const h = anaHesap(g.hesap);
  if (!h) throw new DefterHatasi('HESAP', `Hesap planında yok: ${g.hesap}`);
  if (g.tur === 'gider' && !/^(6[2-9]|7)/.test(g.hesap)) throw new DefterHatasi('HESAP', 'Gider dağıtımında hesap 62-69 ya da 7xx olmalı');
  if (g.tur === 'gelir' && !/^6[04]/.test(g.hesap)) throw new DefterHatasi('HESAP', 'Gelir dağıtımında hesap 60x ya da 64x olmalı');
  const paylar = dagitimPaylari(g.tutar, g.aySayisi);
  const kisa = paylar.slice(0, 12).reduce((a, x) => a + x, 0n), uzun = g.tutar - kisa;
  const [k, u] = g.tur === 'gider' ? ['180', '280'] : ['380', '480'];
  const satirlar: FisSatiri[] = g.tur === 'gider'
    ? [{ hesap: k, borc: kisa, alacak: 0n }, ...(uzun ? [{ hesap: u, borc: uzun, alacak: 0n }] : []), { hesap: g.karsiHesap, borc: 0n, alacak: g.tutar }]
    : [{ hesap: g.karsiHesap, borc: g.tutar, alacak: 0n }, { hesap: k, borc: 0n, alacak: kisa }, ...(uzun ? [{ hesap: u, borc: 0n, alacak: uzun }] : [])];
  return depo.islemde(() => {
    const no = `DG${String(depo.seriSonraki('dagitim')).padStart(5, '0')}`;
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `${g.aciklama} (${g.aySayisi} ay, ${g.ilkAy}'dan)`, kaynakBelge: no, satirlar }, kim);
    const dagitim: Dagitim = { no, tur: g.tur, aciklama: g.aciklama, tutar: g.tutar, ilkAy: g.ilkAy, aySayisi: g.aySayisi, hesap: g.hesap, paylar, islenen: [], acilisNo: fis.yevmiyeNo };
    depo.kartYaz(KART, no, dagitim);
    return { dagitim, fis };
  });
}

/** Verilen aya kadar işlenmemiş bütün ayları ay sonu tarihiyle işler (her dağıtım için ay başına bir fiş). */
export function dagitimlariIsle(depo: TamDepo, defter: Defter, ay: string, kim: Kullanici): Fis[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ay)) throw new DefterHatasi('AY', 'Ay YYYY-AA olmalı');
  const yazilan: Fis[] = [];
  for (const d0 of dagitimlar(depo)) {
    let d = d0;
    for (let i = 0; i < d.aySayisi; i++) {
      const buAy = ayEkle(d.ilkAy, i);
      if (buAy > ay) break;
      if (d.islenen.some(x => x.ay === buAy)) continue;
      const [k, u] = d.tur === 'gider' ? ['180', '280'] : ['380', '480'];
      const pay = d.paylar[i]!, aktar = d.paylar[i + 12];
      const satirlar: FisSatiri[] = d.tur === 'gider'
        ? [{ hesap: d.hesap, borc: pay, alacak: 0n }, { hesap: k, borc: 0n, alacak: pay }, ...(aktar ? [{ hesap: k, borc: aktar, alacak: 0n }, { hesap: u, borc: 0n, alacak: aktar }] : [])]
        : [{ hesap: k, borc: pay, alacak: 0n }, { hesap: d.hesap, borc: 0n, alacak: pay }, ...(aktar ? [{ hesap: u, borc: aktar, alacak: 0n }, { hesap: k, borc: 0n, alacak: aktar }] : [])];
      const fis = depo.islemde(() => {
        const f = defter.kaydet({ tarih: aySonu(buAy), aciklama: `${d.aciklama}: ${buAy} payı (${i + 1}/${d.aySayisi})`, kaynakBelge: `${d.no}-${buAy}`, satirlar }, kim);
        d = { ...d, islenen: [...d.islenen, { ay: buAy, yevmiyeNo: f.yevmiyeNo }] };
        depo.kartYaz(KART, d.no, d);
        return f;
      });
      yazilan.push(fis);
    }
  }
  return yazilan;
}

/** Ayın payını hesaplamadan önce bilgi: kalan tutar ve 180/280 bölünmesi. */
export function dagitimDurumu(d: Dagitim): { islenenTutar: Kurus; kalan: Kurus; kalanAy: number } {
  const islenenTutar = d.islenen.reduce((a, x) => a + d.paylar[(Number(x.ay.slice(0, 4)) * 12 + Number(x.ay.slice(5))) - (Number(d.ilkAy.slice(0, 4)) * 12 + Number(d.ilkAy.slice(5)))]!, 0n);
  return { islenenTutar, kalan: d.tutar - islenenTutar, kalanAy: d.aySayisi - d.islenen.length };
}
