import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, calisan, hata } from './yardim/ortam.ts';
import type { Defter, FisSatiri } from '../src/cekirdek/defter.ts';
import { kapanisOnizle, kapanisYap, kapanisGeriAl, sonucDevret, kapanisKaydi } from '../src/defter/kapanis.ts';
import { bilanco, gelirTablosu } from '../src/rapor/maliTablolar.ts';
import { maddeNumaralari } from '../src/edefter/edefter.ts';

// Yıl sonu kapanış ve açılış (defter.kapanis). Bütün rakamlar elle hesaplandı.

const TL = (n: number) => BigInt(Math.round(n * 100));
const s = (hesap: string, borc: number, alacak: number): FisSatiri => ({ hesap, borc: TL(borc), alacak: TL(alacak) });
const ozet = (satirlar: FisSatiri[]) => satirlar.map(x => [x.hesap, Number(x.borc) / 100, Number(x.alacak) / 100]);

function yil2026(defter: Defter) {
  const f = (tarih: string, aciklama: string, ...satirlar: FisSatiri[]) => defter.kaydet({ tarih, aciklama, satirlar }, mert);
  f('2026-01-10', 'Sermaye', s('102', 100_000, 0), s('500', 0, 100_000));
  f('2026-03-01', 'Satış', s('120', 120_000, 0), s('600', 0, 100_000), s('391', 0, 20_000));
  f('2026-03-05', 'Kira gideri', s('770', 30_000, 0), s('191', 6_000, 0), s('320', 0, 36_000));
  f('2026-04-15', 'Reklam', s('760', 10_000, 0), s('102', 0, 10_000));
  f('2026-05-01', 'Kredi faizi', s('780', 5_000, 0), s('102', 0, 5_000));
  f('2026-05-10', 'Geçici vergi', s('193', 4_000, 0), s('102', 0, 4_000));
  f('2026-06-01', 'Mevduat faizi', s('102', 2_000, 0), s('642', 0, 2_000));
}

