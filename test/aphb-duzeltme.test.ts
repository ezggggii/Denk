import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';
import { personelEkle, bordroKaydet } from '../src/bordro/bordro.ts';
import { sgkDuzeltmeHazirla } from '../src/bordro/aphbDuzeltme.ts';
import { muhsgkHazirla } from '../src/vergi/muhsgk.ts';

// Ek ve iptal APHB (5510 md. 86, 102/1-m). 2026: asgari brüt 33.030 TL; prim işçi %14 + %1, işveren %21,75 + %2 − 2 puan
// Hazine indirimi = %21,75. Mart 2026 beyannamesinin son günü 26.04.2026 pazar → 27.04.2026.

function kur(ek = 0) {
  const o = ortam({ telefon: '0216 555 12 34', sgkSicil: '25123010101234560340155000' });
  const a = personelEkle(o.depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2020-03-01', brut: 4_000_000n }, mert);
  const b = personelEkle(o.depo, { ad: 'Ali Rıza Demir', tckn: '12345678950', giris: '2025-01-15', brut: 3_303_000n }, mert);
  const digerleri = Array.from({ length: ek }, (_, i) => personelEkle(o.depo, { ad: `Kişi ${i} Deneme`, tckn: tckn(200000000 + i), giris: '2025-01-15', brut: 3_303_000n }, mert));
  bordroKaydet(o.depo, o.defter, '2026-03', mm);
  return { ...o, a, b, digerleri };
}

/** Geçerli T.C. kimlik numarası üretir (ilk 9 haneden kontrol haneleri). */
function tckn(dokuz: number): string {
  const d = String(dokuz).split('').map(Number);
  const tek = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!, cift = d[1]! + d[3]! + d[5]! + d[7]!;
  const h10 = ((tek * 7 - cift) % 10 + 10) % 10;
  const h11 = (d.reduce((t, x) => t + x, 0) + h10) % 10;
  return d.join('') + h10 + h11;
}

ornek(['bordro.sgk-duzeltme', 'sgk-ek-iptal', 'SGK-5510-102', 'MUHSGK'], 'süresinde ek bildirim düzeltme muhtasarına girer, azalış iptal satırı olur', () => {
  const { depo, a, b } = kur();
  // Ayşe'ye Mart'ta 5.000 TL prim unutulmuş, 15.04'te fark ediliyor (süre içinde): EK, gün 0, prim 5.000, tahakkuk A
  const d = sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: a.kod, primIkramiye: 500_000n }], '2026-04-15');
  assert.deepEqual([d.kanal, d.sonGun], ['muhsgk-duzeltme', '2026-04-27']);
  assert.deepEqual(d.satirlar.map(s => [s.mahiyet, s.gun, s.hakEdilenUcret, s.primIkramiye, s.tahakkukNedeni]), [['E', 0, 0n, 500_000n, 'A']]);
  // Prim farkı: işçi 5.000 × %15 = 750,00; işveren 5.000 × %21,75 = 1.087,50. Süresinde: ceza yok
  assert.deepEqual([d.matrahFarki, d.primFarki.isci, d.primFarki.isveren, d.ceza], [500_000n, 75_000n, 108_750n, undefined]);
  // Düzeltme muhtasarında asıl iki satırın ardından ek satırı; vergi alanları sıfır
  const x = muhsgkHazirla(depo, '2026-03', { sgkDuzeltme: d }).xml;
  assert.equal((x.match(/<sgkCalisanBilgisi>/g) ?? []).length, 3);
  assert.match(x, /<belgeMahiyet>E<\/belgeMahiyet>.*?<gun>0<\/gun><hakEdilenUcret>0[.,]00<\/hakEdilenUcret><primIkramiye>5000[.,]00<\/primIkramiye>.*?<tahakkukNeden>A<\/tahakkukNeden><hizmetAy>3<\/hizmetAy><hizmetYil>2026<\/hizmetYil>.*?<gvKesinti>0[.,]00<\/gvKesinti>/s);

  // Ali 30 gün bildirilmiş, 2 gün devamsızlık (kod 15) var: doğru 28 gün, 33.030 × 28/30 = 30.828,00. 01.06'da (süre dışı):
  // İPTAL 2 gün, 2.202,00 TL; tahakkuk B; e-Bildirge'den. Fark işçi −330,30, işveren −2.202 × %21,75 = −478,935 → −478,94
  const i = sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: b.kod, gun: 28, hakEdilenUcret: 3_082_800n, eksikGunNedeni: '15' }], '2026-06-01');
  assert.deepEqual(i.satirlar.map(s => [s.mahiyet, s.gun, s.hakEdilenUcret, s.eksikGunSayisi, s.eksikGunNedeni, s.tahakkukNedeni]), [['I', 2, 220_200n, 2, '15', 'B']]);
  assert.deepEqual([i.kanal, i.matrahFarki, i.primFarki.isci, i.primFarki.isveren, i.ceza], ['e-bildirge', -220_200n, -33_030n, -47_894n, undefined]);
  // Süresi geçmiş ayın satırı muhtasara eklenemez
  assert.throws(() => muhsgkHazirla(depo, '2026-03', { sgkDuzeltme: i }), hata('SURE'));
  assert.throws(() => muhsgkHazirla(depo, '2026-04', { sgkDuzeltme: d }), hata('DONEM'));
});

