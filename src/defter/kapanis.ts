import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Yıl sonu kapanış ve yeni yıl açılışı (hizmet: defter.kapanis; MSUGT, TTK 64, VUK 175-185 envanter ve kayıt düzeni).
 * Muhasebe programlarının (Luca, Zirve, Logo, Mikro) "dönem sonu işlemleri" menüsündeki sıra:
 * 1. Yansıtma (7/A): 7xx gider hesapları yansıtma hesaplarıyla 6xx'e aktarılır: 740 → 622, 750 → 630, 760 → 631,
 *    770 → 632, 780 → 660; üretim giderleri (710, 720, 730) 151 Yarı Mamuller'e. Etiket YANSITMA-yyyy: gelir tablosu
 *    raporu bu fişi okur (gider türü değişmez, yalnız yeri).
 * 2. Vergi karşılığı (isteğe bağlı, tutarı mali müşavir verir): 691 / 370; 193'teki peşin ödenen geçici vergi 371'e
 *    aktarılır (en çok karşılık kadar). Etiket VERGI-KARSILIGI-yyyy.
 * 3. Gelir tablosu kapanışı: 6xx hesapları 690'a, 690 ve 691 692'ye, 692 kârsa 590'a, zararsa 591'e. Etiket KAPANIS-GELIR-yyyy:
 *    gelir tablosu ve özet raporları KAPANIS- etiketli fişi okumaz, böylece rapor kapanıştan sonra da aynı rakamı verir.
 * 4. Bilanço kapanışı (31 Aralık): 1-5 ve 9 (nazım) hesaplarının her alt hesabı ters bakiyeyle sıfırlanır. Etiket
 *    KAPANIS-BILANCO-yyyy: o günün bilançosu bu fişi saymaz.
 * 5. Açılış (1 Ocak): kapanışın tam tersi; e-Defter'de yılın ilk maddesi olur (ACILIS etiketi, src/edefter/edefter.ts).
 * Kâr/zararın geçmiş yıllara aktarımı (590 → 570, 591 → 580) ayrı adımdır; kâr dağıtımı kararından (genel kurul) önce
 * ya da onunla yapılır (src/defter/karDagitimi.ts).
 * Kapanış ancak bir kez yapılır; geri almak için kapanisGeriAl fişleri ters kayıtla iptal eder (fiş silinmez).
 */

/** [gider grubu, yansıtma hesabı, hedef hesap] */
export const YANSITMALAR: readonly (readonly [string, string, string])[] = [
  ['710', '711', '151'], ['720', '721', '151'], ['730', '731', '151'], ['740', '741', '622'],
  ['750', '751', '630'], ['760', '761', '631'], ['770', '771', '632'], ['780', '781', '660'],
];

export interface KapanisKaydi {
  yil: number;
  yansitma?: number; vergi?: number; gelir: number[]; bilanco: number; acilis: number;
  netSonuc: Kurus; kaydeden: string; zaman: string; geriAlindi?: { zaman: string; kim: string; gerekce: string };
}
const KART = 'yil-kapanisi';
export const kapanisKaydi = (depo: TamDepo, yil: number) => depo.kart<KapanisKaydi>(KART, String(yil));

/** Yaprak (alt) hesap bakiyeleri, borç − alacak; süzgeçten geçen fişlerle. */
function yaprakBakiyeler(fisler: readonly Fis[], bas: string, bit: string, on: RegExp): Map<string, Kurus> {
  const m = new Map<string, Kurus>();
  for (const f of fisler) if (f.tarih >= bas && f.tarih <= bit) for (const s of f.satirlar) if (on.test(s.hesap)) m.set(s.hesap, (m.get(s.hesap) ?? 0n) + s.borc - s.alacak);
  for (const [k, v] of m) if (!v) m.delete(k);
  return m;
}

/** Bakiyeyi sıfırlayan satır: borç bakiyeli hesap alacaklanır. */
const sifirla = (hesap: string, bakiye: Kurus, aciklama: string): FisSatiri => bakiye > 0n ? { hesap, borc: 0n, alacak: bakiye, aciklama } : { hesap, borc: -bakiye, alacak: 0n, aciklama };
/** Tutarı hesaba yazan satır: pozitif borç, negatif alacak. */
const yaz = (hesap: string, tutar: Kurus, aciklama: string): FisSatiri => tutar > 0n ? { hesap, borc: tutar, alacak: 0n, aciklama } : { hesap, borc: 0n, alacak: -tutar, aciklama };
const sirala = (m: Map<string, Kurus>) => [...m].sort(([a], [b]) => a.localeCompare(b));

