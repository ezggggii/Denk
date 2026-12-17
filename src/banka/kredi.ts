import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Banka kredisi takibi (hizmet: banka.kredi; MSUGT 300, 303, 400, 780; Logo/Mikro "banka kredileri" modülünün karşılığı).
 * - Ödeme planı: eşit taksitli (anüite) ya da eşit anaparalı; aylık faiz = yıllık oran / 12, kalan anapara üzerinden.
 *   Banka kendi planını verdiyse taksitler elle de girilebilir (planVer). Son taksit kuruş farkını kapatır.
 * - Faiz üzerinden BSMV ve KKDF oranlarını banka belirler (ticari TL kredide KKDF genelde 0); program oran uydurmaz.
 * - Kullanım: 102 / 300 (vadesi 12 aydan kısa) ya da 303 (12 ay içinde ödenecek anapara) + 400 (sonrası).
 * - Taksit ödemesi: 300/303 anapara + 780 faiz, BSMV, KKDF / 102. Uzun vadede her ödemede 13. taksitin anaparası 400'den
 *   303'e aktarılır; böylece 303 her an önümüzdeki 12 ayı gösterir.
 * - Dönem sonu faiz tahakkuku: son taksitten değerleme gününe işleyen faiz 780 / 381; izleyen gün ters kayıtla açılır.
 */
export type KrediTuru = 'esit-taksit' | 'esit-anapara';
export interface KrediTaksiti { no: number; tarih: string; anapara: Kurus; faiz: Kurus; bsmv: Kurus; kkdf: Kurus; taksit: Kurus; kalan: Kurus; odendi?: { tarih: string; yevmiyeNo: number } }
export interface Kredi {
  kod: string; banka: string; anapara: Kurus; yillikOran: string; bsmvOrani: string; kkdfOrani: string; tur: KrediTuru;
  kullanimTarihi: string; bankaHesabi: string; uzunVadeli: boolean; taksitler: KrediTaksiti[]; acilisNo: number;
}
const KART = 'kredi';
export const krediler = (depo: TamDepo) => depo.kartlar<Kredi>(KART);
export const krediOku = (depo: TamDepo, kod: string) => depo.kart<Kredi>(KART, kod);

const oranOku = (o: string, ad: string) => {
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(o)) throw new DefterHatasi('ORAN', `${ad} yüzde olarak girilmeli ("36" ya da "4.5")`);
  const [t, k = ''] = o.split('.');
  return { pay: BigInt(t! + k), olcek: 10n ** BigInt(k.length) };
};
const ayEkle = (tarih: string, n: number) => {
  const [y, a, g] = tarih.split('-').map(Number);
  const son = new Date(Date.UTC(y!, a! - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y!, a! - 1 + n, Math.min(g!, son))).toISOString().slice(0, 10);
};

export interface PlanGirdisi { anapara: Kurus; yillikOran: string; vadeAy: number; ilkTaksit: string; tur?: KrediTuru; bsmvOrani?: string; kkdfOrani?: string }

/** Ödeme planını hesaplar. */
export function krediPlani(g: PlanGirdisi): KrediTaksiti[] {
  if (g.anapara <= 0n) throw new DefterHatasi('TUTAR', 'Anapara pozitif olmalı');
  if (!Number.isInteger(g.vadeAy) || g.vadeAy < 1 || g.vadeAy > 360) throw new DefterHatasi('VADE', 'Vade 1-360 ay olmalı');
  const { pay: o, olcek } = oranOku(g.yillikOran, 'Faiz oranı');
  const bsmv = oranOku(g.bsmvOrani ?? '0', 'BSMV oranı'), kkdf = oranOku(g.kkdfOrani ?? '0', 'KKDF oranı');
  const D = 1200n * olcek; // aylık oran = o / D
  const n = g.vadeAy;
  let taksit = 0n;
  if ((g.tur ?? 'esit-taksit') === 'esit-taksit') {
    if (o === 0n) taksit = oranla(g.anapara, 1n, BigInt(n));
    else {
      const ust = (D + o) ** BigInt(n), alt = D ** BigInt(n);
      const pay = g.anapara * o * ust, payda = D * (ust - alt);
      taksit = (pay * 2n + payda) / (payda * 2n);
    }
  }
  const esitAnapara = oranla(g.anapara, 1n, BigInt(n));
  const sonuc: KrediTaksiti[] = [];
  let kalan = g.anapara;
  for (let i = 1; i <= n; i++) {
    const faiz = oranla(kalan, o, D);
    let anapara = taksit ? taksit - faiz : esitAnapara;
    if (i === n || anapara > kalan) anapara = kalan;
    kalan -= anapara;
    const b = oranla(faiz, bsmv.pay, 100n * bsmv.olcek), k = oranla(faiz, kkdf.pay, 100n * kkdf.olcek);
    sonuc.push({ no: i, tarih: ayEkle(g.ilkTaksit, i - 1), anapara, faiz, bsmv: b, kkdf: k, taksit: anapara + faiz + b + k, kalan });
  }
  return sonuc;
}

