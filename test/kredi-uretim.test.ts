import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, calisan, hata } from './yardim/ortam.ts';
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';
import { krediPlani, krediKullan, taksitOde, faizTahakkuku, faizTahakkukuKaydet, krediOku } from '../src/banka/kredi.ts';

// Banka kredisi (banka.kredi). Rakamlar elle hesaplandı.

ornek(['banka.kredi'], 'eşit taksitli kredi: plan, kullanım 102/300, taksit 300 + 780 (faiz, BSMV), dönem sonu faiz tahakkuku', () => {
  // 120.000 TL, yıllık %36 (aylık %3), 12 ay: taksit = 3.600 / (1 − 1,03^−12) = 3.600 / 0,298620 = 12.055,45
  const plan = krediPlani({ anapara: 12_000_000n, yillikOran: '36', vadeAy: 12, ilkTaksit: '2026-02-15', bsmvOrani: '5' });
  // 1. ay: faiz 120.000 × %3 = 3.600, BSMV %5 = 180, anapara 8.455,45; 2. ay faiz 111.544,55 × %3 = 3.346,34
  assert.deepEqual([plan[0]!.faiz, plan[0]!.bsmv, plan[0]!.anapara, plan[0]!.taksit], [360_000n, 18_000n, 845_545n, 1_223_545n]);
  assert.deepEqual([plan[1]!.faiz, plan[1]!.anapara, plan[1]!.tarih], [334_634n, 870_911n, '2026-03-15']);
  // Son taksit kuruş farkını kapatır: 1.170,433 anapara + 351,13 faiz; toplam faiz 24.665,41
  assert.deepEqual([plan[11]!.anapara + plan[11]!.faiz, plan[11]!.kalan, plan.reduce((a, t) => a + t.faiz, 0n)], [1_205_546n, 0n, 2_466_541n]);
  assert.equal(krediPlani({ anapara: 12_000_000n, yillikOran: '36', vadeAy: 12, ilkTaksit: '2026-01-31', tur: 'esit-anapara' })[1]!.tarih, '2026-02-28');

  const { depo, defter } = ortam();
  assert.throws(() => krediKullan(depo, defter, { banka: 'X Bankası', anapara: 12_000_000n, yillikOran: '36', vadeAy: 12, ilkTaksit: '2026-02-15', kullanimTarihi: '2026-01-15' }, calisan), hata('YETKI'));
  const { kredi, fis } = krediKullan(depo, defter, { banka: 'X Bankası', anapara: 12_000_000n, yillikOran: '36', vadeAy: 12, ilkTaksit: '2026-02-15', kullanimTarihi: '2026-01-15', bsmvOrani: '5' }, mert);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['102', 12_000_000n, 0n], ['300', 0n, 12_000_000n]]);
  // 31.01.2026 faiz tahakkuku: 15.01'den 16 gün; 120.000 × 36 × 16 / 36.500 = 1.893,70
  assert.deepEqual(faizTahakkuku(depo, '2026-01-31').satirlar.map(s => [s.gun, s.faiz]), [[16, 189_370n]]);
  const { iptal } = faizTahakkukuKaydet(depo, defter, '2026-01-31', mert);
  assert.equal(iptal.tarih, '2026-02-01');
  const { fis: t1 } = taksitOde(depo, defter, kredi.kod, '2026-02-15', mert);
  assert.deepEqual(t1.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['300', 845_545n, 0n], ['780', 360_000n, 0n], ['780', 18_000n, 0n], ['102', 0n, 1_223_545n]]);
  assert.equal(hesapBakiyesi(depo.fisler(), '300'), -11_154_455n);
  assert.equal(krediOku(depo, kredi.kod)!.taksitler[0]!.odendi?.tarih, '2026-02-15');
});