export interface KapanisOnizleme {
  yil: number;
  yansitma: FisSatiri[];
  vergi: FisSatiri[];
  gelirKapanisi: FisSatiri[];
  netAktarim: FisSatiri[];
  /** Dönem sonucu: kâr pozitif (vergi karşılığı düşülmüş). */
  netSonuc: Kurus;
  bilancoKapanisi: FisSatiri[];
  acilis: FisSatiri[];
  uyarilar: string[];
}

/**
 * Kapanışı yazmadan hesaplar. `vergiKarsiligi`: dönem kârı üzerinden hesaplanan kurumlar/gelir vergisi karşılığı (kuruş);
 * program bu tutarı tahmin etmez (yıllık beyan taslağından mali müşavir verir).
 */
export function kapanisOnizle(depo: TamDepo, yil: number, g: { vergiKarsiligi?: Kurus; yansitmaHedefi780?: '660' | '661' } = {}): KapanisOnizleme {
  if (!Number.isInteger(yil) || yil < 2000 || yil > 2100) throw new DefterHatasi('YIL', `Geçersiz yıl: ${yil}`);
  const bas = `${yil}-01-01`, bit = `${yil}-12-31`;
  const fisler = depo.fisler();
  const uyarilar: string[] = [];
  if (fisler.some(f => f.tarih.startsWith(`${yil + 1}-`) && !f.kaynakBelge?.startsWith('ACILIS')) && !kapanisKaydi(depo, yil))
    uyarilar.push(`${yil + 1} yılına ait fişler var; açılış fişi yine 1 Ocak tarihli yazılır ve e-Defter'de ilk madde olur.`);

  // 1. Yansıtma
  const yansitma: FisSatiri[] = [];
  const b7 = yaprakBakiyeler(fisler, bas, bit, /^7/);
  for (const [gider, yans, hedefVarsayilan] of YANSITMALAR) {
    const hedef = gider === '780' ? (g.yansitmaHedefi780 ?? '660') : hedefVarsayilan;
    let net = 0n;
    const satirlar: FisSatiri[] = [];
    for (const [h, v] of sirala(b7)) if (hesabaDahil(h, gider) || hesabaDahil(h, yans)) { satirlar.push(sifirla(h, v, `${yil} yansıtma`)); net += v; }
    if (!satirlar.length) continue;
    if (net) yansitma.push(yaz(hedef, net, `${gider} → ${hedef} yansıtma`));
    yansitma.push(...satirlar);
  }
  const yedi = [...b7].filter(([h]) => /^79/.test(h)).reduce((a, [, v]) => a + v, 0n);
  if (yedi) uyarilar.push(`7/B gider çeşitleri (79x) ${tlYaz(yedi)} TL bakiye veriyor; 798 yansıtma hesabıyla kapatılmamış. Mali müşavirinize danışın.`);
  const kalan7 = [...b7].filter(([h]) => /^7[0-8]/.test(h) && !YANSITMALAR.some(([a, b]) => hesabaDahil(h, a) || hesabaDahil(h, b)));
  if (kalan7.length) throw new DefterHatasi('YANSITMA', `Yansıtma kuralı olmayan 7xx hesaplarında bakiye var: ${kalan7.map(([h]) => h).join(', ')}`);

  // 2. Vergi karşılığı
  const vergi: FisSatiri[] = [];
  const vk = g.vergiKarsiligi ?? 0n;
  if (vk < 0n) throw new DefterHatasi('TUTAR', 'Vergi karşılığı eksi olamaz');
  if (vk > 0n) {
    vergi.push({ hesap: '691', borc: vk, alacak: 0n, aciklama: `${yil} dönem kârı vergi karşılığı` }, { hesap: '370', borc: 0n, alacak: vk, aciklama: `${yil} dönem kârı vergi karşılığı` });
    const pesin = [...yaprakBakiyeler(fisler, '0000-01-01', bit, /^193/).values()].reduce((a, v) => a + v, 0n);
    const mahsup = pesin > 0n ? (pesin < vk ? pesin : vk) : 0n;
    if (mahsup > 0n) vergi.push({ hesap: '371', borc: mahsup, alacak: 0n, aciklama: 'Peşin ödenen geçici vergi mahsubu' }, { hesap: '193', borc: 0n, alacak: mahsup, aciklama: 'Peşin ödenen geçici vergi mahsubu' });
    if (pesin > vk) uyarilar.push(`Peşin ödenen vergi (${tlYaz(pesin)} TL) karşılıktan fazla; kalan ${tlYaz(pesin - vk)} TL 193'te kalır (iade ya da mahsup talebi).`);
  } else uyarilar.push('Vergi karşılığı girilmedi: dönem kârı vergi karşılığı (691/370) ayrılmadan kapanış yapılıyor.');

  // 3. Gelir tablosu kapanışı: yansıtma ve vergi sonrası bakiyelerle
  const yeni6 = yaprakBakiyeler([...fisler, ...[yansitma, vergi].filter(s => s.length).map((satirlar, i) => ({ tarih: bit, satirlar, yevmiyeNo: -1 - i } as unknown as Fis))], bas, bit, /^6/);
  const gelirKapanisi: FisSatiri[] = [];
  let sonuc690 = 0n; // 690'ın borç - alacak bakiyesi
  for (const [h, v] of sirala(yeni6)) {
    if (/^69[0-2]/.test(h)) continue;
    gelirKapanisi.push(sifirla(h, v, `${yil} gelir tablosu kapanışı`));
    sonuc690 += v;
  }
  const onceki690 = [...yeni6].filter(([h]) => hesabaDahil(h, '690')).reduce((a, [, v]) => a + v, 0n);
  if (sonuc690) gelirKapanisi.unshift(yaz('690', sonuc690, `${yil} dönem kârı veya zararı`));
  const bakiye690 = onceki690 + sonuc690;
  const bakiye691 = [...yeni6].filter(([h]) => hesabaDahil(h, '691')).reduce((a, [, v]) => a + v, 0n);
  const onceki692 = [...yeni6].filter(([h]) => hesabaDahil(h, '692')).reduce((a, [, v]) => a + v, 0n);
  const netAktarim: FisSatiri[] = [];
  if (bakiye690) netAktarim.push(sifirla('690', bakiye690, '690 → 692'));
  if (bakiye691) netAktarim.push(sifirla('691', bakiye691, '691 → 692'));
  if (bakiye690 + bakiye691) netAktarim.push(yaz('692', bakiye690 + bakiye691, '690 ve 691 → 692'));
  const b692 = onceki692 + bakiye690 + bakiye691; // borç bakiyesi zarar, alacak bakiyesi kâr
  const netSonuc = -b692;
  if (b692) netAktarim.push(sifirla('692', b692, '692 kapanışı'), yaz(netSonuc > 0n ? '590' : '591', b692, netSonuc > 0n ? `${yil} dönem net kârı` : `${yil} dönem net zararı`));

  // 4. Bilanço kapanışı ve 5. açılış: gelir kapanışı dahil bakiyeler
  const sanal = [yansitma, vergi, gelirKapanisi, netAktarim].filter(s => s.length).map((satirlar, i) => ({ tarih: bit, satirlar, yevmiyeNo: -10 - i } as unknown as Fis));
  const bilBak = yaprakBakiyeler([...fisler, ...sanal], '0000-01-01', bit, /^[1-59]/);
  const bilancoKapanisi = sirala(bilBak).map(([h, v]) => sifirla(h, v, `${yil} kapanış`));
  const acilis = sirala(bilBak).map(([h, v]) => yaz(h, v, `${yil + 1} açılış`));
  return { yil, yansitma, vergi, gelirKapanisi, netAktarim, netSonuc, bilancoKapanisi, acilis, uyarilar };
}