const ilk12 = (k: Pick<Kredi, 'taksitler'>, bas: number) => k.taksitler.slice(bas, bas + 12).reduce((a, t) => a + t.anapara, 0n);

/** Krediyi kullanır: banka hesabına giriş, anaparanın kısa ve uzun vadeli bölümü. `plan` verilirse bankanın planı esas alınır. */
export function krediKullan(depo: TamDepo, defter: Defter, g: PlanGirdisi & { banka: string; kullanimTarihi: string; bankaHesabi?: string; plan?: KrediTaksiti[] }, kim: Kullanici): { kredi: Kredi; fis: Fis } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Krediyi işletme sahibi ya da mali müşavir kaydeder');
  const taksitler = g.plan ?? krediPlani(g);
  if (taksitler.reduce((a, t) => a + t.anapara, 0n) !== g.anapara) throw new DefterHatasi('PLAN', 'Planın anapara toplamı kredi tutarına eşit değil');
  if (taksitler[0]!.tarih <= g.kullanimTarihi) throw new DefterHatasi('TARIH', 'İlk taksit kullanımdan sonra olmalı');
  const uzunVadeli = taksitler.at(-1)!.tarih > ayEkle(g.kullanimTarihi, 12);
  const bankaHesabi = g.bankaHesabi ?? '102';
  const kisa = uzunVadeli ? ilk12({ taksitler }, 0) : g.anapara, uzun = g.anapara - kisa;
  const satirlar: FisSatiri[] = [
    { hesap: bankaHesabi, borc: g.anapara, alacak: 0n, aciklama: `${g.banka} kredi kullanımı` },
    { hesap: uzunVadeli ? '303' : '300', borc: 0n, alacak: kisa, aciklama: `${g.banka} kredisi (12 ay içinde)` },
    ...(uzun ? [{ hesap: '400', borc: 0n, alacak: uzun, aciklama: `${g.banka} kredisi (12 aydan sonra)` }] : []),
  ];
  return depo.islemde(() => {
    const kod = `KR${String(depo.seriSonraki('kredi')).padStart(4, '0')}`;
    const fis = defter.kaydet({ tarih: g.kullanimTarihi, aciklama: `${g.banka} kredisi ${tlYaz(g.anapara)} TL, %${g.yillikOran}, ${taksitler.length} taksit`, kaynakBelge: kod, satirlar }, kim);
    const kredi: Kredi = { kod, banka: g.banka, anapara: g.anapara, yillikOran: g.yillikOran, bsmvOrani: g.bsmvOrani ?? '0', kkdfOrani: g.kkdfOrani ?? '0', tur: g.tur ?? 'esit-taksit',
      kullanimTarihi: g.kullanimTarihi, bankaHesabi, uzunVadeli, taksitler, acilisNo: fis.yevmiyeNo };
    depo.kartYaz(KART, kod, kredi);
    return { kredi, fis };
  });
}

