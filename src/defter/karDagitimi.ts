import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import { STOPAJ_ORANLARI } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { oranlaDagit } from '../stok/ithalat.ts';

/**
 * Kâr dağıtımı (hizmet: defter.kar-dagitimi; TTK 519 yedek akçeler, TTK 608-610 limited şirket, GVK 94/6-b kâr payı stopajı).
 * Genel kurul kararıyla önceki yıl net kârı (590) dağıtılır:
 *  - 1. tertip yasal yedek: yıllık kârın %5'i, ayrılmış yedekler ödenmiş sermayenin %20'sine ulaşana kadar (TTK 519/1).
 *  - 2. tertip yasal yedek: ortaklara dağıtılacak toplamdan sermayenin %5'i düşüldükten sonra kalanın %10'u (TTK 519/2-c).
 *  - Kâr payı stopajı: tam mükellef gerçek kişi ortağa dağıtılan kâr payında %15 (2009/14592 BKK 1/6, CBK 9286; STOPAJ_ORANLARI
 *    'kar-payi', muhtasar kodu 061); tam mükellef kurum ortağa kesilmez. Stopaj dağıtım kararı (tahakkuk) anında doğar.
 *  - Dağıtılmayan kâr 570 Geçmiş Yıllar Kârları'na.
 * Kayıt: 590 (B) / 540 yedek, 331 ortaklara net borç, 360 stopaj, 570 kalan (A). Dağıtım oranı ortakların payına göre.
 */
export interface Ortak { ad: string; /** Pay oranı yüzde metin ("60" ya da "33.33"); toplam 100 olmalı */ pay: string; tur: 'gercek-kisi' | 'kurum'; /** Varsayılan 331 */ hesap?: string }
export interface KarDagitimGirdisi { yil: number; tarih: string; dagitilacak: Kurus; ortaklar: Ortak[]; /** Ödenmiş sermaye; verilmezse 500 bakiyesi */ sermaye?: Kurus }
export interface KarDagitimSonucu {
  donemKari: Kurus; sermaye: Kurus; mevcutYedek: Kurus; birinciTertip: Kurus; ikinciTertip: Kurus;
  ortaklar: { ad: string; brut: Kurus; stopaj: Kurus; net: Kurus; hesap: string }[]; stopajToplam: Kurus; gecmisYillara: Kurus; satirlar: FisSatiri[];
}

const bakiye = (depo: TamDepo, hesap: string, tarih: string) => depo.fisler().filter(f => f.tarih <= tarih).flatMap(f => f.satirlar).filter(s => hesabaDahil(s.hesap, hesap)).reduce((a, s) => a + s.alacak - s.borc, 0n);
const payOku = (p: string) => { if (!/^\d{1,3}(\.\d{1,2})?$/.test(p)) throw new DefterHatasi('PAY', `Pay oranı yüzde olmalı: ${p}`); const [t, k = ''] = p.split('.'); return BigInt(t!) * 100n + BigInt(k.padEnd(2, '0')); };

export function karDagitimHesapla(depo: TamDepo, g: KarDagitimGirdisi): KarDagitimSonucu {
  if (!g.tarih.startsWith(`${g.yil + 1}-`)) throw new DefterHatasi('TARIH', `${g.yil} kârı ${g.yil + 1} yılında genel kurul kararıyla dağıtılır`);
  if (!g.ortaklar.length) throw new DefterHatasi('ORTAK', 'En az bir ortak gerekli');
  const paylar = g.ortaklar.map(o => payOku(o.pay));
  if (paylar.reduce((a, x) => a + x, 0n) !== 10_000n) throw new DefterHatasi('PAY', 'Ortakların payları toplamı %100 olmalı');
  if (g.dagitilacak < 0n) throw new DefterHatasi('TUTAR', 'Dağıtılacak tutar eksi olamaz');
  const donemKari = bakiye(depo, '590', g.tarih);
  if (donemKari <= 0n) throw new DefterHatasi('KAR', '590 Dönem Net Kârı hesabında dağıtılacak kâr yok (önce yıl sonu kapanışı yapılmalı)');
  const sermaye = g.sermaye ?? bakiye(depo, '500', g.tarih);
  const mevcutYedek = bakiye(depo, '540', g.tarih);
  const sinir = oranla(sermaye, 20n, 100n) - mevcutYedek;
  const besYuzde = oranla(donemKari, 5n, 100n);
  const birinciTertip = sinir <= 0n ? 0n : besYuzde < sinir ? besYuzde : sinir;
  const ilkTemettu = oranla(sermaye, 5n, 100n);
  const ikinciTertip = g.dagitilacak > ilkTemettu ? oranla(g.dagitilacak - ilkTemettu, 10n, 100n) : 0n;
  const gecmisYillara = donemKari - birinciTertip - ikinciTertip - g.dagitilacak;
  if (gecmisYillara < 0n) throw new DefterHatasi('KAR', `Dönem kârı (${tlYaz(donemKari)} TL) yedekler ve dağıtılacak tutara yetmiyor`);
  const oran = STOPAJ_ORANLARI.gecerli(g.tarih).deger.get('kar-payi') ?? 0;
  const brutler = g.dagitilacak ? oranlaDagit(g.dagitilacak, paylar) : paylar.map(() => 0n);
  const ortaklar = g.ortaklar.map((o, i) => {
    const brut = brutler[i]!, stopaj = o.tur === 'gercek-kisi' ? oranla(brut, BigInt(Math.round(oran * 100)), 10_000n) : 0n;
    return { ad: o.ad, brut, stopaj, net: brut - stopaj, hesap: o.hesap ?? '331' };
  });
  const stopajToplam = ortaklar.reduce((a, o) => a + o.stopaj, 0n);
  const satirlar: FisSatiri[] = [{ hesap: '590', borc: donemKari, alacak: 0n, aciklama: `${g.yil} dönem net kârı` }];
  if (birinciTertip + ikinciTertip) satirlar.push({ hesap: '540', borc: 0n, alacak: birinciTertip + ikinciTertip, aciklama: `Yasal yedek: 1. tertip ${tlYaz(birinciTertip)}, 2. tertip ${tlYaz(ikinciTertip)}` });
  for (const o of ortaklar) if (o.net) satirlar.push({ hesap: o.hesap, borc: 0n, alacak: o.net, aciklama: `${o.ad} net kâr payı` });
  if (stopajToplam) satirlar.push({ hesap: '360', borc: 0n, alacak: stopajToplam, aciklama: `Kâr payı stopajı %${oran} (muhtasar 061)` });
  if (gecmisYillara) satirlar.push({ hesap: '570', borc: 0n, alacak: gecmisYillara, aciklama: 'Dağıtılmayan kâr' });
  return { donemKari, sermaye, mevcutYedek, birinciTertip, ikinciTertip, ortaklar, stopajToplam, gecmisYillara, satirlar };
}

export function karDagit(depo: TamDepo, defter: Defter, g: KarDagitimGirdisi & { kararNo?: string }, kim: Kullanici): { sonuc: KarDagitimSonucu; fis: Fis } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Kâr dağıtımını işletme sahibi ya da mali müşavir kaydeder');
  const sonuc = karDagitimHesapla(depo, g);
  const fis = defter.kaydet({ tarih: g.tarih, aciklama: `${g.yil} kârının dağıtımı (genel kurul ${g.kararNo ?? g.tarih})`, kaynakBelge: `KAR-DAGITIMI-${g.yil}`, satirlar: sonuc.satirlar }, kim);
  return { sonuc, fis };
}
