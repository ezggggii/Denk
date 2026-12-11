import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { gelirVergisi, kurumlarVergisi, finansmanGiderKisitlamasi, gecikmeZammi, kiraBrutNet } from '../src/vergi/hesaplayici.ts';

// Elle hesaplanmış örnekler. Her rakamın hesabı yorumda; kod değişse de bu rakamlar değişmemeli.

ornek(['GELIR_VERGISI_TARIFESI', 'GVK-103', 'vergi.hesaplayici'], 'gelir vergisi 2026 ücret dışı tarife: 1.000.000 TL ve 6.000.000 TL', () => {
  // 190.000 × %15 = 28.500; (400.000 − 190.000) × %20 = 42.000; (1.000.000 − 400.000) × %27 = 162.000 → 232.500
  assert.equal(gelirVergisi(100_000_000n, 2026).vergi, 23_250_000n);
  // 1.000.000'a kadar 232.500; (5.300.000 − 1.000.000) × %35 = 1.505.000; (6.000.000 − 5.300.000) × %40 = 280.000 → 2.017.500
  const r = gelirVergisi(600_000_000n, 2026);
  assert.equal(r.vergi, 201_750_000n);
  assert.deepEqual(r.dilimler.map(d => [d.oran, d.vergi]), [[15, 2_850_000n], [20, 4_200_000n], [27, 16_200_000n], [35, 150_500_000n], [40, 28_000_000n]]);
  assert.equal(r.ortalamaOran, '33.63'); // 2.017.500 / 6.000.000 = %33,625 → yuvarlanınca 33,63 (eskiden kesiliyordu: 33,62)
});

ornek(['GELIR_VERGISI_TARIFESI', 'GVK-103'], 'gelir vergisi 2026 ücret tarifesi: 3. dilim 1.500.000 TL', () => {
  // 28.500 + 42.000 + (1.500.000 − 400.000) × %27 = 297.000 → 367.500
  assert.equal(gelirVergisi(150_000_000n, 2026, true).vergi, 36_750_000n);
  // Aynı matrah ücret dışında: 232.500 + 500.000 × %35 = 175.000 → 407.500
  assert.equal(gelirVergisi(150_000_000n, 2026).vergi, 40_750_000n);
});

ornek(['GELIR_VERGISI_TARIFESI', 'GVK-103'], 'gelir vergisi 2025 tarifesi geçmiş yıl için kendi dilimleriyle', () => {
  // 2025: 158.000 × %15 = 23.700; (330.000 − 158.000) × %20 = 34.400; (500.000 − 330.000) × %27 = 45.900 → 104.000
  assert.equal(gelirVergisi(50_000_000n, 2025).vergi, 10_400_000n);
  assert.equal(gelirVergisi(0n, 2026).vergi, 0n);
  assert.throws(() => gelirVergisi(-1n, 2026));
  assert.throws(() => gelirVergisi(100n, 2020), /geçerli kural yok/);
});

ornek(['KURUMLAR_VERGISI_ORANI', 'KVK', 'vergi.hesaplayici'], 'kurumlar vergisi %25', () => {
  // 1.234.567,89 × %25 = 308.641,9725 → 308.641,97
  assert.equal(kurumlarVergisi(123_456_789n, 2026), 30_864_197n);
  assert.equal(kurumlarVergisi(-500n, 2026), 0n);
});

ornek(['GVK-41', 'KVK', 'vergi.hesaplayici'], 'finansman gider kısıtlaması: yabancı kaynağın öz kaynağı aşan kısmı', () => {
  // Yabancı 1.000.000, öz 600.000 → aşan 400.000; gider 100.000 × 400/1000 = 40.000; %10 → 4.000 KKEG
  assert.deepEqual(finansmanGiderKisitlamasi({ yabanciKaynak: 100_000_000n, ozKaynak: 60_000_000n, finansmanGideri: 10_000_000n }), { asan: 40_000_000n, isabetEden: 4_000_000n, kkeg: 400_000n });
  assert.deepEqual(finansmanGiderKisitlamasi({ yabanciKaynak: 50_000_000n, ozKaynak: 60_000_000n, finansmanGideri: 10_000_000n }), { asan: 0n, isabetEden: 0n, kkeg: 0n });
});

