import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';
import { sabitKiymetEkle, yillikAmortisman, amortismanAyir, giderMiAktifMi, sabitKiymetOku, sabitKiymetSat } from '../src/defter/sabitKiymet.ts';
import { enflasyonDuzeltmesiHesapla, enflasyonDuzeltmesiKaydet, duzeltmeSarti } from '../src/defter/enflasyon.ts';
import { degerlemeHesapla, degerlemeKaydet } from '../src/kur/degerleme.ts';
import { defterTuruUyarisi } from '../src/kartlar/firma.ts';
import { saklamaBitisi } from '../src/belge/arsiv.ts';
import type { Defter } from '../src/cekirdek/defter.ts';

const fis = (defter: Defter, tarih: string, borc: string, alacak: string, tutar: bigint) =>
  defter.kaydet({ tarih, aciklama: `${borc}/${alacak}`, satirlar: [{ hesap: borc, borc: tutar, alacak: 0n }, { hesap: alacak, borc: 0n, alacak: tutar }] }, mm);

ornek(['VUK_TUTARLARI', 'VUK-313', 'dogrudan-gider', 'defter.sabit-kiymet'], 'doğrudan gider sınırı: 2026 12.000 TL, 2025 9.900 TL (sınır dahil gider)', () => {
  assert.equal(giderMiAktifMi(1_200_000n, '2026-05-01').karar, 'gider');
  assert.equal(giderMiAktifMi(1_200_001n, '2026-05-01').karar, 'aktif');
  assert.equal(giderMiAktifMi(990_000n, '2025-05-01').karar, 'gider');
  assert.equal(giderMiAktifMi(1_000_000n, '2025-05-01').karar, 'aktif');
});

ornek(['AMORTISMAN', 'VUK-313', 'defter.sabit-kiymet'], 'normal amortisman: bilgisayar 4 yıl, 40.000 TL, ilk yıl tam (binek değil)', () => {
  const { depo, defter } = ortam();
  const k = sabitKiymetEkle(depo, { ad: 'Dizüstü', sinif: 'bilgisayar', hesap: '255', alisTarihi: '2026-05-10', maliyet: 4_000_000n, yontem: 'normal', binek: false }, mm);
  assert.equal(k.omur, 4);
  const tutarlar: bigint[] = [];
  for (let y = 2026; y <= 2030; y++) { amortismanAyir(depo, defter, y, mm); tutarlar.push(sabitKiymetOku(depo, k.kod)!.ayrilan.find(a => a.yil === y)?.tutar ?? 0n); }
  // 40.000 / 4 = 10.000 her yıl; 2030'da kalan yok
  assert.deepEqual(tutarlar, [1_000_000n, 1_000_000n, 1_000_000n, 1_000_000n, 0n]);
});

ornek(['AMORTISMAN', 'VUK-313'], 'azalan bakiyeler: mobilya 5 yıl, oran %20 × 2 = %40, son yıl kalanın tamamı', () => {
  const { depo, defter } = ortam();
  const k = sabitKiymetEkle(depo, { ad: 'Masa takımı', sinif: 'mobilya', hesap: '255', alisTarihi: '2026-02-01', maliyet: 10_000_000n, yontem: 'azalan', binek: false }, mm);
  const tutarlar: bigint[] = [];
  for (let y = 2026; y <= 2030; y++) { amortismanAyir(depo, defter, y, mm); tutarlar.push(sabitKiymetOku(depo, k.kod)!.ayrilan.find(a => a.yil === y)!.tutar); }
  // 100.000 × %40 = 40.000; 60.000 × %40 = 24.000; 36.000 × %40 = 14.400; 21.600 × %40 = 8.640; kalan 12.960
  assert.deepEqual(tutarlar, [4_000_000n, 2_400_000n, 1_440_000n, 864_000n, 1_296_000n]);
});

ornek(['AMORTISMAN', 'BINEK_OTO', 'GVK-40', 'VUK-313'], 'binek otomobil: kıst ilk yıl, amortisman sınırını aşan kısım KKEG (689)', () => {
  const { depo, defter } = ortam();
  // 2.000.000 TL (ÖTV/KDV hariç), 15.04.2026 alış, 5 yıl; sınır 1.380.000 → kabul oranı 1.380/2.000 = %69
  const k = sabitKiymetEkle(depo, { ad: 'Binek', sinif: 'binek-oto', hesap: '254', alisTarihi: '2026-04-15', maliyet: 200_000_000n, yontem: 'normal', binek: true }, mm);
  // Yıllık 400.000; ilk yıl Nisan dahil 9 ay → 300.000; kabul 207.000, KKEG 93.000
  assert.deepEqual([yillikAmortisman(k, 2026).tutar, yillikAmortisman(k, 2026).kkeg], [20_700_000n, 9_300_000n]);
  const f = amortismanAyir(depo, defter, 2026, mm)!;
  assert.equal(f.satirlar.find(s => s.hesap === '689')!.borc, 9_300_000n);
  assert.equal(f.satirlar.find(s => s.hesap === '257')!.alacak, 30_000_000n);
  for (let y = 2027; y <= 2031; y++) amortismanAyir(depo, defter, y, mm);
  const a = sabitKiymetOku(depo, k.kod)!.ayrilan;
  // 2027-2030: 400.000 (kabul 276.000 + KKEG 124.000); 2031: kalan 100.000 (kabul 69.000 + KKEG 31.000)
  assert.deepEqual(a.map(x => [x.yil, x.tutar, x.kkeg]), [
    [2026, 20_700_000n, 9_300_000n], [2027, 27_600_000n, 12_400_000n], [2028, 27_600_000n, 12_400_000n],
    [2029, 27_600_000n, 12_400_000n], [2030, 27_600_000n, 12_400_000n], [2031, 6_900_000n, 3_100_000n]]);
  assert.equal(a.reduce((t, x) => t + x.tutar + x.kkeg, 0n), 200_000_000n);
});

