import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm } from './yardim/ortam.ts';
import { geciciVergiTaslagi, geciciVergiKaydet, yillikBeyanTaslagi, asgariKurumlarVergisi } from '../src/vergi/beyanname.ts';
import type { Defter } from '../src/cekirdek/defter.ts';

const fis = (defter: Defter, tarih: string, borc: string, alacak: string, tutar: bigint) =>
  defter.kaydet({ tarih, aciklama: `${borc}/${alacak}`, satirlar: [{ hesap: borc, borc: tutar, alacak: 0n }, { hesap: alacak, borc: 0n, alacak: tutar }] }, mm);

ornek(['GECICI_VERGI', 'GVK-120', 'KVK', 'vergi.beyanname'], 'geçici vergi (kurum): iki çeyrek, KKEG ve müşterinin kestiği stopaj iki kez düşülmez', () => {
  const { depo, defter } = ortam();
  // Ç1: satış 100.000, gider 40.000, KKEG 5.000, müşteri stopajı 2.000 (193.02)
  fis(defter, '2026-02-10', '100', '600', 10_000_000n);
  fis(defter, '2026-03-01', '770', '100', 4_000_000n);
  fis(defter, '2026-03-02', '689', '100', 500_000n);
  fis(defter, '2026-03-20', '193.02', '120', 200_000n);
  const q1 = geciciVergiTaslagi(depo, 2026, 1);
  // Kâr 100.000 − 40.000 − 5.000 = 55.000; + KKEG 5.000 = 60.000 matrah; %25 = 15.000; − stopaj 2.000 = 13.000
  assert.deepEqual([q1.donemKari, q1.kkeg, q1.matrah, q1.hesaplanan, q1.odenecek], [5_500_000n, 500_000n, 6_000_000n, 1_500_000n, 1_300_000n]);
  geciciVergiKaydet(depo, q1, mm);
  // Ç2: ek satış 40.000. Kümülatif matrah 100.000; %25 = 25.000. Ödenmesi gereken toplam 25.000 − 2.000 stopaj = 23.000;
  // Ç1'de 13.000 ödendi → Ç2'de 10.000. (Önceki hesaplanan 15.000 ve kümülatif stopaj 2.000 birlikte düşülürse 8.000 çıkar, stopaj iki kez düşülmüş olur.)
  fis(defter, '2026-05-10', '100', '600', 4_000_000n);
  const q2 = geciciVergiTaslagi(depo, 2026, 2);
  assert.equal(q2.hesaplanan, 2_500_000n);
  assert.equal(q2.odenecek, 1_000_000n);
  assert.equal(q1.odenecek + q2.odenecek, 2_500_000n - 200_000n);
});

ornek(['GECICI_VERGI', 'GVK-120'], 'geçici vergi: stopaj bir çeyrekte vergiyi aşarsa artan kısım sonraki çeyrekte düşülür', () => {
  const { depo, defter } = ortam();
  // Ç1: kâr 10.000 → %25 = 2.500; stopaj 3.000 → ödenecek 0 (500 artan)
  fis(defter, '2026-01-10', '100', '600', 1_000_000n);
  fis(defter, '2026-02-10', '193.02', '120', 300_000n);
  const q1 = geciciVergiTaslagi(depo, 2026, 1);
  assert.equal(q1.odenecek, 0n);
  geciciVergiKaydet(depo, q1, mm);
  // Ç2: kümülatif kâr 50.000 → 12.500; toplam ödenmesi gereken 12.500 − 3.000 = 9.500; Ç1'de 0 ödendi → 9.500
  fis(defter, '2026-04-10', '100', '600', 4_000_000n);
  assert.equal(geciciVergiTaslagi(depo, 2026, 2).odenecek, 950_000n);
});

ornek(['GECICI_VERGI', 'GVK-120', 'GELIR_VERGISI_TARIFESI'], 'geçici vergi (şahıs): tarifenin ilk dilimi %15', () => {
  const { depo, defter } = ortam({ vergiNo: '10000000146', hukukiYapi: 'sahis', defterTuru: 'isletme', eDefter: false, eFatura: false } as any);
  fis(defter, '2026-02-10', '100', '600', 8_000_000n);
  // 80.000 × %15 = 12.000
  const q = geciciVergiTaslagi(depo, 2026, 1);
  assert.deepEqual([q.oran, q.hesaplanan], [15, 1_200_000n]);
});

