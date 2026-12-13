import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { bordroHesapla, nettenBrute } from '../src/bordro/bordro.ts';

// 2026 parametreleri: asgari brüt 33.030; SGK işçi %14, işsizlik işçi %1; işveren SGK %21,75, işsizlik %2;
// hazine indirimi 2 puan (imalat 5); damga binde 7,59; tavan 9 kat = 297.270; ücret tarifesi 190.000 / 400.000 / 1.500.000 / 5.300.000.

const T = '2026-03-31';

ornek(['BORDRO', 'GELIR_VERGISI_TARIFESI', 'SGK-5510', 'genel.bordro', 'DAMGA'], 'asgari ücret 2026: net 28.075,50, vergi yok, işveren maliyeti 40.214,03', () => {
  const s = bordroHesapla({ brut: 3_303_000n, tarih: T });
  // SGK işçi 33.030 × %14 = 4.624,20; işsizlik %1 = 330,30
  assert.equal(s.sgkIsci, 462_420n);
  assert.equal(s.issizlikIsci, 33_030n);
  // GV matrahı 33.030 − 4.954,50 = 28.075,50; vergi %15 = 4.211,325 → 4.211,33; asgari ücret istisnası aynı tutar → 0
  assert.equal(s.gvMatrahi, 2_807_550n);
  assert.equal(s.hesaplananGv, 421_133n);
  assert.equal(s.gv, 0n);
  // Damga 33.030 × binde 7,59 = 250,6977 → 250,70; istisna aynı → 0
  assert.equal(s.hesaplananDamga, 25_070n);
  assert.equal(s.damga, 0n);
  assert.equal(s.net, 2_807_550n);
  // İşveren: SGK %21,75 = 7.184,025 → 7.184,03; işsizlik %2 = 660,60; hazine indirimi 2 puan = 660,60
  // Maliyet 33.030 + 7.184,03 + 660,60 − 660,60 = 40.214,03
  assert.equal(s.sgkIsveren, 718_403n);
  assert.equal(s.issizlikIsveren, 66_060n);
  assert.equal(s.hazineIndirimi, 66_060n);
  assert.equal(s.isverenMaliyeti, 4_021_403n);
});

ornek(['BORDRO', 'GELIR_VERGISI_TARIFESI', 'genel.bordro'], 'kümülatif matrah 2. dilime geçerken: 100.000 TL brüt, 7. ay', () => {
  // Önceki 6 ayın kümülatif GV matrahı 180.000; asgari ücret kümülatifi 6 × 28.075,50 = 168.453
  const s = bordroHesapla({ brut: 10_000_000n, tarih: '2026-07-31', kumulatifMatrah: 18_000_000n, kumulatifAsgariMatrah: 16_845_300n });
  // SGK 14.000, işsizlik 1.000 → GV matrahı 85.000; kümülatif 180.000 → 265.000
  // Vergi: (190.000 − 180.000) × %15 = 1.500 + (265.000 − 190.000) × %20 = 15.000 → 16.500
  assert.equal(s.hesaplananGv, 1_650_000n);
  // Asgari istisna: 168.453 → 196.528,50; (190.000 − 168.453) × %15 = 3.232,05 + 6.528,50 × %20 = 1.305,70 → 4.537,75
  assert.equal(s.asgariGvIstisnasi, 453_775n);
  assert.equal(s.gv, 1_196_225n);
  // Damga 100.000 × binde 7,59 = 759,00 − 250,70 = 508,30
  assert.equal(s.damga, 50_830n);
  // Net 100.000 − 14.000 − 1.000 − 11.962,25 − 508,30 = 72.529,45
  assert.equal(s.net, 7_252_945n);
  assert.equal(s.yeniKumulatifMatrah, 26_500_000n);
  assert.equal(s.yeniKumulatifAsgariMatrah, 19_652_850n);
  // İşveren: 21.750 + 2.000 − 2.000 → maliyet 121.750
  assert.equal(s.isverenMaliyeti, 12_175_000n);
});