ornek(['banka.kredi'], 'uzun vadeli kredi: 303 önümüzdeki 12 ay, kalan 400; her taksitte 13. taksit 400\'den 303\'e', () => {
  // 240.000 TL, %24 (aylık %2), 24 ay: taksit 12.689,06; ilk 12 anapara toplamı 105.808,77, son 12'si 134.191,23; 13. taksit anaparası 10.005,24
  const { depo, defter } = ortam();
  const { kredi, fis } = krediKullan(depo, defter, { banka: 'Y Bankası', anapara: 24_000_000n, yillikOran: '24', vadeAy: 24, ilkTaksit: '2026-02-01', kullanimTarihi: '2026-01-01' }, mert);
  assert.equal(kredi.taksitler[0]!.taksit, 1_268_906n);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.alacak]), [['102', 0n], ['303', 10_580_877n], ['400', 13_419_123n]]);
  const { fis: t1 } = taksitOde(depo, defter, kredi.kod, '2026-02-01', mert);
  // 1. taksit: anapara 7.889,06 303'ten; 13. taksit anaparası 10.005,24 400 → 303
  assert.deepEqual(t1.satirlar.filter(s => s.hesap === '400' || s.hesap === '303').map(s => [s.hesap, s.borc, s.alacak]), [['303', 788_906n, 0n], ['400', 1_000_524n, 0n], ['303', 0n, 1_000_524n]]);
});

import { stokKartiAc, stokHareketiYaz, stokDurumu } from '../src/stok/stok.ts';
import { receteYaz, uretimMaliyeti, uretimYap } from '../src/stok/uretim.ts';
import { ithalatMaliyeti, ithalatKapat, oranlaDagit } from '../src/stok/ithalat.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { mutabakatHazirla, mutabakatYanitla, topluMutabakat } from '../src/kartlar/mutabakat.ts';
import { karDagitimHesapla, karDagit } from '../src/defter/karDagitimi.ts';
import { simdi, mm } from './yardim/ortam.ts';

const KG = (n: number) => BigInt(Math.round(n * 10_000));

ornek(['stok.uretim', 'VUK-274-275'], 'reçeteyle üretim: hammadde ortalama maliyetle çıkar, mamul toplam maliyetle girer; 152 / 150, 721, 731', () => {
  const { depo, defter } = ortam();
  const un = stokKartiAc(depo, { kod: 'UN', ad: 'Un', birim: 'KGM', kdvOrani: 1n, stokHesabi: '150' }, mert);
  const seker = stokKartiAc(depo, { kod: 'SEKER', ad: 'Şeker', birim: 'KGM', kdvOrani: 1n, stokHesabi: '150' }, mert);
  const kek = stokKartiAc(depo, { kod: 'KEK', ad: 'Kek', birim: 'C62', kdvOrani: 1n, stokHesabi: '152' }, mert);
  stokHareketiYaz(depo, { stokKodu: un.kod, tarih: '2026-03-01', tur: 'giris', miktar: KG(100), tutar: 200_000n, belge: 'A1' }, mert); // 20 TL/kg
  stokHareketiYaz(depo, { stokKodu: seker.kod, tarih: '2026-03-01', tur: 'giris', miktar: KG(50), tutar: 200_000n, belge: 'A2' }, mert); // 40 TL/kg
  assert.throws(() => receteYaz(depo, { mamulKodu: un.kod, kalemler: [{ stokKodu: seker.kod, miktar: KG(1) }] }, mert), hata('HESAP'));
  receteYaz(depo, { mamulKodu: kek.kod, kalemler: [{ stokKodu: un.kod, miktar: KG(0.5) }, { stokKodu: seker.kod, miktar: KG(0.2) }], iscilikBirim: 700n, gugBirim: 500n }, mert);
  // 40 adet: un 20 kg × 20 = 400; şeker 8 kg × 40 = 320; işçilik 40 × 7 = 280; GÜG 40 × 5 = 200; toplam 1.200 → birim 30 TL
  const m = uretimMaliyeti(depo, { mamulKodu: kek.kod, miktar: KG(40), tarih: '2026-03-10' });
  assert.deepEqual([m.hammadde, m.iscilik, m.gug, m.toplam, m.birimMaliyet], [72_000n, 28_000n, 20_000n, 120_000n, 3_000n]);
  assert.match(uretimMaliyeti(depo, { mamulKodu: kek.kod, miktar: KG(300), tarih: '2026-03-10' }).eksikler.join(' '), /Un: 150 KGM gerekli, elde 100/);
  const { fis } = uretimYap(depo, defter, { mamulKodu: kek.kod, miktar: KG(40), tarih: '2026-03-10' }, mert);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['152', 120_000n, 0n], ['150', 0n, 40_000n], ['150', 0n, 32_000n], ['721', 0n, 28_000n], ['731', 0n, 20_000n]]);
  assert.deepEqual([stokDurumu(depo, kek.kod).miktar, stokDurumu(depo, kek.kod).tutar, stokDurumu(depo, un.kod).miktar], [KG(40), 120_000n, KG(80)]);
  assert.throws(() => uretimYap(depo, defter, { mamulKodu: kek.kod, miktar: KG(300), tarih: '2026-03-11' }, mert), hata('STOK_EKSI'));
});

