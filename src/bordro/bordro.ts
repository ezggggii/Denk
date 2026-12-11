import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import { BORDRO } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { tcknGecerli } from '../kartlar/kimlik.ts';
import { gelirVergisi } from '../vergi/hesaplayici.ts';
import { stopajKaydet } from '../vergi/muhtasar.ts';

/**
 * Bordro (hizmet: genel.bordro; GVK 61-63, 103, 23/18; 5510 s.K. 80-82; DVK). Brütten nete aylık ücret hesabı:
 *  SGK işçi primi ve işsizlik sigortası brütün (tavanla sınırlı) yüzdesi; gelir vergisi kümülatif matrah üzerinden ücret tarifesiyle;
 *  asgari ücrete isabet eden gelir ve damga vergisi istisnası (GVK 23/18, DVK 9 no.lu tablo); işveren primi ve hazine indirimi.
 * Sonuç muhasebeye 770 / 335-360-361 fişiyle, muhtasara stopaj kaydıyla geçer. Bütün oranlar BORDRO ve GELIR_VERGISI_TARIFESI
 * tablolarından okunur. Kapsam ve SGK teşvikleri (5510 dışındaki teşvikler) araştırma 13'te; burada yalnız 5 puanlık / 2 puanlık
 * hazine indirimi var.
 */
export interface Personel { kod: string; ad: string; tckn: string; giris: string; cikis?: string; brut: Kurus; imalat?: boolean; engelli?: boolean }

const PER = 'personel', BORDRO_KART = 'bordro';
export const personeller = (depo: TamDepo) => depo.kartlar<Personel>(PER);
export function personelEkle(depo: TamDepo, p: Omit<Personel, 'kod'>, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Personeli işletme sahibi veya mali müşavir ekler');
  if (!tcknGecerli(p.tckn)) throw new DefterHatasi('VKN', 'T.C. kimlik numarası geçersiz');
  if (personeller(depo).some(x => x.tckn === p.tckn && !x.cikis)) throw new DefterHatasi('MUKERRER', 'Bu kişi zaten çalışıyor');
  const asgari = BORDRO.gecerli(p.giris).deger.asgariBrut;
  if (p.brut < asgari) throw new DefterHatasi('TUTAR', 'Brüt ücret asgari ücretin altında olamaz (tam süreli çalışma)');
  const k: Personel = { ...p, kod: `P${String(depo.seriSonraki('personel')).padStart(4, '0')}` };
  depo.kartYaz(PER, k.kod, k);
  return k;
}

export interface BordroGirdisi { brut: Kurus; gun?: number; kumulatifMatrah?: Kurus; kumulatifAsgariMatrah?: Kurus; ek?: Kurus; yemekNakit?: Kurus; imalat?: boolean; tarih: string }
export interface BordroSatiri {
  brut: Kurus; sgkMatrahi: Kurus; sgkIsci: Kurus; issizlikIsci: Kurus; gvMatrahi: Kurus; hesaplananGv: Kurus; asgariGvIstisnasi: Kurus; gv: Kurus;
  hesaplananDamga: Kurus; asgariDamgaIstisnasi: Kurus; damga: Kurus; net: Kurus;
  sgkIsveren: Kurus; issizlikIsveren: Kurus; hazineIndirimi: Kurus; isverenMaliyeti: Kurus;
  yeniKumulatifMatrah: Kurus; yeniKumulatifAsgariMatrah: Kurus; notlar: string[];
}

const yuzde = (t: Kurus, oran: number) => oranla(t, BigInt(Math.round(oran * 100)), 10_000n);
const binde = (t: Kurus, b: string) => { const [x, y = ''] = b.split('.'); return oranla(t, BigInt(x!) * 100n + BigInt(y.padEnd(2, '0').slice(0, 2)), 100_000n); };