ornek(['GECIKME_ZAMMI', 'AATUHK-51', 'vergi.hesaplayici'], 'gecikme zammı: iki tam ay %3,7', () => {
  // 10.000 TL, vade 26.01.2026, ödeme 26.03.2026: 2 ay × %3,7 = %7,4 → 740 TL
  const r = gecikmeZammi(1_000_000n, '2026-01-26', '2026-03-26');
  assert.equal(r.zam, 74_000n);
  assert.equal(r.gun, 59);
});

ornek(['GECIKME_ZAMMI', 'AATUHK-51'], 'gecikme zammı: oran ay içinde değişirse o ay eski oranla, kesir günler yeni oranla', () => {
  // 10.000 TL, vade 01.11.2026, ödeme 11.12.2026. 01.11-01.12 tam ay, ay başında %3,7 → 370,00.
  // 02.12-11.12 arası 10 gün, 27.11.2026'dan beri %3,2: 10.000 × %3,2 × 10/30 = 106,666… → toplam 476,666… → 476,67
  const r = gecikmeZammi(1_000_000n, '2026-11-01', '2026-12-11');
  assert.equal(r.zam, 47_667n);
  assert.deepEqual(r.parcalar.map(p => [p.oran, p.ay ?? 0, p.gun ?? 0]), [['3.7', 1, 0], ['3.2', 0, 10]]);
});

ornek(['GECIKME_ZAMMI', 'AATUHK-51'], 'gecikme zammı: 2024 dönemlerinde %3,5 → %4,5 geçişi', () => {
  // 1.000 TL, vade 15.04.2024, ödeme 15.06.2024.
  // 15.04-15.05 tam ay, ay başında %3,5 → 35,00; 15.05-15.06 tam ay, ay başında (15.05) hâlâ %3,5 → 35,00. Toplam 70,00
  assert.equal(gecikmeZammi(100_000n, '2024-04-15', '2024-06-15').zam, 7_000n);
  // 1.000 TL, vade 21.05.2024 (yeni oranın ilk günü), ödeme 21.07.2024: 2 × %4,5 → 90,00
  assert.equal(gecikmeZammi(100_000n, '2024-05-21', '2024-07-21').zam, 9_000n);
  // 1.000 TL, 13.11.2025'ten 13.12.2025'e: %3,7 → 37,00
  assert.equal(gecikmeZammi(100_000n, '2025-11-13', '2025-12-13').zam, 3_700n);
  // Süresinde ödemede zam yok
  assert.equal(gecikmeZammi(100_000n, '2026-01-26', '2026-01-26').zam, 0n);
});

ornek(['STOPAJ_ORANLARI', 'GVK-94', 'vergi.hesaplayici', 'stopaj'], 'işyeri kirası stopajı %20: brütten nete ve netten brüte', () => {
  // Brüt 10.000: stopaj 2.000, net 8.000
  assert.deepEqual(kiraBrutNet(1_000_000n, 'brutten-nete', '2026-03-01'), { brut: 1_000_000n, stopaj: 200_000n, net: 800_000n });
  // Net 8.000 → brüt 8.000 / 0,80 = 10.000
  assert.deepEqual(kiraBrutNet(800_000n, 'netten-brute', '2026-03-01'), { brut: 1_000_000n, stopaj: 200_000n, net: 800_000n });
  // Net 12.345,67 → brüt 15.432,0875 → 15.432,09; stopaj 3.086,42
  assert.deepEqual(kiraBrutNet(1_234_567n, 'netten-brute', '2026-03-01'), { brut: 1_543_209n, stopaj: 308_642n, net: 1_234_567n });
});