ornek(['KURUMLAR_VERGISI_ORANI', 'ASGARI_KURUMLAR_VERGISI', 'KVK-32-C', 'asgari-kv', 'vergi.beyanname'], 'yıllık kurumlar vergisi: istisna, geçmiş zarar ve asgari kurumlar vergisi karşılaştırması', () => {
  const { depo, defter } = ortam({ iseBaslama: '2020-03-01' } as any);
  // Ticari kâr 1.000.000, KKEG 20.000 → ham 1.020.000
  fis(defter, '2026-06-10', '100', '600', 120_000_000n);
  fis(defter, '2026-07-10', '770', '100', 18_000_000n);
  fis(defter, '2026-07-11', '689', '100', 2_000_000n);
  // İştirak kazancı istisnası 600.000 (asgari matrahtan düşülebilir), geçmiş yıl zararı 300.000 (asgari matrahtan düşülmez)
  const t = yillikBeyanTaslagi(depo, 2026, { istisnaKalemleri: [{ kod: 'KVK-5/1-a', tutar: 60_000_000n }], gecmisZarar: 30_000_000n });
  // Normal: 1.020.000 − 600.000 − 300.000 = 120.000 × %25 = 30.000
  assert.equal(t.matrah, 12_000_000n);
  assert.equal(t.hesaplanan, 3_000_000n);
  // Asgari: 1.020.000 − 600.000 = 420.000 × %10 = 42.000 > 30.000 → tahakkuk 42.000
  assert.equal(t.asgari, 4_200_000n);
  assert.equal(t.tahakkukEden, 4_200_000n);
  assert.equal(t.odenecek, 4_200_000n);
});

ornek(['ASGARI_KURUMLAR_VERGISI', 'KVK-32-C', 'asgari-kv'], 'asgari kurumlar vergisi: listede olmayan istisna düşülmez, ilk üç yıl kapsam dışı, teşvik indirimi tavanı', () => {
  const { depo } = ortam({ iseBaslama: '2020-03-01' } as any);
  // Ham 1.000.000; listede olmayan 'DIGER' 200.000 düşülmez; Ar-Ge indirimi 100.000 düşülür → 900.000 × %10 = 90.000; teşvik 120.000 → en çok 90.000
  const a = asgariKurumlarVergisi(depo, 2026, 100_000_000n, [{ kod: 'DIGER', tutar: 20_000_000n }, { kod: '5746-3', tutar: 10_000_000n }], 12_000_000n);
  assert.deepEqual([a.matrah, a.dusulenIstisna, a.dusulmeyenIstisna, a.hesaplanan, a.tesvikIndirimi, a.vergi], [90_000_000n, 10_000_000n, 20_000_000n, 9_000_000n, 9_000_000n, 0n]);
  // 2024'te başlayan firma: 2024, 2025, 2026 kapsam dışı; 2027'de kapsamda
  const { depo: yeni } = ortam({ iseBaslama: '2024-05-01' } as any);
  assert.ok(asgariKurumlarVergisi(yeni, 2026, 100_000_000n, []).kapsamDisi);
  assert.equal(asgariKurumlarVergisi(yeni, 2027, 100_000_000n, []).vergi, 10_000_000n);
});

ornek(['GECICI_VERGI', 'vergi.beyanname'], 'yıllık beyanda ödenen geçici vergi ve stopaj ayrı ayrı, bir kez mahsup edilir', () => {
  const { depo, defter } = ortam({ iseBaslama: '2020-03-01' } as any);
  fis(defter, '2026-02-10', '100', '600', 10_000_000n);
  fis(defter, '2026-03-20', '193.02', '120', 200_000n);
  const q1 = geciciVergiTaslagi(depo, 2026, 1); // 100.000 × %25 = 25.000 − 2.000 = 23.000 ödendi
  geciciVergiKaydet(depo, q1, mm);
  // Yıl: kâr 100.000 → kurumlar vergisi 25.000; asgari 10.000. Ödenen geçici vergi 23.000 + stopaj 2.000 = 25.000 → ödenecek 0, iade 0
  const t = yillikBeyanTaslagi(depo, 2026);
  assert.equal(t.tahakkukEden, 2_500_000n);
  assert.equal(t.geciciVergiMahsubu, 2_300_000n);
  assert.equal(t.pesinVergiMahsubu, 200_000n);
  assert.equal(t.odenecek, 0n);
  assert.equal(t.iade, 0n);
  void mert;
});