ornek(['bordro.sgk-duzeltme', 'SGK_APHB_CEZA', 'sgk-ek-iptal'], 'karışık değişiklikte tam iptal + tam ek, kanun değişikliğinde D, süre dışı ekte idari para cezası', () => {
  const { depo, a, b } = kur();
  // Ayşe: gün 30 → 29 ama ücret 40.000 → 41.000 (biri azalıp biri artıyor): eskinin tamamı İPTAL, yenisinin tamamı EK
  const k = sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: a.kod, gun: 29, hakEdilenUcret: 4_100_000n, eksikGunNedeni: '13' }], '2026-04-20');
  assert.deepEqual(k.satirlar.map(s => [s.mahiyet, s.gun, s.hakEdilenUcret, s.eksikGunSayisi ?? 0, s.tahakkukNedeni]),
    [['I', 30, 4_000_000n, 0, 'A'], ['E', 29, 4_100_000n, 1, 'A']]);
  assert.equal(k.matrahFarki, 100_000n);
  // Ali: kanun 05510 → 06111 (geriye dönük teşvik): tamamı iptal + tamamı ek, tahakkuk nedeni D, uyarı
  const t = sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: b.kod, kanun: '06111' }], '2026-04-20');
  assert.deepEqual(t.satirlar.map(s => [s.mahiyet, s.kanun, s.gun, s.hakEdilenUcret, s.tahakkukNedeni]), [['I', '05510', 30, 3_303_000n, 'D'], ['E', '06111', 30, 3_303_000n, 'D']]);
  assert.equal(t.matrahFarki, 0n);
  assert.match(t.uyarilar.join(' '), /06111 teşviki geriye dönük/);

  // Süre dışı (01.06) iki kişiye ek: ceza 2 × 33.030 / 8 = 8.257,50 TL; peşin 15 günde dörtte üçü 6.193,125 → 6.193,13
  const c = sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: a.kod, primIkramiye: 500_000n }, { personel: b.kod, primIkramiye: 100_000n }], '2026-06-01');
  assert.deepEqual(c.ceza, { tutar: 825_750n, pesin: 619_313n, sigortali: 2 });
  assert.deepEqual([c.primFarki.isci, c.primFarki.isveren], [90_000n, 130_500n]);
  // Hatalar
  assert.throws(() => sgkDuzeltmeHazirla(depo, '2026-02', [{ personel: a.kod, gun: 29 }], '2026-04-20'), hata('BORDRO'));
  assert.throws(() => sgkDuzeltmeHazirla(depo, '2026-03', [], '2026-04-20'), hata('ALAN'));
  assert.throws(() => sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: a.kod, gun: 31 }], '2026-04-20'), hata('GUN'));
  assert.throws(() => sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: a.kod, gun: 29 }, { personel: a.kod, gun: 28 }], '2026-04-20'), hata('MUKERRER'));
  assert.match(sgkDuzeltmeHazirla(depo, '2026-03', [{ personel: a.kod, gun: 30 }], '2026-04-20').uyarilar.join(' '), /değişiklik yok/);
});

ornek(['SGK_APHB_CEZA', 'SGK-5510-102'], 'süre dışı ek bildirim cezası işyeri başına iki asgari ücreti geçmez', () => {
  // 18 sigortalıya ek: 18 × 33.030 / 8 = 74.317,50 > 2 × 33.030 = 66.060 → 66.060,00; peşin 49.545,00
  const { depo, a, b, digerleri } = kur(16);
  const istek = [a, b, ...digerleri].map(p => ({ personel: p.kod, primIkramiye: 10_000n }));
  const c = sgkDuzeltmeHazirla(depo, '2026-03', istek, '2026-06-01');
  assert.deepEqual(c.ceza, { tutar: 6_606_000n, pesin: 4_954_500n, sigortali: 18 });
});