ornek(['defter.kapanis', 'yil-sonu-kapanis', 'TTK-64', 'THP'], 'yıl sonu kapanışı: yansıtma, vergi karşılığı, 690-692-590, bilanço kapanışı ve açılış', () => {
  const { depo, defter } = ortam();
  yil2026(defter);
  // Kâr = 100.000 + 2.000 − 30.000 − 10.000 − 5.000 = 57.000; vergi karşılığı %25 = 14.250 (mali müşavirce verilir)
  const o = kapanisOnizle(depo, 2026, { vergiKarsiligi: TL(14_250) });
  // Yansıtma: 760 → 631, 770 → 632, 780 → 660
  assert.deepEqual(ozet(o.yansitma), [['631', 10_000, 0], ['760', 0, 10_000], ['632', 30_000, 0], ['770', 0, 30_000], ['660', 5_000, 0], ['780', 0, 5_000]]);
  // Vergi: 691 / 370 14.250; 193'teki 4.000 371'e
  assert.deepEqual(ozet(o.vergi), [['691', 14_250, 0], ['370', 0, 14_250], ['371', 4_000, 0], ['193', 0, 4_000]]);
  // 6xx → 690: 600 ve 642 borçlanır, 631/632/660 alacaklanır, 690 alacak 57.000
  assert.deepEqual(ozet(o.gelirKapanisi), [['690', 0, 57_000], ['600', 100_000, 0], ['631', 0, 10_000], ['632', 0, 30_000], ['642', 2_000, 0], ['660', 0, 5_000]]);
  // 690 (57.000 kâr) ve 691 (14.250 vergi) → 692 net 42.750 → 590
  assert.deepEqual(ozet(o.netAktarim), [['690', 57_000, 0], ['691', 0, 14_250], ['692', 0, 42_750], ['692', 42_750, 0], ['590', 0, 42_750]]);
  assert.equal(o.netSonuc, TL(42_750));
  // 31.12 bakiyeleri: 102 = 100.000 − 10.000 − 5.000 − 4.000 + 2.000 = 83.000; borçlar 213.000 = alacaklar 213.000
  assert.deepEqual(ozet(o.bilancoKapanisi), [['102', 0, 83_000], ['120', 0, 120_000], ['191', 0, 6_000], ['320', 36_000, 0], ['370', 14_250, 0],
    ['371', 0, 4_000], ['391', 20_000, 0], ['500', 100_000, 0], ['590', 42_750, 0]]);
  assert.deepEqual(ozet(o.acilis), ozet(o.bilancoKapanisi).map(([h, b, a]) => [h, a, b]));

  assert.throws(() => kapanisYap(depo, defter, 2026, {}, calisan), hata('YETKI'));
  const { kayit, fisler } = kapanisYap(depo, defter, 2026, { vergiKarsiligi: TL(14_250) }, mm);
  assert.equal(fisler.length, 6);
  assert.deepEqual(fisler.map(f => f.kaynakBelge), ['YANSITMA-2026', 'VERGI-KARSILIGI-2026', 'KAPANIS-GELIR-2026', 'KAPANIS-GELIR-2026', 'KAPANIS-BILANCO-2026', 'ACILIS-2027']);
  assert.throws(() => kapanisYap(depo, defter, 2026, {}, mm), hata('KAPANIS'));

  // Raporlar kapanıştan sonra da aynı: gelir tablosu dönem kârı 57.000 (vergi öncesi); 31.12 bilançosu 209.000'de dengede
  // (aktif 102 + 120 + 191 = 209.000; pasif 320 36.000 + 370 14.250 − 371 4.000 + 391 20.000 + 500 100.000 + 590 42.750 = 209.000)
  const gt = gelirTablosu(depo.fisler(), '2026-01-01', '2026-12-31');
  assert.deepEqual([gt.donemKari, gt.faaliyetGiderleri, gt.finansmanGiderleri], [TL(57_000), TL(40_000), TL(5_000)]);
  for (const t of ['2026-12-31', '2027-01-01']) {
    const b = bilanco(depo.fisler(), t);
    assert.deepEqual([b.aktifToplam, b.pasifToplam, b.dengede], [TL(209_000), TL(209_000), true], t);
  }
  // e-Defter: açılış 2027'nin 1. maddesi, kapanış fişleri 2026'nın son maddeleri
  defter.kaydet({ tarih: '2027-01-01', aciklama: 'Yılbaşı satış', satirlar: [s('100', 1_200, 0), s('600', 0, 1_000), s('391', 0, 200)] }, mert);
  const m27 = maddeNumaralari(depo, 2027);
  assert.equal(m27.get(kayit.acilis), 1);
  const m26 = maddeNumaralari(depo, 2026);
  assert.equal(m26.get(kayit.bilanco), m26.size);

  // Sonucun devri 2027'de: 590 → 570
  const d = sonucDevret(depo, defter, 2026, '2027-03-31', mm);
  assert.deepEqual(ozet(d.satirlar), [['590', 42_750, 0], ['570', 0, 42_750]]);

  // Geri alma: bütün fişler ters kayıtla iptal, bilanço yine dengede
  assert.throws(() => kapanisGeriAl(depo, defter, 2026, '', mm), hata('GEREKCE'));
  defter.tersKayit(d.yevmiyeNo, '2027-03-31', 'kapanış geri alınacak', mm);
  const iptal = kapanisGeriAl(depo, defter, 2026, 'vergi karşılığı yanlış', mm);
  assert.equal(iptal.length, 6);
  assert.ok(kapanisKaydi(depo, 2026)?.geriAlindi);
  assert.equal(bilanco(depo.fisler(), '2026-12-31').dengede, true);
  // Yeniden kapanış: vergi karşılığı olmadan net 57.000 kâr 590'a
  const yeni = kapanisYap(depo, defter, 2026, {}, mm);
  assert.equal(yeni.kayit.netSonuc, TL(57_000));
  assert.match(yeni.uyarilar.join(' '), /Vergi karşılığı girilmedi/);
});