const YETKILI: ReadonlySet<string> = new Set(['sahip', 'mali-musavir']);

/** Kapanışı yazar: yansıtma, vergi karşılığı, gelir tablosu kapanışı, 692 aktarımı, bilanço kapanışı ve açılış fişleri. */
export function kapanisYap(depo: TamDepo, defter: Defter, yil: number, g: { vergiKarsiligi?: Kurus; yansitmaHedefi780?: '660' | '661' }, kim: Kullanici, simdi = new Date()): { kayit: KapanisKaydi; fisler: Fis[]; uyarilar: string[] } {
  if (!YETKILI.has(kim.rol)) throw new DefterHatasi('YETKI', 'Yıl sonu kapanışını işletme sahibi ya da mali müşavir yapar');
  const onceki = kapanisKaydi(depo, yil);
  if (onceki && !onceki.geriAlindi) throw new DefterHatasi('KAPANIS', `${yil} yılı zaten kapatıldı; önce geri alın`);
  const o = kapanisOnizle(depo, yil, g);
  if (!o.bilancoKapanisi.length) throw new DefterHatasi('BOS', `${yil} yılında kapatılacak bakiye yok`);
  const bit = `${yil}-12-31`, ac = `${yil + 1}-01-01`;
  return depo.islemde(() => {
    const yazilan: Fis[] = [];
    const fis = (tarih: string, aciklama: string, kaynakBelge: string, satirlar: FisSatiri[]) => { const f = defter.kaydet({ tarih, aciklama, kaynakBelge, satirlar }, kim); yazilan.push(f); return f.yevmiyeNo; };
    const yansitma = o.yansitma.length ? fis(bit, `${yil} yılı gider yansıtma kayıtları`, `YANSITMA-${yil}`, o.yansitma) : undefined;
    const vergi = o.vergi.length ? fis(bit, `${yil} dönem kârı vergi karşılığı`, `VERGI-KARSILIGI-${yil}`, o.vergi) : undefined;
    const gelir: number[] = [];
    if (o.gelirKapanisi.length >= 2) gelir.push(fis(bit, `${yil} gelir tablosu hesaplarının kapatılması`, `KAPANIS-GELIR-${yil}`, o.gelirKapanisi));
    if (o.netAktarim.length >= 2) gelir.push(fis(bit, `${yil} dönem net ${o.netSonuc >= 0n ? 'kârının' : 'zararının'} bilançoya aktarılması`, `KAPANIS-GELIR-${yil}`, o.netAktarim));
    const bilanco = fis(bit, `${yil} yılı kapanış fişi`, `KAPANIS-BILANCO-${yil}`, o.bilancoKapanisi);
    const acilis = fis(ac, `${yil + 1} yılı açılış fişi`, `ACILIS-${yil + 1}`, o.acilis);
    const kayit: KapanisKaydi = { yil, ...(yansitma ? { yansitma } : {}), ...(vergi ? { vergi } : {}), gelir, bilanco, acilis, netSonuc: o.netSonuc, kaydeden: kim.ad, zaman: simdi.toISOString() };
    depo.kartYaz(KART, String(yil), kayit);
    return { kayit, fisler: yazilan, uyarilar: o.uyarilar };
  });
}