/** Taksit ödemesi. Sıradaki ödenmemiş taksit ödenir. */
export function taksitOde(depo: TamDepo, defter: Defter, kod: string, tarih: string, kim: Kullanici): { taksit: KrediTaksiti; fis: Fis } {
  const k = krediOku(depo, kod);
  if (!k) throw new DefterHatasi('BULUNAMADI', `Kredi yok: ${kod}`);
  const i = k.taksitler.findIndex(t => !t.odendi);
  if (i < 0) throw new DefterHatasi('KAPANDI', 'Kredinin bütün taksitleri ödendi');
  const t = k.taksitler[i]!;
  const anaHesap = k.uzunVadeli ? '303' : '300';
  const satirlar: FisSatiri[] = [
    { hesap: anaHesap, borc: t.anapara, alacak: 0n, aciklama: `${t.no}. taksit anapara` },
    ...(t.faiz ? [{ hesap: '780', borc: t.faiz, alacak: 0n, aciklama: `${t.no}. taksit faiz` }] : []),
    ...(t.bsmv ? [{ hesap: '780', borc: t.bsmv, alacak: 0n, aciklama: `${t.no}. taksit BSMV` }] : []),
    ...(t.kkdf ? [{ hesap: '780', borc: t.kkdf, alacak: 0n, aciklama: `${t.no}. taksit KKDF` }] : []),
    { hesap: k.bankaHesabi, borc: 0n, alacak: t.taksit, aciklama: `${k.banka} ${t.no}. taksit` },
  ];
  const aktar = k.uzunVadeli ? k.taksitler[i + 12]?.anapara : undefined;
  if (aktar) satirlar.push({ hesap: '400', borc: aktar, alacak: 0n, aciklama: `${i + 13}. taksit anaparası kısa vadeye` }, { hesap: '303', borc: 0n, alacak: aktar, aciklama: `${i + 13}. taksit anaparası kısa vadeye` });
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih, aciklama: `${k.banka} kredisi ${t.no}/${k.taksitler.length}. taksit`, kaynakBelge: `${k.kod}-T${t.no}`, satirlar }, kim);
    const taksit = { ...t, odendi: { tarih, yevmiyeNo: fis.yevmiyeNo } };
    depo.kartYaz(KART, k.kod, { ...k, taksitler: k.taksitler.map((x, j) => (j === i ? taksit : x)) });
    return { taksit, fis };
  });
}

/**
 * Dönem sonu faiz tahakkuku: her açık kredide son ödenen taksitten (yoksa kullanımdan) değerleme gününe kadar işleyen faiz,
 * kalan anapara × yıllık oran × gün / 36.500. 780 / 381; izleyen gün ters kayıtla açılır.
 */
export function faizTahakkuku(depo: TamDepo, tarih: string): { satirlar: { kod: string; banka: string; gun: number; anapara: Kurus; faiz: Kurus }[]; toplam: Kurus } {
  const satirlar = krediler(depo).flatMap(k => {
    const odenen = k.taksitler.filter(t => t.odendi && t.tarih <= tarih);
    const kalan = odenen.at(-1)?.kalan ?? k.anapara;
    const sonraki = k.taksitler.find(t => t.tarih > tarih);
    if (!kalan || !sonraki) return [];
    const bas = odenen.at(-1)?.tarih ?? k.kullanimTarihi;
    const gun = Math.round((Date.parse(tarih) - Date.parse(bas)) / 86_400_000);
    if (gun <= 0) return [];
    const { pay, olcek } = oranOku(k.yillikOran, 'Faiz oranı');
    return [{ kod: k.kod, banka: k.banka, gun, anapara: kalan, faiz: oranla(kalan, pay * BigInt(gun), 36_500n * olcek) }];
  });
  return { satirlar, toplam: satirlar.reduce((a, s) => a + s.faiz, 0n) };
}

export function faizTahakkukuKaydet(depo: TamDepo, defter: Defter, tarih: string, kim: Kullanici): { fis: Fis; iptal: Fis } {
  const t = faizTahakkuku(depo, tarih);
  if (!t.toplam) throw new DefterHatasi('BOS', 'Tahakkuk edecek kredi faizi yok');
  const satirlar: FisSatiri[] = [{ hesap: '780', borc: t.toplam, alacak: 0n, aciklama: 'Kredi faiz tahakkuku' }, { hesap: '381', borc: 0n, alacak: t.toplam, aciklama: t.satirlar.map(s => `${s.banka} ${s.gun} gün`).join(', ') }];
  const ertesi = new Date(Date.parse(tarih) + 86_400_000).toISOString().slice(0, 10);
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih, aciklama: `Kredi faiz tahakkuku ${tarih}`, kaynakBelge: `FAIZ-TAHAKKUK-${tarih}`, satirlar }, kim);
    const iptal = defter.kaydet({ tarih: ertesi, aciklama: `Faiz tahakkukunun iptali #${fis.yevmiyeNo}`, kaynakBelge: `FAIZ-TAHAKKUK-IPTAL-${tarih}`, satirlar: satirlar.map(s => ({ ...s, borc: s.alacak, alacak: s.borc })) }, kim);
    return { fis, iptal };
  });
}
