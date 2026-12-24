import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';
import { bordroHesapla, bordroOnizle, bordroKaydet, personelEkle, personeller, odenecekNet } from '../src/bordro/bordro.ts';

// Kullanıcı 24 Ara: bordroda engellilik derecesi, emekli (SGDP), BES, icra ve fazla mesai. 2026: engellilik aylık 12.000 / 7.000 /
// 3.000 TL (GVK 31, 332 GVGT); SGDP işçi %7,5, işveren %24,75; BES %3; fazla çalışma (FAZLA_MESAI) saat ücreti (brüt / 225) × 1,5.
// Brüt 60.000 TL, ocak-mart arası kümülatif yok: SGK işçi 8.400, işsizlik 600, GV matrahı 51.000, GV %15 = 7.650,
// asgari ücret istisnası 4.211,33 → GV 3.438,67; damga 455,40 − 250,70 = 204,70; net 47.356,63.
const T = '2026-03-31';

ornek(['BORDRO_EKLERI', 'BORDRO', 'GVK', 'genel.bordro'], 'engellilik indirimi: 1. derece 12.000 TL GV matrahından düşer (vergi 1.800 TL azalır)', () => {
  const n = bordroHesapla({ brut: 6_000_000n, tarih: T });
  assert.equal(n.gv, 343_867n);
  assert.equal(n.net, 4_735_663n);
  const e = bordroHesapla({ brut: 6_000_000n, tarih: T, engellilik: 1 });
  assert.equal(e.engellilikIndirimi, 1_200_000n);
  assert.equal(e.gvMatrahi, 3_900_000n);
  assert.equal(e.hesaplananGv, 585_000n);
  assert.equal(e.gv, 163_867n);
  assert.equal(e.net, 4_915_663n);
  assert.equal(e.yeniKumulatifMatrah, 3_900_000n, 'kümülatif matrah indirimden sonra');
  // 3. derece asgari ücrette: indirim düşer ama istisna zaten vergiyi sıfırlıyor
  assert.equal(bordroHesapla({ brut: 3_303_000n, tarih: T, engellilik: 3 }).gv, 0n);
});

ornek(['BORDRO_EKLERI', 'SGK-5510', 'genel.bordro'], 'emekli çalışan: SGDP işçi %7,5 işveren %24,75, işsizlik ve hazine indirimi yok', () => {
  const s = bordroHesapla({ brut: 6_000_000n, tarih: T, emekli: true });
  assert.equal(s.sgkIsci, 450_000n);
  assert.equal(s.issizlikIsci, 0n);
  assert.equal(s.gvMatrahi, 5_550_000n);
  assert.equal(s.gv, 832_500n - 421_133n);
  assert.equal(s.sgkIsveren, 1_485_000n);
  assert.equal(s.issizlikIsveren, 0n);
  assert.equal(s.hazineIndirimi, 0n);
  assert.equal(s.isverenMaliyeti, 7_485_000n);
  assert.equal(s.net, 6_000_000n - 450_000n - 411_367n - 20_470n);
});

ornek(['BORDRO_EKLERI', 'FAZLA_MESAI', 'genel.bordro'], 'fazla mesai, BES ve maaş haczi: tutarlar, fiş (335/336) ve icra borcunun azalması', () => {
  const { depo, defter } = ortam();
  const p = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2026-01-01', brut: 6_000_000n, sgkGiris: '2025-12-31', bes: true,
    icra: { daire: 'İstanbul 5. İcra', dosyaNo: '2026/123', kalan: 500_000n }, iban: 'TR330006100519786457841326' }, mert);
  assert.throws(() => personelEkle(depo, { ad: 'Ali Demir', tckn: '12345678950', giris: '2026-01-01', brut: 6_000_000n, iban: 'TR11' }, mert), hata('ALAN'));
  assert.throws(() => personelEkle(depo, { ad: 'Ali Demir', tckn: '12345678950', giris: '2026-01-01', brut: 6_000_000n, icra: { daire: 'X', dosyaNo: '1', kalan: 1n, oran: 40 } }, mert), hata('ALAN'));
  // 10 saat fazla mesai: 60.000 / 225 × 1,5 × 10 = 4.000,00 TL brüte eklenir
  const o = bordroOnizle(depo, '2026-03', { [p.kod]: { fazlaMesai: { fazlaCalismaSaat: 10 } } });
  const r = o.satirlar[0]!;
  assert.equal(r.fazlaMesai?.tutar, 400_000n);
  assert.equal(r.s.brut, 6_400_000n);
  // BES: prime esas kazanç 64.000 × %3 = 1.920; icra kalan 5.000 (net çeyreği daha büyük) → 5.000
  assert.equal(r.bes, 192_000n);
  assert.equal(r.icra, 500_000n);
  // BES ve icra olmadan (fazla mesaisiz) kaydet: 335 = 47.356,63 − 1.800 − 5.000
  const { fis, bordro } = bordroKaydet(depo, defter, '2026-03', mm);
  const k = bordro.satirlar[0]!;
  assert.equal(k.bes, 180_000n);
  assert.equal(odenecekNet(k), 4_735_663n - 180_000n - 500_000n);
  assert.equal(fis.satirlar.find(x => x.hesap === '335')!.alacak, 4_055_663n);
  assert.deepEqual(fis.satirlar.filter(x => x.hesap === '336').map(x => x.alacak), [180_000n, 500_000n]);
  assert.equal(personeller(depo)[0]!.icra!.kalan, 0n, 'icra borcu kapandı');
  assert.equal(bordroOnizle(depo, '2026-04').satirlar[0]!.icra, undefined);
});

ornek(['BORDRO_EKLERI', 'GELIR_VERGISI_TARIFESI', 'genel.bordro'], 'yıl içinde geçiş: eski programdan devreden kümülatif matrah 2. dilimi doğru başlatır', () => {
  const { depo } = ortam();
  const p = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2025-05-01', brut: 6_000_000n, kumulatifDevir: { donem: '2026-02', matrah: 18_000_000n } }, mert);
  const r = bordroOnizle(depo, '2026-03').satirlar.find(x => x.personel === p.kod)!;
  // 180.000 + 51.000 = 231.000: 10.000 × %15 + 41.000 × %20 = 9.700; asgari istisnası (iki ay devir + mart, hep %15) 4.211,33
  assert.equal(r.s.hesaplananGv, 970_000n);
  assert.equal(r.s.gv, 970_000n - 421_133n);
  assert.equal(r.s.yeniKumulatifMatrah, 23_100_000n);
  assert.equal(r.s.yeniKumulatifAsgariMatrah, 3n * 2_807_550n);
});