ornek(['AMORTISMAN', 'defter.sabit-kiymet', 'THP'], 'demirbaş satışı: birikmiş amortisman kapanır, kâr 679', () => {
  const { depo, defter } = ortam();
  const k = sabitKiymetEkle(depo, { ad: 'Dizüstü', sinif: 'bilgisayar', hesap: '255', alisTarihi: '2026-01-10', maliyet: 4_000_000n, yontem: 'normal', binek: false }, mm);
  amortismanAyir(depo, defter, 2026, mm);
  // Net değer 40.000 − 10.000 = 30.000; satış 35.000 + KDV %20 7.000 → kâr 5.000
  const f = sabitKiymetSat(depo, defter, k.kod, { tarih: '2027-03-01', bedel: 3_500_000n, kdvOrani: 20n, karsiHesap: '102' }, mm);
  const h = (x: string) => f.satirlar.find(s => s.hesap === x)!;
  assert.deepEqual([h('102').borc, h('257').borc, h('255').alacak, h('679').alacak, h('391.20').alacak], [4_200_000n, 1_000_000n, 4_000_000n, 500_000n, 700_000n]);
});

const endeks = new Map([['2021-12', '1000.00'], ['2023-12', '3000.00'], ['2024-01', '2500.00'], ['2024-03', '3000.00'], ['2024-12', '3600.00'], ['2026-12', '5000.00'], ['2025-12', '4500.00'], ['2023-12', '3000.00']]);

ornek(['ENFLASYON_UYGULAMASI', 'VUK-MUK-298', 'enflasyon', 'defter.enflasyon'], 'enflasyon düzeltmesi 2024: sabit kıymet ve sermaye, fark 698 → 658', () => {
  const { depo, defter } = ortam();
  fis(defter, '2024-01-05', '102', '500', 20_000_000n);
  fis(defter, '2024-03-10', '255', '102', 10_000_000n);
  const r = enflasyonDuzeltmesiHesapla(depo.fisler(), '2024-12-31', endeks);
  // 255: 100.000 × 3600/3000 = 120.000 → +20.000. 500: 200.000 × 3600/2500 = 288.000 → +88.000 (pasif)
  assert.deepEqual(r.satirlar.map(s => [s.hesap, s.fark]), [['255', 2_000_000n], ['500', -8_800_000n]]);
  // 698 = −(20.000 − 88.000) = 68.000 borç → zarar 658
  assert.equal(r.fark698, 6_800_000n);
  assert.ok(r.uygulanir);
  const f = enflasyonDuzeltmesiKaydet(depo, defter, '2024-12-31', endeks, mm)!;
  const s = (h: string) => f.satirlar.filter(x => x.hesap === h);
  assert.equal(s('255')[0]!.borc, 2_000_000n);
  assert.equal(s('502')[0]!.alacak, 8_800_000n);
  assert.equal(s('658')[0]!.borc, 6_800_000n);
  assert.throws(() => enflasyonDuzeltmesiKaydet(depo, defter, '2024-12-31', endeks, mm), hata('TEKRAR'));
});

ornek(['ENFLASYON_UYGULAMASI', 'VUK-MUK-298'], 'enflasyon: 2025-2027 ertelendi (7571), şart: 3 yılda %100 ve dönemde %10', () => {
  const { depo, defter } = ortam();
  fis(defter, '2026-03-10', '255', '102', 10_000_000n);
  const e = new Map([...endeks, ['2026-03', '4600.00']]);
  assert.equal(enflasyonDuzeltmesiHesapla(depo.fisler(), '2026-12-31', e).uygulanir, false);
  assert.throws(() => enflasyonDuzeltmesiKaydet(depo, defter, '2026-12-31', e, mm), hata('ENFLASYON'));
  // 2024-12: 3 yılda (3600 − 1000) / 1000 = %260; dönemde (3600 − 3000) / 3000 = %20 → şart sağlanır
  assert.deepEqual(duzeltmeSarti(endeks, '2024-12-31'), { ucYil: '260,00', donem: '20,00', saglanir: true });
});