/** Bir ayın bordrosu. `gun` 30 üzerinden çalışılan gün (eksik gün), kümülatif matrahlar yılbaşından önceki aylarınki. */
export function bordroHesapla(g: BordroGirdisi): BordroSatiri {
  const p = BORDRO.gecerli(g.tarih).deger;
  const yil = Number(g.tarih.slice(0, 4));
  const gun = g.gun ?? 30;
  if (gun < 0 || gun > 30) throw new DefterHatasi('GUN', 'Gün 0-30 arası olmalı');
  const notlar: string[] = [];
  // Nakit yemek bedeli: gelir vergisi (GVK 23/8) ve SGK (5510 md. 80) istisnaları ayrı tutarlarla hesaplanır.
  const asan = (gunluk: Kurus) => { const ist = BigInt(gun) * gunluk, y = g.yemekNakit ?? 0n; return y > ist ? y - ist : 0n; };
  const yemekFazla = asan(p.yemekGunluk), sgkYemekFazla = asan(p.sgkYemekGunluk);
  if (yemekFazla) notlar.push('Nakit yemek bedelinin gelir vergisi istisnasını aşan kısmı ücrete eklendi');
  if (sgkYemekFazla) notlar.push('Nakit yemek bedelinin SGK istisnasını aşan kısmı prime esas kazanca eklendi');
  const esas = oranla(g.brut, BigInt(gun), 30n) + (g.ek ?? 0n);
  const brut = esas + yemekFazla, sgkBrut = esas + sgkYemekFazla;
  const tavan = oranla(p.asgariBrut * BigInt(p.tavanKat), BigInt(gun), 30n);
  const sgkMatrahi = sgkBrut < tavan ? sgkBrut : tavan;
  if (sgkBrut > tavan) notlar.push('SGK prime esas kazanç tavanı uygulandı');
  const sgkIsci = yuzde(sgkMatrahi, p.sgkIsci), issizlikIsci = yuzde(sgkMatrahi, p.issizlikIsci);
  const gvMatrahi = brut - sgkIsci - issizlikIsci;
  const kum = g.kumulatifMatrah ?? 0n;
  const hesaplananGv = gelirVergisi(kum + gvMatrahi, yil, true).vergi - gelirVergisi(kum, yil, true).vergi;
  // Asgari ücret istisnası: aynı günlere isabet eden asgari ücretin GV matrahı üzerinden, kendi kümülatifiyle
  const asgariBrut = oranla(p.asgariBrut, BigInt(gun), 30n);
  const asgariMatrah = asgariBrut - yuzde(asgariBrut, p.sgkIsci) - yuzde(asgariBrut, p.issizlikIsci);
  const akum = g.kumulatifAsgariMatrah ?? 0n;
  const asgariGvIstisnasi = gelirVergisi(akum + asgariMatrah, yil, true).vergi - gelirVergisi(akum, yil, true).vergi;
  const gv = hesaplananGv > asgariGvIstisnasi ? hesaplananGv - asgariGvIstisnasi : 0n;
  const hesaplananDamga = binde(brut, p.damgaBinde), asgariDamgaIstisnasi = binde(asgariBrut, p.damgaBinde);
  const damga = hesaplananDamga > asgariDamgaIstisnasi ? hesaplananDamga - asgariDamgaIstisnasi : 0n;
  const net = brut - sgkIsci - issizlikIsci - gv - damga;
  const sgkIsveren = yuzde(sgkMatrahi, p.sgkIsveren), issizlikIsveren = yuzde(sgkMatrahi, p.issizlikIsveren);
  const hazineIndirimi = yuzde(sgkMatrahi, g.imalat ? p.imalatIndirimi : p.hazineIndirimi);
  notlar.push(`Hazine indirimi (${g.imalat ? p.imalatIndirimi : p.hazineIndirimi} puan) primlerin süresinde ödenmesi ve borç olmaması şartıyla`);
  return {
    brut, sgkMatrahi, sgkIsci, issizlikIsci, gvMatrahi, hesaplananGv, asgariGvIstisnasi, gv, hesaplananDamga, asgariDamgaIstisnasi, damga, net,
    sgkIsveren, issizlikIsveren, hazineIndirimi, isverenMaliyeti: brut + sgkIsveren + issizlikIsveren - hazineIndirimi,
    yeniKumulatifMatrah: kum + gvMatrahi, yeniKumulatifAsgariMatrah: akum + asgariMatrah, notlar,
  };
}

/** Netten brüte: istenen nete ulaşan brütü ikili aramayla bulur (kuruş hassasiyetinde). */
export function nettenBrute(net: Kurus, g: Omit<BordroGirdisi, 'brut'>): Kurus {
  let alt = net, ust = net * 2n;
  while (bordroHesapla({ ...g, brut: ust }).net < net) ust *= 2n;
  while (alt < ust) { const o = (alt + ust) / 2n; if (bordroHesapla({ ...g, brut: o }).net < net) alt = o + 1n; else ust = o; }
  return alt;
}

export interface AylikBordro { donem: string; satirlar: { personel: string; ad: string; s: BordroSatiri }[]; yevmiyeNo: number }
export const bordrolar = (depo: TamDepo) => depo.kartlar<AylikBordro>(BORDRO_KART);
export const bordroOku = (depo: TamDepo, donem: string) => depo.kart<AylikBordro>(BORDRO_KART, donem);

/**
 * Ayın bordrosunu kaydetmeden hesaplar (önizleme): o ay çalışan personel, yılbaşından kümülatif matrahlarla.
 * bordroKaydet aynı hesabı kullanır; ekranda görülen ile deftere yazılan aynıdır.
 */