ornek(['BORDRO', 'genel.bordro', 'SGK-5510'], 'SGK tavanı: 400.000 TL brütte prim 297.270 üzerinden', () => {
  const s = bordroHesapla({ brut: 40_000_000n, tarih: T });
  assert.equal(s.sgkMatrahi, 29_727_000n);
  // SGK 297.270 × %14 = 41.617,80; işsizlik 2.972,70 → GV matrahı 400.000 − 44.590,50 = 355.409,50
  assert.equal(s.sgkIsci, 4_161_780n);
  assert.equal(s.issizlikIsci, 297_270n);
  // GV: 190.000 × %15 = 28.500 + 165.409,50 × %20 = 33.081,90 → 61.581,90; istisna 4.211,33 → 57.370,57
  assert.equal(s.gv, 5_737_057n);
  // Damga 400.000 × binde 7,59 = 3.036,00 − 250,70 = 2.785,30
  assert.equal(s.damga, 278_530n);
  // Net 400.000 − 44.590,50 − 57.370,57 − 2.785,30 = 295.253,63
  assert.equal(s.net, 29_525_363n);
  assert.ok(s.notlar.some(n => n.includes('tavan')));
});

ornek(['BORDRO', 'genel.bordro'], 'eksik gün (15 gün); nakit yemek bedelinde GV ve SGK istisnaları ayrı', () => {
  // 15 gün: brüt 16.515; SGK 2.312,10; işsizlik 165,15 → net 14.037,75; istisna da 15 güne göre, vergi 0
  const y = bordroHesapla({ brut: 3_303_000n, gun: 15, tarih: T });
  assert.equal(y.brut, 1_651_500n);
  assert.equal(y.net, 1_403_775n);
  assert.equal(y.gv + y.damga, 0n);
  // Haziran (17.04.2026 sonrası), 30 gün, nakit yemek 10.000: GV ve SGK istisnası ikisi de 30 × 300 = 9.000; aşan 1.000 → brüt 34.030
  const z = bordroHesapla({ brut: 3_303_000n, yemekNakit: 1_000_000n, tarih: '2026-06-30' });
  assert.equal(z.brut, 3_403_000n);
  assert.equal(z.sgkMatrahi, 3_403_000n);
  // Fazla 1.000 için: SGK %15 = 150 → GV matrahı farkı 850 × %15 = 127,50; damga 1.000 × binde 7,59 = 7,59
  assert.equal(z.gv, 12_750n);
  assert.equal(z.damga, 759n);
  // Mart (16.04.2026 öncesi): SGK istisnası günlük 158 → 4.740; prime eklenen 5.260, SGK matrahı 38.290. GV istisnası 300 → brüt 34.030
  const m = bordroHesapla({ brut: 3_303_000n, yemekNakit: 1_000_000n, tarih: T });
  assert.equal(m.brut, 3_403_000n);
  assert.equal(m.sgkMatrahi, 3_829_000n);
  // SGK 38.290 × %14 = 5.360,60; işsizlik 382,90 → GV matrahı 34.030 − 5.743,50 = 28.286,50; %15 = 4.242,975 → 4.242,98; − 4.211,33 = 31,65
  assert.equal(m.gv, 3_165n);
  // Damga 34.030 × binde 7,59 = 258,29 − 250,70 = 7,59; net 34.030 − 5.743,50 − 31,65 − 7,59 = 28.247,26
  assert.equal(m.damga, 759n);
  assert.equal(m.net, 2_824_726n);
  assert.throws(() => bordroHesapla({ brut: 3_303_000n, gun: 31, tarih: T }));
});

ornek(['BORDRO', 'genel.bordro'], 'imalatta hazine indirimi 5 puan', () => {
  // 33.030 × %5 = 1.651,50; maliyet 33.030 + 7.184,03 + 660,60 − 1.651,50 = 39.223,13
  const s = bordroHesapla({ brut: 3_303_000n, imalat: true, tarih: T });
  assert.equal(s.hazineIndirimi, 165_150n);
  assert.equal(s.isverenMaliyeti, 3_922_313n);
});

ornek(['BORDRO', 'genel.bordro'], 'netten brüte: net 72.529,45 isteyen 7. ay brütü 100.000', () => {
  assert.equal(nettenBrute(7_252_945n, { tarih: '2026-07-31', kumulatifMatrah: 18_000_000n, kumulatifAsgariMatrah: 16_845_300n }), 10_000_000n);
  assert.equal(nettenBrute(2_807_550n, { tarih: T }), 3_303_000n);
});