ornek(['stok.ithalat', 'VUK-274-275'], 'ithalat dosyası: masraflar değer ya da miktarla dağıtılır, gümrük vergisi kaleme, 153 / 159', () => {
  const { depo, defter } = ortam();
  const a = stokKartiAc(depo, { kod: 'A', ad: 'Makine parçası', birim: 'C62', kdvOrani: 20n }, mert);
  const b = stokKartiAc(depo, { kod: 'B', ad: 'Rulman', birim: 'C62', kdvOrani: 20n }, mert);
  // A 1.000 USD, B 3.000 USD, kur 40 → 40.000 + 120.000. Navlun 8.000 değerle: A 1/4 = 2.000, B 6.000.
  // Gümrük müşaviri 2.000 miktarla (100 ve 50 adet): A 1.333,33, B 666,67. Gümrük vergisi A 4.000.
  // A = 40.000 + 2.000 + 1.333,33 + 4.000 = 47.333,33; B = 120.000 + 6.000 + 666,67 = 126.666,67; toplam 174.000
  const g = { dosyaNo: 'ITH-1', tarih: '2026-04-20', doviz: 'USD', kur: '40', kalemler: [{ stokKodu: a.kod, miktar: KG(100), dovizTutar: 100_000n, gumrukVergisi: 400_000n }, { stokKodu: b.kod, miktar: KG(50), dovizTutar: 300_000n }],
    masraflar: [{ ad: 'Navlun', tutar: 800_000n }, { ad: 'Gümrük müşaviri', tutar: 200_000n, anahtar: 'miktar' as const }] };
  const s = ithalatMaliyeti(depo, g);
  assert.deepEqual(s.kalemler.map(k => [k.malBedeli, k.masrafPayi, k.maliyet, k.birimMaliyet]), [[4_000_000n, 333_333n, 4_733_333n, 47_333n], [12_000_000n, 666_667n, 12_666_667n, 253_333n]]);
  assert.equal(s.toplam, 17_400_000n);
  assert.deepEqual(oranlaDagit(100n, [1n, 1n, 1n]), [33n, 33n, 34n]);
  defter.kaydet({ tarih: '2026-04-01', aciklama: 'Tedarikçiye ve gümrüğe ödemeler', satirlar: [{ hesap: '159', borc: 17_400_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 17_400_000n }] }, mert);
  const { fis, uyarilar } = ithalatKapat(depo, defter, g, mert);
  assert.deepEqual(fis.satirlar.map(x => [x.hesap, x.borc, x.alacak]), [['153', 17_400_000n, 0n], ['159', 0n, 17_400_000n]]);
  assert.deepEqual(uyarilar, []);
  assert.equal(stokDurumu(depo, a.kod).tutar, 4_733_333n);
  assert.throws(() => ithalatKapat(depo, defter, g, mert), hata('TEKRAR'));
});