export function bordroOnizle(depo: TamDepo, donem: string, ekler: Record<string, { gun?: number; ek?: Kurus; yemekNakit?: Kurus }> = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const [y, a] = donem.split('-').map(Number);
  const sonGun = `${donem}-${String(new Date(Date.UTC(y!, a!, 0)).getUTCDate()).padStart(2, '0')}`;
  const aktif = personeller(depo).filter(p => p.giris <= sonGun && (!p.cikis || p.cikis >= `${donem}-01`));
  const onceki = bordrolar(depo).filter(b => b.donem.startsWith(`${y}-`) && b.donem < donem);
  const ilkGun = `${donem}-01`, ayGun = Number(sonGun.slice(8));
  const satirlar = aktif.map(p => {
    const kum = onceki.flatMap(b => b.satirlar).filter(x => x.personel === p.kod);
    const son = kum.at(-1)?.s;
    // Ay içinde giren/çıkan: tam ay 30 gün (SGK), kısmi ayda fiilen çalışılan takvim günü (en çok 30); ekler gun verirse o geçerli
    const bas = p.giris > ilkGun ? p.giris : ilkGun, bit = p.cikis && p.cikis < sonGun ? p.cikis : sonGun;
    const fiili = Math.round((Date.parse(bit) - Date.parse(bas)) / 86_400_000) + 1;
    const varsayilanGun = fiili >= ayGun ? 30 : Math.min(fiili, 30);
    const e = ekler[p.kod] ?? {};
    const s = bordroHesapla({ brut: p.brut, tarih: sonGun, ...(p.imalat ? { imalat: true } : {}), ...(son ? { kumulatifMatrah: son.yeniKumulatifMatrah, kumulatifAsgariMatrah: son.yeniKumulatifAsgariMatrah } : {}), ...e, gun: e.gun ?? varsayilanGun });
    return { personel: p.kod, ad: p.ad, s };
  });
  return { sonGun, aktif, satirlar };
}

/** Ayın bordrosunu hesaplar, tahakkuk fişini ve stopaj kayıtlarını yazar. Mali müşavir. */
export function bordroKaydet(depo: TamDepo, defter: Defter, donem: string, kim: Kullanici, ekler: Record<string, { gun?: number; ek?: Kurus; yemekNakit?: Kurus }> = {}): { bordro: AylikBordro; fis: Fis } {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Bordroyu mali müşavir kesinleştirir');
  if (depo.kart(BORDRO_KART, donem)) throw new DefterHatasi('TEKRAR', `${donem} bordrosu zaten var`);
  const { sonGun, aktif, satirlar } = bordroOnizle(depo, donem, ekler);
  if (!aktif.length) throw new DefterHatasi('PERSONEL', 'Bu ayda çalışan personel yok');
  // Bütün ay ücretsiz izinli (gün 0) personelin ödemesi yok: fişe ve muhtasara girmez, bordroda kümülatif için kalır
  const odenen = satirlar.filter(r => r.s.brut > 0n);
  if (!odenen.length) throw new DefterHatasi('PERSONEL', 'Bu ay ödenecek ücret yok');
  const top = (f: (s: BordroSatiri) => Kurus) => satirlar.reduce((x, r) => x + f(r.s), 0n);
  const brut = top(s => s.brut), isveren = top(s => s.sgkIsveren + s.issizlikIsveren - s.hazineIndirimi);
  const sgk = top(s => s.sgkIsci + s.issizlikIsci) + isveren, vergi = top(s => s.gv + s.damga), net = top(s => s.net);
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: sonGun, aciklama: `${donem} ücret tahakkuku (${odenen.length} kişi)`, kaynakBelge: `BORDRO-${donem}`, satirlar: [
      { hesap: '770', borc: brut + isveren, alacak: 0n, aciklama: 'Ücret ve işveren SGK payı' },
      { hesap: '335', borc: 0n, alacak: net, aciklama: 'Net ücretler' },
      ...(vergi ? [{ hesap: '360', borc: 0n, alacak: vergi, aciklama: 'Ücret gelir ve damga vergisi' }] : []),
      { hesap: '361', borc: 0n, alacak: sgk, aciklama: 'SGK primleri' },
    ] }, kim);
    for (const r of odenen) { const p = aktif.find(x => x.kod === r.personel)!; stopajKaydet(depo, { tarih: sonGun, tur: 'ucret', aliciAd: p.ad, aliciVkn: p.tckn, brut: r.s.brut, stopaj: r.s.gv, damga: r.s.damga, yevmiyeNo: fis.yevmiyeNo }); }
    const b: AylikBordro = { donem, satirlar, yevmiyeNo: fis.yevmiyeNo };
    depo.kartYaz(BORDRO_KART, donem, b);
    return { bordro: b, fis };
  });
}