/** Kapanışı geri alır: açılıştan başlayarak bütün kapanış fişleri ters kayıtla iptal edilir. */
export function kapanisGeriAl(depo: TamDepo, defter: Defter, yil: number, gerekce: string, kim: Kullanici, simdi = new Date()): Fis[] {
  if (!YETKILI.has(kim.rol)) throw new DefterHatasi('YETKI', 'Kapanışı işletme sahibi ya da mali müşavir geri alır');
  const k = kapanisKaydi(depo, yil);
  if (!k || k.geriAlindi) throw new DefterHatasi('KAPANIS', `${yil} yılı için geri alınacak kapanış yok`);
  if (!gerekce.trim()) throw new DefterHatasi('GEREKCE', 'Geri alma gerekçesi zorunlu');
  return depo.islemde(() => {
    const sira = [k.acilis, k.bilanco, ...[...k.gelir].reverse(), ...(k.vergi ? [k.vergi] : []), ...(k.yansitma ? [k.yansitma] : [])];
    const tarih = (no: number) => depo.fisler().find(f => f.yevmiyeNo === no)!.tarih;
    const iptaller = sira.map(no => defter.tersKayit(no, tarih(no), `Yıl sonu kapanışı geri alındı: ${gerekce}`, kim));
    depo.kartYaz(KART, String(yil), { ...k, geriAlindi: { zaman: simdi.toISOString(), kim: kim.ad, gerekce } });
    return iptaller;
  });
}

/**
 * Önceki yıl sonucunun geçmiş yıllar hesabına aktarımı (yeni yılda): 590 → 570 ya da 591 → 580. Kâr dağıtımı yapılacaksa
 * src/defter/karDagitimi.ts bu aktarımı dağıtım fişiyle birlikte yapar.
 */
export function sonucDevret(depo: TamDepo, defter: Defter, yil: number, tarih: string, kim: Kullanici): Fis {
  if (!YETKILI.has(kim.rol)) throw new DefterHatasi('YETKI', 'Sonuç devrini işletme sahibi ya da mali müşavir yapar');
  if (!tarih.startsWith(`${yil + 1}-`)) throw new DefterHatasi('TARIH', `${yil} sonucu ${yil + 1} yılı içinde devredilir`);
  const b = yaprakBakiyeler(depo.fisler(), '0000-01-01', tarih, /^59[01]/);
  if (!b.size) throw new DefterHatasi('BOS', '590/591 hesabında devredilecek bakiye yok');
  const satirlar: FisSatiri[] = [];
  for (const [h, v] of sirala(b)) { satirlar.push(sifirla(h, v, `${yil} sonucu devri`)); satirlar.push(yaz(hesabaDahil(h, '590') ? '570' : '580', v, `${yil} sonucu devri`)); }
  return defter.kaydet({ tarih, aciklama: `${yil} dönem sonucunun geçmiş yıllara aktarılması`, kaynakBelge: `SONUC-DEVRI-${yil}`, satirlar }, kim);
}
