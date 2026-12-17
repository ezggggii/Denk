import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, calisan, hata } from './yardim/ortam.ts';
import { personelEkle, personelCikis, bordroOnizle } from '../src/bordro/bordro.ts';
import { hizmetSuresi, tazminatHesapla, tazminatKaydet, kidemKarsiligi, fazlaMesaiTutari } from '../src/bordro/tazminat.ts';

// Kıdem ve ihbar tazminatı, fazla mesai (bordro.tazminat). Rakamlar elle hesaplandı.

ornek(['bordro.tazminat', 'kidem-tazminati', 'ihbar-suresi', 'KIDEM_TAVANI', 'IHBAR_SURELERI', 'IS-1475-14', 'IS-4857-17', 'GVK-25'], 'kıdem tavanla, ihbar 8 hafta; damga ve gelir vergisi', () => {
  const { depo, defter } = ortam();
  const p0 = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2019-03-15', brut: 8_000_000n }, mert);
  // 15.03.2019 - 30.09.2026 (iki gün dahil): 7 yıl 6 ay 16 gün
  assert.deepEqual(hizmetSuresi('2019-03-15', '2026-09-30'), { yil: 7, ay: 6, gun: 16, toplamAy: 90 });
  assert.deepEqual(hizmetSuresi('2025-01-01', '2025-12-31'), { yil: 1, ay: 0, gun: 0, toplamAy: 12 });
  assert.throws(() => tazminatHesapla(p0, { giydirilmisBrut: 8_000_000n }), hata('CIKIS'));
  const p = personelCikis(depo, p0.kod, '2026-09-30', '4', mert);
  const r = tazminatHesapla(p, { giydirilmisBrut: 8_000_000n });
  // Kıdem: 80.000 > tavan 73.729,87 (1.7.2026'dan). 73.729,87 × 7 = 516.109,09; × 6/12 = 36.864,94; × 16/365 = 3.231,99
  // toplam 556.206,02; damga binde 7,59 = 4.221,60; net 551.984,42
  assert.deepEqual([r.kidem.hak, r.kidem.tavanUygulandi, r.kidem.brut, r.kidem.damga, r.kidem.net], [true, true, 55_620_602n, 422_160n, 55_198_442n]);
  // İhbar: 90 ay > 36 ay → 8 hafta = 56 gün; 80.000 / 30 × 56 = 149.333,33; GV %15 = 22.400,00; damga 1.133,44; net 125.799,89
  assert.deepEqual([r.ihbar.hafta, r.ihbar.brut, r.ihbar.gelirVergisi, r.ihbar.damga, r.ihbar.net], [8, 14_933_333n, 2_240_000n, 113_344n, 12_579_989n]);
  assert.equal(r.toplamNet, 67_778_431n);
  // Bildirim süresi verildiyse ihbar yok
  assert.equal(tazminatHesapla(p, { giydirilmisBrut: 8_000_000n, bildirimVerildi: true }).ihbar.brut, 0n);

  assert.throws(() => tazminatKaydet(depo, defter, p, { giydirilmisBrut: 8_000_000n, tarih: '2026-09-30' }, calisan), hata('YETKI'));
  const { fis } = tazminatKaydet(depo, defter, p, { giydirilmisBrut: 8_000_000n, tarih: '2026-09-30' }, mm);
  assert.deepEqual(fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [
    ['770', 55_620_602n, 0n], ['770', 14_933_333n, 0n], ['335', 0n, 67_778_431n], ['360', 0n, 2_240_000n], ['360', 0n, 535_504n],
  ]);
});

