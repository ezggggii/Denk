import type { Fis } from '../cekirdek/defter.ts';
import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import { tlYaz } from '../cekirdek/para.ts';
import type { DefterTuru } from '../kartlar/firma.ts';

/**
 * İşletme defteri ve serbest meslek kazanç defteri (hizmet: defter.isletme; VUK 178-180, 210, GVK 67-68).
 *
 * Strateji: belge, onay ve fiş akışı bilanço esasıyla aynıdır; program içeride her zaman çift taraflı fiş tutar.
 * İşletme defteri bu fişlerden türetilir: gelir hesapları "hasılat" sayfasına, gider ve mal alış hesapları
 * "gider" sayfasına, KDV ayrı sütuna. Böylece iki defter asla ayrışmaz, firma bilanço esasına geçtiğinde
 * geçmiş kayıtlar yeniden girilmez.
 *
 * Kurallar:
 * - Satılan malın maliyeti fişi (62x) işletme defterine yazılmaz; işletme esasında maliyet yıl sonunda
 *   "dönem başı mal + alışlar - dönem sonu mal" ile bulunur (VUK 181-182 işletme hesabı özeti).
 * - Demirbaş alışı (25x) gider değildir; amortismanı (77x / 257) gider sayfasına yazılır.
 * - Ters kayıt (iptal) defterden silinmez, aynı sütunda eksi tutarla görünür.
 * - Serbest meslek kazancı tahsil esasına göredir (GVK 67): hasılat sayfasına yalnız tahsil edilmiş ücret
 *   (serbest meslek makbuzu) girer. Giderlerin ödeme esasına göre yazılması (GVK 68) için ödenmemiş gider
 *   uyarısı verilir; kesin uygulama SMMM onayına bırakıldı (bkz. src/bilgi/sorular.ts).
 */
export interface IsletmeSatiri {
  sira: number;
  tarih: string;
  yevmiyeNo: number;
  belge: string;
  aciklama: string;
  /** Gider sayfası: 15x mal alışları / Hasılat sayfası: 600-612 satış hasılatı (KDV hariç) */
  anaTutar: Kurus;
  /** Gider sayfası: diğer giderler / Hasılat sayfası: diğer hasılat (faiz, kambiyo, olağandışı) */
  digerTutar: Kurus;
  /** 191 (gider) veya 391 (hasılat) */
  kdv: Kurus;
  iptal: boolean;
}

export interface IsletmeDefteri {
  yil: number;
  tur: 'isletme' | 'serbest-meslek';
  gider: IsletmeSatiri[];
  hasilat: IsletmeSatiri[];
  toplam: { malAlisi: Kurus; gider: Kurus; indirilecekKdv: Kurus; satisHasilati: Kurus; digerHasilat: Kurus; hesaplananKdv: Kurus };
  uyarilar: string[];
}

const on = (h: string, ...p: string[]) => p.some(x => h.startsWith(x));
const SATIS = ['600', '601', '602', '610', '611', '612'];
const DIGER_GELIR = ['64', '67'];
const GIDER = ['63', '65', '66', '68', '7'];
const MAL = ['15'];
const NAKIT = ['100', '101', '102', '108'];