ornek(['defter.kapanis'], 'zararla kapanış 591\'e, üretim giderleri 151\'e yansıtılır', () => {
  const { depo, defter } = ortam();
  const f = (tarih: string, ...satirlar: FisSatiri[]) => defter.kaydet({ tarih, aciklama: 'işlem', satirlar }, mert);
  f('2026-02-01', s('102', 50_000, 0), s('500', 0, 50_000));
  f('2026-02-10', s('710', 8_000, 0), s('150', 0, 8_000));
  f('2026-02-11', s('150', 8_000, 0), s('102', 0, 8_000));
  f('2026-03-01', s('770', 12_000, 0), s('102', 0, 12_000));
  f('2026-04-01', s('102', 3_000, 0), s('649', 0, 3_000));
  const o = kapanisOnizle(depo, 2026);
  // 710 → 151 (8.000), 770 → 632 (12.000); sonuç: 3.000 − 12.000 = 9.000 zarar → 591 borç 9.000
  assert.deepEqual(ozet(o.yansitma), [['151', 8_000, 0], ['710', 0, 8_000], ['632', 12_000, 0], ['770', 0, 12_000]]);
  assert.equal(o.netSonuc, TL(-9_000));
  assert.deepEqual(ozet(o.netAktarim), [['690', 0, 9_000], ['692', 9_000, 0], ['692', 0, 9_000], ['591', 9_000, 0]]);
  kapanisYap(depo, defter, 2026, {}, mert);
  const b = bilanco(depo.fisler(), '2026-12-31');
  // Aktif: 102 33.000 + 151 8.000 = 41.000; pasif: 500 50.000 − 591 9.000 = 41.000
  assert.deepEqual([b.aktifToplam, b.pasifToplam], [TL(41_000), TL(41_000)]);
});

import { cariAc } from '../src/kartlar/cari.ts';
import { evrakGir, evrakDurumu } from '../src/banka/cekSenet.ts';
import { icIskonto, reeskontHesapla, reeskontKaydet } from '../src/defter/reeskont.ts';
import { dagitimAc, dagitimlariIsle, dagitimPaylari, dagitimOku } from '../src/defter/dagitim.ts';
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';
import { simdi } from './yardim/ortam.ts';

ornek(['defter.donem-sonu', 'reeskont', 'VUK-281-285'], 'senet reeskontu iç iskontoyla; alacak 657/122, borç 322/647, ertesi gün iptal', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Kafe Ltd. Şti.', vergiNo: '9876543217' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  evrakGir(depo, defter, { tur: 'alacak-senedi', seriNo: 'S-1', cariKodu: m.kod, tutar: 10_000_000n, vade: '2027-03-01', tarih: '2026-11-01' }, mert);
  evrakGir(depo, defter, { tur: 'borc-senedi', seriNo: 'B-1', cariKodu: t.kod, tutar: 5_000_000n, vade: '2027-01-30', tarih: '2026-12-01' }, mert);
  const tahsil = evrakGir(depo, defter, { tur: 'alacak-senedi', seriNo: 'S-2', cariKodu: m.kod, tutar: 2_000_000n, vade: '2027-02-01', tarih: '2026-11-01' }, mert);
  evrakDurumu(depo, defter, tahsil.evrak.no, { durum: 'ciro-edildi', tarih: '2026-12-20', karsi: t.kod }, mert);
  evrakGir(depo, defter, { tur: 'alacak-senedi', seriNo: 'S-3', cariKodu: m.kod, tutar: 3_000_000n, vade: '2026-12-31', tarih: '2026-11-01' }, mert);
  // S-1: 31.12.2026 → 01.03.2027 = 60 gün; 100.000 × 37 × 60 / (36.500 + 37 × 60) = 222.000.000 / 38.720 = 5.733,47
  assert.equal(icIskonto(10_000_000n, '37', 60), 573_347n);
  // B-1: 30 gün; 50.000 × 37 × 30 / (36.500 + 1.110) = 55.500.000 / 37.610 = 1.475,67
  const r = reeskontHesapla(depo, { tarih: '2026-12-31', oran: '37' });
  assert.deepEqual(r.alacak.map(s => [s.seriNo, s.gun, s.iskonto]), [['S-1', 60, 573_347n]]); // S-2 ciro edildi, S-3 vadesi geldi
  assert.deepEqual(r.borc.map(s => [s.seriNo, s.gun, s.iskonto]), [['B-1', 30, 147_567n]]);
  assert.throws(() => icIskonto(1n, 'otuz', 1), hata('ORAN'));
  const { fis, iptal } = reeskontKaydet(depo, defter, { tarih: '2026-12-31', oran: '37' }, mm);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['657', 573_347n, 0n], ['122', 0n, 573_347n], ['322', 147_567n, 0n], ['647', 0n, 147_567n]]);
  assert.equal(iptal.tarih, '2027-01-01');
  assert.equal(hesapBakiyesi(depo.fisler(), '122', '2026-12-31'), -573_347n);
  assert.equal(hesapBakiyesi(depo.fisler(), '122', '2027-01-01'), 0n);
});