ornek(['bordro.tazminat', 'IHBAR_SURELERI', 'KIDEM_TAVANI'], 'istifada kıdem ve ihbar yok, bir yıldan az çalışmada kıdem yok, ihbar dilimleri', () => {
  const { depo } = ortam();
  const ist = personelCikis(depo, personelEkle(depo, { ad: 'Ali Demir', tckn: '12345678950', giris: '2020-01-01', brut: 4_000_000n }, mert).kod, '2026-03-31', '3', mert);
  const r1 = tazminatHesapla(ist, { giydirilmisBrut: 4_000_000n });
  assert.deepEqual([r1.kidem.brut, r1.ihbar.brut], [0n, 0n]);
  assert.match(r1.uyarilar.join(' '), /işverene ihbar tazminatı borçlanır/);
  // 01.10.2025 - 31.03.2026: 6 ay → kıdem yok (1 yıldan az), ihbar 4 hafta (6 aydan az değil): 40.000 / 30 × 28 = 37.333,33
  const kisa = personelCikis(depo, personelEkle(depo, { ad: 'Can Ak', tckn: '10000000078', giris: '2025-10-01', brut: 4_000_000n }, mert).kod, '2026-03-31', '4', mert);
  const r2 = tazminatHesapla(kisa, { giydirilmisBrut: 4_000_000n });
  assert.deepEqual([r2.kidem.hak, r2.kidem.brut, r2.ihbar.hafta, r2.ihbar.brut], [false, 0n, 4, 3_733_333n]);
  // 5 ay → 2 hafta: 40.000 / 30 × 14 = 18.666,67
  const cokKisa = { ad: 'X', giris: '2025-11-01', cikis: '2026-03-31', cikisNedeni: '4' };
  assert.equal(tazminatHesapla(cokKisa, { giydirilmisBrut: 4_000_000n }).ihbar.brut, 1_866_667n);
  // Ocak-Haziran 2026 tavanı 64.948,77: 3 tam yıl, ücret 70.000 → 64.948,77 × 3 = 194.846,31
  const ilk = { ad: 'Y', giris: '2023-03-01', cikis: '2026-02-28', cikisNedeni: '8' };
  assert.deepEqual([tazminatHesapla(ilk, { giydirilmisBrut: 7_000_000n }).kidem.brut], [19_484_631n]);
  // Kıdem karşılığı: Ayşe 31.12.2026'da (giriş 01.01.2025, 40.000 TL): 2 yıl → 80.000
  const k = kidemKarsiligi([{ kod: 'P1', ad: 'Z', tckn: '', giris: '2025-01-01', brut: 4_000_000n }], '2026-12-31');
  assert.equal(k.toplam, 8_000_000n);
});

ornek(['bordro.tazminat', 'fazla-calisma', 'FAZLA_MESAI', 'IS-4857-41', 'genel.bordro'], 'fazla mesai %50, fazla süre %25, genel tatil bir gün; bordroya ek ödeme olarak girer', () => {
  // Brüt 45.000 → saat 45.000 / 225 = 200 TL; 10 saat × 300 = 3.000; 4 saat × 250 = 1.000; 1 genel tatil günü 45.000 / 30 = 1.500
  const f = fazlaMesaiTutari(4_500_000n, '2026-05-31', { fazlaCalismaSaat: 10, fazlaSureSaat: 4, genelTatilGunu: 1 });
  assert.deepEqual([f.saatUcreti, f.fazlaCalisma, f.fazlaSure, f.genelTatil, f.toplam], [20_000n, 300_000n, 100_000n, 150_000n, 550_000n]);
  assert.match(fazlaMesaiTutari(4_500_000n, '2026-05-31', { fazlaCalismaSaat: 20, yilIcindeOnceki: 260 }).uyarilar.join(' '), /280 saat; yasal sınır 270/);
  assert.throws(() => fazlaMesaiTutari(4_500_000n, '2026-05-31', { fazlaCalismaSaat: -1 }), hata('SAAT'));
  const { depo } = ortam();
  const p = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2024-01-01', brut: 4_500_000n }, mert);
  const on = bordroOnizle(depo, '2026-05', { [p.kod]: { fazlaMesai: { fazlaCalismaSaat: 10, fazlaSureSaat: 4, genelTatilGunu: 1 } } });
  const s = on.satirlar[0]!;
  assert.deepEqual([s.prim, s.s.brut, s.fazlaMesai], [550_000n, 5_050_000n, { saat: 14, tutar: 550_000n }]);
});
