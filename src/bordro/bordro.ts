import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import { BORDRO, SGK_BILDIRIM } from '../cekirdek/kurallar.ts';
import { tlYaz } from '../cekirdek/para.ts';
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
export interface Personel {
  kod: string; ad: string; tckn: string; giris: string; cikis?: string; brut: Kurus; imalat?: boolean; engelli?: boolean;
  /** İnşaat, tarım ve balıkçılıkta işe giriş bildirgesi en geç işe başlanan gün verilir (diğerlerinde bir gün önce). */
  sektor?: 'insaat' | 'tarim' | 'balikcilik';
  /** SGK'ya işe giriş ve işten ayrılış bildirgesinin verildiği gün (kullanıcı işaretler; e-Bildirge bağlantısı yok). */
  sgkGiris?: string; sgkCikis?: string;
}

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
  // İşe giriş bildirgesi verildi işareti olmayan personel: bordro hesaplanır ama uyarılır.
  const sgkUyarilari = aktif.filter(p => !p.sgkGiris).map(p => `${p.ad}: işe giriş bildirgesinin SGK'ya verildiği işaretlenmemiş (son gün ${sgkSonGun(p, 'giris')})`);
  return { sonGun, aktif, satirlar, sgkUyarilari };
}

/**
 * SGK işe giriş ve işten ayrılış bekçisi (hizmet: bordro.sgk-bildirim; 5510 md. 8, 9, 102).
 * İşe giriş bildirgesi işe başlamadan en geç bir gün önce (inşaat, tarım, balıkçılıkta en geç başladığı gün), işten ayrılış
 * bildirgesi ayrılışı izleyen 10 gün içinde verilir. Geç ya da hiç verilmezse işe girişte sigortalı başına asgari ücret
 * tutarında idari para ceza doğar; 30 gün içinde kendiliğinden verilir ve ceza 15 günde ödenirse dörtte bire iner.
 * Program bildirgeyi SGK'ya göndermez; son günü söyler, verildi işareti konana kadar hatırlatır.
 */
export interface SgkBildirimDurumu { personel: string; ad: string; tur: 'giris' | 'cikis'; sonGun: string; verildi?: string; durum: 'bekliyor' | 'gecikti' | 'zamaninda' | 'gec-verildi'; ceza?: Kurus; metin: string }

export function sgkSonGun(p: Personel, tur: 'giris' | 'cikis'): string {
  const k = SGK_BILDIRIM.gecerli(tur === 'giris' ? p.giris : p.cikis!).deger;
  const ekle = (t: string, n: number) => new Date(Date.parse(t) + n * 86_400_000).toISOString().slice(0, 10);
  if (tur === 'cikis') return ekle(p.cikis!, k.ayrilisGun);
  return p.sektor && k.ayniGunSektorler.includes(p.sektor) ? p.giris : ekle(p.giris, -k.iseGirisOnceGun);
}

export function sgkBildirimleri(depo: TamDepo, bugun: string): SgkBildirimDurumu[] {
  const r: SgkBildirimDurumu[] = [];
  for (const p of personeller(depo)) for (const tur of ['giris', 'cikis'] as const) {
    if (tur === 'cikis' && !p.cikis) continue;
    const sonGun = sgkSonGun(p, tur), verildi = tur === 'giris' ? p.sgkGiris : p.sgkCikis;
    const durum = verildi ? (verildi <= sonGun ? 'zamaninda' : 'gec-verildi') : bugun > sonGun ? 'gecikti' : 'bekliyor';
    if (durum === 'zamaninda') continue;
    const tarih = tur === 'giris' ? p.giris : p.cikis!;
    const ceza = tur === 'giris' && durum !== 'bekliyor' ? BORDRO.gecerli(tarih).deger.asgariBrut * BigInt(SGK_BILDIRIM.gecerli(tarih).deger.iseGirisCezaKat) : undefined;
    const ad = tur === 'giris' ? 'İşe giriş bildirgesi' : 'İşten ayrılış bildirgesi';
    const metin = durum === 'bekliyor' ? `${p.ad}: ${ad} en geç ${sonGun} günü SGK'ya verilmeli` :
      durum === 'gecikti' ? `${p.ad}: ${ad} süresi ${sonGun} günü doldu; hemen verin${ceza ? ` (ceza ${tlYaz(ceza)} TL; 30 gün içinde kendiliğinden verilir ve 15 günde ödenirse dörtte bire iner)` : ''}` :
      `${p.ad}: ${ad} ${verildi} günü geç verildi${ceza ? `; ${tlYaz(ceza)} TL idari para cezası gelebilir` : ''}`;
    r.push({ personel: p.kod, ad: p.ad, tur, sonGun, ...(verildi ? { verildi } : {}), durum, ...(ceza ? { ceza } : {}), metin });
  }
  return r.sort((a, b) => a.sonGun.localeCompare(b.sonGun));
}

/** Bildirgenin SGK'ya verildiğini işaretler. */
export function sgkBildirimiIsaretle(depo: TamDepo, kod: string, tur: 'giris' | 'cikis', tarih: string, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'SGK bildirimini işletme sahibi veya mali müşavir işaretler');
  const p = depo.kart<Personel>(PER, kod);
  if (!p) throw new DefterHatasi('BULUNAMADI', `Personel yok: ${kod}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${tarih}`);
  if (tur === 'cikis' && !p.cikis) throw new DefterHatasi('CIKIS', 'Personelin çıkış tarihi yok');
  const y: Personel = { ...p, ...(tur === 'giris' ? { sgkGiris: tarih } : { sgkCikis: tarih }) };
  depo.kartYaz(PER, kod, y);
  return y;
}

/** Personelin çıkışını kaydeder; ayrılış bildirgesinin son günü hatırlatılır. */
export function personelCikis(depo: TamDepo, kod: string, cikis: string, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Personel çıkışını işletme sahibi veya mali müşavir kaydeder');
  const p = depo.kart<Personel>(PER, kod);
  if (!p) throw new DefterHatasi('BULUNAMADI', `Personel yok: ${kod}`);
  if (cikis < p.giris) throw new DefterHatasi('TARIH', 'Çıkış girişten önce olamaz');
  const y: Personel = { ...p, cikis };
  depo.kartYaz(PER, kod, y);
  return y;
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