ornek(['defter.donem-sonu'], 'peşin gider 180/280 ve peşin gelir 380 aylara dağıtılır, 13. ayın payı her ay 280\'den 180\'e geçer', () => {
  const { depo, defter } = ortam();
  // 24 aylık kira 24.000 TL, 05.01.2026'da bankadan: 180 12.000 + 280 12.000
  const { dagitim, fis } = dagitimAc(depo, defter, { tur: 'gider', tarih: '2026-01-05', aciklama: 'Depo kirası', tutar: 2_400_000n, ilkAy: '2026-01', aySayisi: 24, hesap: '770', karsiHesap: '102' }, mert);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['180', 1_200_000n, 0n], ['280', 1_200_000n, 0n], ['102', 0n, 2_400_000n]]);
  assert.equal(dagitimlariIsle(depo, defter, '2026-12', mert).length, 12);
  // Aralık 2026 sonunda: gider 12.000; 180 = 2027'nin 12 ayı = 12.000; 280 = 0
  const b = (h: string) => hesapBakiyesi(depo.fisler(), h, '2026-12-31');
  assert.deepEqual([b('770'), b('180'), b('280')], [1_200_000n, 1_200_000n, 0n]);
  assert.equal(dagitimlariIsle(depo, defter, '2026-12', mert).length, 0); // tekrar işlenmez
  dagitimlariIsle(depo, defter, '2027-02', mert);
  assert.equal(hesapBakiyesi(depo.fisler(), '180', '2027-02-28'), 1_000_000n);
  assert.equal(dagitimOku(depo, dagitim.no)!.islenen.length, 14);
  // 10.000 TL üç aya: 3.333,33 + 3.333,33 + 3.333,34
  assert.deepEqual(dagitimPaylari(1_000_000n, 3), [333_333n, 333_333n, 333_334n]);
  dagitimAc(depo, defter, { tur: 'gelir', tarih: '2026-03-01', aciklama: 'Peşin kira geliri', tutar: 1_000_000n, ilkAy: '2026-03', aySayisi: 3, hesap: '649', karsiHesap: '102' }, mert);
  dagitimlariIsle(depo, defter, '2026-05', mert);
  assert.deepEqual([hesapBakiyesi(depo.fisler(), '649', '2026-05-31'), hesapBakiyesi(depo.fisler(), '380', '2026-05-31')], [-1_000_000n, 0n]);
  assert.throws(() => dagitimAc(depo, defter, { tur: 'gider', tarih: '2026-01-05', aciklama: 'x', tutar: 1n, ilkAy: '2026-01', aySayisi: 3, hesap: '600', karsiHesap: '102' }, mert), hata('HESAP'));
});