ornek(['VUK-280', 'TCMB-KUR', 'dovizli-islem', 'fatura.dovizli', 'banka.degerleme'], 'dönem sonu döviz değerlemesi: aktifte kur artışı 646, pasifte 656', () => {
  const { depo, defter } = ortam();
  // 1.000 USD × 30,00 = 30.000 TL banka; 500 USD × 32,00 = 16.000 TL satıcı borcu
  defter.kaydet({ tarih: '2026-01-10', aciklama: 'Döviz alımı', satirlar: [{ hesap: '102.01', borc: 3_000_000n, alacak: 0n, doviz: { birim: 'USD', tutar: 100_000n, kur: '30.0000' } }, { hesap: '102', borc: 0n, alacak: 3_000_000n }] }, mm);
  defter.kaydet({ tarih: '2026-02-10', aciklama: 'Dövizli alış', satirlar: [{ hesap: '153', borc: 1_600_000n, alacak: 0n }, { hesap: '320.01', borc: 0n, alacak: 1_600_000n, doviz: { birim: 'USD', tutar: 50_000n, kur: '32.0000' } }] }, mm);
  // 31.12 kur 35,50: banka 35.500 → +5.500 kâr; borç 17.750 → 1.750 zarar
  const d = degerlemeHesapla(depo.fisler(), '2026-12-31', new Map([['USD', { kur: '35.5000' }]]));
  assert.deepEqual(d.map(x => [x.hesap, x.fark]), [['102.01', 550_000n], ['320.01', -175_000n]]);
  const f = degerlemeKaydet(defter, '2026-12-31', d, mm)!;
  assert.equal(f.satirlar.find(s => s.hesap === '646')!.alacak, 550_000n);
  assert.equal(f.satirlar.find(s => s.hesap === '656')!.borc, 175_000n);
  assert.throws(() => degerlemeKaydet(defter, '2026-12-31', d, mert), hata('YETKI'));
});

ornek(['BILANCO_SINIRLARI', 'VUK-177', 'VUK-178-180', 'bilanco-siniri', 'zorunlu-bilanco', 'defter.isletme', 'ayar.firma'], 'bilanço esası sınırı 2026: %20 tek yıl, iki yıl üst üste, dönüş hakkı', () => {
  const isletme = { hukukiYapi: 'sahis', faaliyet: 'alim-satim', defterTuru: 'isletme' } as const;
  // Satış sınırı 3.500.000. 4.200.000 tam %20 → %20'den fazla değil; 4.200.000,01 → fazla → ertesi yıl bilanço
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 0n, satis: 420_000_000n }, [{ yil: 2025, alis: 0n, satis: 0n }]).durum, 'yaklasiyor');
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 0n, satis: 420_000_001n }).durum, 'gecis-gerekli');
  // 2025 satış sınırı 2.800.000 aşıldı (2.900.000), 2026'da 3.600.000 > 3.500.000 → iki yıl üst üste → geçiş
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 0n, satis: 360_000_000n }, [{ yil: 2025, alis: 0n, satis: 290_000_000n }]).durum, 'gecis-gerekli');
  // %90: 3.150.000 sınırın %90'ı; 3.150.001 yaklaşıyor
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 0n, satis: 315_000_001n }).durum, 'yaklasiyor');
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 0n, satis: 314_999_999n }).durum, 'uygun');
  // Hizmet: 1.200.000; karma: hizmet × 5 + satış, sınır 2.500.000 → 300.000 × 5 + 1.100.000 = 2.600.000 > sınır (%104); önceki yıl girilmediği için karar verilemez
  assert.equal(defterTuruUyarisi({ ...isletme, faaliyet: 'hizmet' }, { yil: 2026, hizmetHasilati: 150_000_000n }).durum, 'gecis-gerekli');
  assert.equal(defterTuruUyarisi({ ...isletme, faaliyet: 'karma' }, { yil: 2026, hizmetHasilati: 30_000_000n, satis: 110_000_000n }).durum, 'dogrulanamadi');
  // Bilanço esasında: sınırın %80'inin altı → dönüş hakkı
  assert.equal(defterTuruUyarisi({ ...isletme, defterTuru: 'bilanco' }, { yil: 2026, alis: 0n, satis: 279_999_999n }).durum, 'donus-hakki');
  // Limited şirket iş hacminden bağımsız bilanço
  assert.equal(defterTuruUyarisi({ hukukiYapi: 'limited', faaliyet: 'alim-satim', defterTuru: 'isletme' }, { yil: 2026, alis: 0n, satis: 0n }).durum, 'gecis-gerekli');
});

ornek(['SAKLAMA_SURELERI', 'VUK-253', 'TTK-ARSIV', 'TTK', 'saklama', 'belge.diger'], 'saklama: VUK 5 yıl, TTK ve SGK 10 yıl, izleyen yılbaşından', () => {
  // 2026 beyannamesi (VUK): 2027-2031 → 31.12.2031; sözleşme (VUK+TTK): 31.12.2036; SGK bildirgesi: 31.12.2036
  assert.equal(saklamaBitisi('beyanname', '2026-04-30'), '2031-12-31');
  assert.equal(saklamaBitisi('sozlesme', '2026-04-30'), '2036-12-31');
  assert.equal(saklamaBitisi('sgk-bildirge', '2026-01-26'), '2036-12-31');
});
