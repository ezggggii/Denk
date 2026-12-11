import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';
import { personelEkle, bordroKaydet, bordroOnizle } from '../src/bordro/bordro.ts';
import { muhtasarListesi } from '../src/vergi/muhtasar.ts';
import { vergiTakvimi, eDefterBeratSonGunu } from '../src/vergi/takvim.ts';

test('bütün ay ücretsiz izinli (gün 0) personel bordroyu kilitlemez; kimse ödenmiyorsa anlaşılır hata', () => {
  const { depo, defter } = ortam();
  const a = personelEkle(depo, { ad: 'Ali Usta', tckn: '10000000146', giris: '2026-01-01', brut: 5_000_000n }, mert);
  const b = personelEkle(depo, { ad: 'Veli Kalfa', tckn: '10000000078', giris: '2026-01-01', brut: 4_000_000n }, mert);
  const r = bordroKaydet(depo, defter, '2026-01', mm, { [b.kod]: { gun: 0 } });
  assert.equal(r.fis.satirlar.reduce((x, s) => x + s.borc - s.alacak, 0n), 0n);
  assert.equal(r.bordro.satirlar.length, 2);
  const m = muhtasarListesi(depo, '2026-01');
  assert.equal(m.satirlar.length, 1);
  assert.equal(m.satirlar[0]!.aliciAd, a.ad);
  assert.throws(() => bordroKaydet(depo, defter, '2026-02', mm, { [a.kod]: { gun: 0 }, [b.kod]: { gun: 0 } }), (e: unknown) => hata('PERSONEL')(e) && /ödenecek ücret yok/.test((e as Error).message));
  assert.equal(muhtasarListesi(depo, '2026-02').satirlar.length, 0);
});

test('ay içinde giren/çıkan personel çalıştığı gün kadar ücret alır; ekler gün verirse o geçerli', () => {
  const { depo } = ortam();
  const tam = personelEkle(depo, { ad: 'Ali Usta', tckn: '10000000146', giris: '2026-01-01', brut: 6_000_000n }, mert);
  const giren = personelEkle(depo, { ad: 'Veli Kalfa', tckn: '10000000078', giris: '2026-03-17', brut: 6_000_000n }, mert);
  const cikan = personelEkle(depo, { ad: 'Ayşe Usta', tckn: '10000000214', giris: '2026-01-01', cikis: '2026-03-10', brut: 6_000_000n }, mert);
  personelEkle(depo, { ad: 'Sonra Gelen', tckn: '10000000382', giris: '2026-04-01', brut: 6_000_000n }, mert);
  personelEkle(depo, { ad: 'Önce Giden', tckn: '10000000450', giris: '2026-01-01', cikis: '2026-02-28', brut: 6_000_000n }, mert);
  const o = bordroOnizle(depo, '2026-03');
  const brut = (kod: string) => o.satirlar.find(x => x.personel === kod)!.s.brut;
  assert.equal(o.satirlar.length, 3);
  assert.equal(brut(tam.kod), 6_000_000n); // 31 günlük ay tam: 30 gün
  assert.equal(brut(giren.kod), 3_000_000n); // 17-31 Mart: 15 gün
  assert.equal(brut(cikan.kod), 2_000_000n); // 1-10 Mart: 10 gün
  assert.equal(bordroOnizle(depo, '2026-03', { [giren.kod]: { gun: 20 } }).satirlar.find(x => x.personel === giren.kod)!.s.brut, 4_000_000n);
  // Şubat tam ay 30 gün sayılır
  assert.equal(bordroOnizle(depo, '2026-02').satirlar.find(x => x.personel === tam.kod)!.s.brut, 6_000_000n);
});

test('kollektif şirket gerçek kişi grubunda: kurumlar vergisi yok, e-Defter beratı gelir vergisi takvimiyle', () => {
  const kol = { defterTuru: 'bilanco' as const, hukukiYapi: 'kollektif' as const, eDefter: true };
  const t = vergiTakvimi(kol, 2026, false);
  assert.ok(!t.some(x => x.ad === 'Kurumlar vergisi beyannamesi'));
  assert.equal(eDefterBeratSonGunu({ hukukiYapi: 'kollektif' }, '2026-12').asilSonGun, '2027-04-10');
  assert.equal(eDefterBeratSonGunu({ hukukiYapi: 'kollektif' }, '2026-01').asilSonGun, '2026-05-10');
  // komandit değişmedi
  assert.equal(eDefterBeratSonGunu({ hukukiYapi: 'komandit' }, '2026-12').asilSonGun, '2027-05-14');
});