ornek(['cari.mutabakat'], 'cari mutabakat mektubu: bakiye ve yön, karşı bakiyeyle fark', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Kafe Ltd. Şti.', vergiNo: '9876543217' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  defter.kaydet({ tarih: '2026-11-10', aciklama: 'Satış', satirlar: [{ hesap: m.alacakHesabi!, borc: 1_234_550n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 1_234_550n }] }, mert);
  defter.kaydet({ tarih: '2026-11-11', aciklama: 'Alış', satirlar: [{ hesap: '153', borc: 500_000n, alacak: 0n }, { hesap: t.borcHesabi!, borc: 0n, alacak: 500_000n }] }, mert);
  defter.kaydet({ tarih: '2027-01-05', aciklama: 'Sonraki satış', satirlar: [{ hesap: m.alacakHesabi!, borc: 100_000n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 100_000n }] }, mert);
  const mk = mutabakatHazirla(depo, m.kod, '2026-12-31', mert);
  assert.equal(mk.bakiye, 1_234_550n);
  assert.match(mk.metin, /31\.12\.2026 tarihi itibarıyla cari hesabınız 12\.345,50 TL firmamız lehine \(borcunuz\)/);
  assert.match(mk.metin, /Lezzet Durağı Gıda Ltd\. Şti\./);
  assert.equal(topluMutabakat(depo, '2026-12-31', mert).length, 2);
  assert.match(mutabakatHazirla(depo, t.kod, '2026-12-31', mert).metin, /5\.000,00 TL firmanız lehine/);
  assert.throws(() => mutabakatYanitla(depo, mk.no, { tarih: '2027-01-10', mutabik: false }, mert), hata('ALAN'));
  // Karşı taraf 12.000 TL diyor: fark 345,50
  const y = mutabakatYanitla(depo, mk.no, { tarih: '2027-01-10', mutabik: false, karsiBakiye: 1_200_000n }, mm);
  assert.deepEqual([y.durum, y.yanit?.fark], ['mutabik-degil', 34_550n]);
  assert.equal(mutabakatYanitla(depo, mk.no, { tarih: '2027-01-12', mutabik: true }, mm).durum, 'mutabik');
});

ornek(['defter.kar-dagitimi', 'yasal-yedek', 'STOPAJ_ORANLARI', 'TTK-519', 'GVK-94'], 'kâr dağıtımı: 1. ve 2. tertip yasal yedek, gerçek kişi ortakta %15 stopaj, kalan 570', () => {
  const { depo, defter } = ortam();
  defter.kaydet({ tarih: '2026-01-02', aciklama: 'Sermaye', satirlar: [{ hesap: '102', borc: 10_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 10_000_000n }] }, mert);
  defter.kaydet({ tarih: '2026-12-31', aciklama: 'Net kâr', kaynakBelge: 'KAPANIS-GELIR-2026', satirlar: [{ hesap: '692', borc: 20_000_000n, alacak: 0n }, { hesap: '590', borc: 0n, alacak: 20_000_000n }] }, mert);
  const g = { yil: 2026, tarih: '2027-03-25', dagitilacak: 8_000_000n, ortaklar: [{ ad: 'Mert Aydın', pay: '60', tur: 'gercek-kisi' as const }, { ad: 'Aydın Holding A.Ş.', pay: '40', tur: 'kurum' as const }] };
  // Sermaye 100.000, kâr 200.000: 1. tertip %5 = 10.000 (sınır %20 = 20.000); 2. tertip (80.000 − 5.000) × %10 = 7.500
  // Mert 48.000 brüt, stopaj %15 = 7.200, net 40.800; Holding 32.000 (stopaj yok); 570'e 200.000 − 17.500 − 80.000 = 102.500
  const r = karDagitimHesapla(depo, g);
  assert.deepEqual([r.birinciTertip, r.ikinciTertip, r.stopajToplam, r.gecmisYillara], [1_000_000n, 750_000n, 720_000n, 10_250_000n]);
  assert.deepEqual(r.ortaklar.map(o => [o.brut, o.stopaj, o.net]), [[4_800_000n, 720_000n, 4_080_000n], [3_200_000n, 0n, 3_200_000n]]);
  const { fis } = karDagit(depo, defter, g, mm);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['590', 20_000_000n, 0n], ['540', 0n, 1_750_000n], ['331', 0n, 4_080_000n], ['331', 0n, 3_200_000n], ['360', 0n, 720_000n], ['570', 0n, 10_250_000n]]);
  assert.throws(() => karDagitimHesapla(depo, { ...g, ortaklar: [{ ad: 'X', pay: '90', tur: 'kurum' }] }), hata('PAY'));
  assert.throws(() => karDagitimHesapla(depo, { ...g, tarih: '2026-12-31' }), hata('TARIH'));
});