/** Fişlerden işletme defterini türetir. */
export function isletmeDefteri(fisler: readonly Fis[], yil: number, tur: 'isletme' | 'serbest-meslek' = 'isletme'): IsletmeDefteri {
  const bas = `${yil}-01-01`, bit = `${yil}-12-31`;
  const gider: IsletmeSatiri[] = [], hasilat: IsletmeSatiri[] = [];
  const uyarilar: string[] = [];
  const sirali = fisler.filter(f => f.tarih >= bas && f.tarih <= bit).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.yevmiyeNo - b.yevmiyeNo);
  let odenmemis = 0;
  for (const f of sirali) {
    if (f.satirlar.some(s => on(s.hesap, '62'))) continue; // maliyet aktarımı
    const iptal = f.iptalEdenFis !== undefined || f.tersKayitOlduguFis !== undefined;
    const ortak = { tarih: f.tarih, yevmiyeNo: f.yevmiyeNo, belge: f.kaynakBelge ?? `#${f.yevmiyeNo}`, aciklama: f.aciklama, iptal };
    let mal = 0n, gid = 0n, ikdv = 0n, sat = 0n, dig = 0n, hkdv = 0n;
    for (const s of f.satirlar) {
      const b = s.borc - s.alacak;
      if (on(s.hesap, ...MAL)) mal += b;
      else if (on(s.hesap, ...GIDER)) gid += b;
      else if (on(s.hesap, '191')) ikdv += b;
      else if (on(s.hesap, ...SATIS)) sat -= b;
      else if (on(s.hesap, ...DIGER_GELIR)) dig -= b;
      else if (on(s.hesap, '391')) hkdv -= b;
    }
    if (mal || gid) {
      gider.push({ sira: 0, ...ortak, anaTutar: mal, digerTutar: gid, kdv: ikdv, iptal });
      if (tur === 'serbest-meslek' && !f.satirlar.some(s => on(s.hesap, ...NAKIT))) odenmemis++;
    }
    if (sat || dig) {
      if (tur === 'serbest-meslek' && !f.satirlar.some(s => on(s.hesap, ...NAKIT, '193'))) {
        uyarilar.push(`#${f.yevmiyeNo} ${f.aciklama}: serbest meslek kazancı tahsil esasına tabidir; tahsil edilmeden hasılata yazılmamalı`);
      }
      hasilat.push({ sira: 0, ...ortak, anaTutar: sat, digerTutar: dig, kdv: hkdv, iptal });
    }
  }
  gider.forEach((s, i) => (s.sira = i + 1));
  hasilat.forEach((s, i) => (s.sira = i + 1));
  if (odenmemis) uyarilar.push(`${odenmemis} gider kaydı nakit ödemesiz (vadeli) girilmiş; serbest meslekte gider ödendiği yıl yazılır (GVK 68). Mali müşavirinizle kontrol edin.`);
  const t = (l: IsletmeSatiri[], k: 'anaTutar' | 'digerTutar' | 'kdv') => l.reduce((a, s) => a + s[k], 0n);
  return {
    yil, tur, gider, hasilat, uyarilar,
    toplam: { malAlisi: t(gider, 'anaTutar'), gider: t(gider, 'digerTutar'), indirilecekKdv: t(gider, 'kdv'), satisHasilati: t(hasilat, 'anaTutar'), digerHasilat: t(hasilat, 'digerTutar'), hesaplananKdv: t(hasilat, 'kdv') },
  };
}

export interface IsletmeHesabiOzeti {
  donemBasiMal: Kurus;
  alislar: Kurus;
  donemSonuMal: Kurus;
  satilanMalMaliyeti: Kurus;
  satisHasilati: Kurus;
  digerHasilat: Kurus;
  giderler: Kurus;
  /** Eksi ise zarar */
  donemKazanci: Kurus;
}

/**
 * İşletme hesabı özeti (yıl sonu). Dönem sonu mal mevcudu envanter sayımıyla (VUK 186) girilir;
 * işletme esasında maliyet bedeliyle değerlenir (VUK 274). Sayım girilmeden özet çıkarılmaz.
 */
export function isletmeHesabiOzeti(d: IsletmeDefteri, donemBasiMal: Kurus, donemSonuMal: Kurus): IsletmeHesabiOzeti {
  if (donemBasiMal < 0n || donemSonuMal < 0n) throw new DefterHatasi('ENVANTER', 'Mal mevcudu eksi olamaz');
  const smm = donemBasiMal + d.toplam.malAlisi - donemSonuMal;
  if (smm < 0n) throw new DefterHatasi('ENVANTER', `Dönem sonu mal mevcudu (${tlYaz(donemSonuMal)}) dönem başı ve alışların toplamını aşıyor; sayımı kontrol edin`);
  return {
    donemBasiMal, alislar: d.toplam.malAlisi, donemSonuMal, satilanMalMaliyeti: smm,
    satisHasilati: d.toplam.satisHasilati, digerHasilat: d.toplam.digerHasilat, giderler: d.toplam.gider,
    donemKazanci: d.toplam.satisHasilati + d.toplam.digerHasilat - smm - d.toplam.gider,
  };
}

/** Firma kartındaki defter türüne göre hangi defterin üretileceği. */
export function defterBicimi(t: DefterTuru): 'yevmiye-kebir' | 'isletme' | 'serbest-meslek' {
  return t === 'bilanco' ? 'yevmiye-kebir' : t === 'serbest-meslek' ? 'serbest-meslek' : 'isletme';
}

/**
 * Defter Beyan Sistemi'ne (DBS) yüklenecek kayıtların düz metin (CSV, ; ayraçlı) dökümü.
 * DBS toplu yükleme biçiminin resmî şeması araştırma 18'de; şema kesinleşince bu döküm o biçime çevrilir.
 */
export function dbsDokumu(d: IsletmeDefteri): string {
  const y = (k: Kurus) => tlYaz(k);
  const sat = [`Sayfa;Sıra;Tarih;Belge;Açıklama;${'Tutar'};Diğer;KDV`];
  for (const s of d.gider) sat.push(['Gider', s.sira, s.tarih, s.belge, s.aciklama.replace(/;/g, ','), y(s.anaTutar), y(s.digerTutar), y(s.kdv)].join(';'));
  for (const s of d.hasilat) sat.push(['Hasılat', s.sira, s.tarih, s.belge, s.aciklama.replace(/;/g, ','), y(s.anaTutar), y(s.digerTutar), y(s.kdv)].join(';'));
  return sat.join('\r\n');
}
