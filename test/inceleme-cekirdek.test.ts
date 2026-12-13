import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi } from '../src/cekirdek/defter.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { KuralTablosu } from '../src/cekirdek/kurallar.ts';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';

const fis = (tarih: string, b = '120.0001') => ({ tarih, aciklama: 'Satış', satirlar: [{ hesap: b, borc: 1000n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 1000n }] });

test('takvimde olmayan gün reddedilir', () => {
  const d = new Defter();
  for (const t of ['2026-02-30', '2026-04-31', '2025-02-29', '2026-13-01', '2026-00-10']) assert.throws(() => d.kaydet(fis(t), mert), hata('TARIH'), t);
  d.kaydet(fis('2024-02-29'), mert);
  d.kaydet(fis('2026-12-31'), mert);
});

test('dönem kilidinde geçersiz ay reddedilir', () => {
  const d = new Defter();
  assert.throws(() => d.donemKilitle('2026-13', mm, 'x'), hata('DONEM'));
  assert.throws(() => d.donemKilitle('2026-00', mm, 'x'), hata('DONEM'));
  d.donemKilitle('2026-12', mm, 'yıl sonu');
});

test('ters kayıt asıl fişten önceye tarihlenemez', () => {
  const d = new Defter();
  const f = d.kaydet(fis('2026-11-20'), mert);
  assert.throws(() => d.tersKayit(f.yevmiyeNo, '2026-11-19', 'yanlış', mert), hata('TARIH'));
  assert.equal(d.fisler().length, 1);
  d.tersKayit(f.yevmiyeNo, '2026-11-20', 'yanlış', mert);
});

test('beratı alınmış dönem açılamaz', () => {
  const { depo, defter } = ortam();
  defter.donemKilitle('2026-10', mm, 'berat');
  defter.donemKilitle('2026-09', mm, 'imza');
  depo.kartYaz('edefter', '2026-10', { donem: '2026-10', durum: 'berat-alindi' });
  depo.kartYaz('edefter', '2026-09', { donem: '2026-09', durum: 'imzalandi' });
  assert.throws(() => defter.donemAc('2026-10', mm, 'düzeltme'), hata('BERAT'));
  assert.ok(depo.kilitliDonemler().has('2026-10'));
  defter.donemAc('2026-09', mm, 'düzeltme');
  assert.ok(!depo.kilitliDonemler().has('2026-09'));
});

test('alt hesap düzeyinde kodlar bölüm ortasından kesilmez', () => {
  const d = new Defter();
  d.kaydet(fis('2026-11-01', '120.0001'), mert);
  d.kaydet(fis('2026-11-02', '120.0002'), mert);
  d.kaydet(fis('2026-11-03', '120.01.001'), mert);
  const hesaplar = (n: number) => bakiyeleriCikar(d.fisler(), '2026-11-01', '2026-11-30', n).satirlar.map(s => s.hesap);
  assert.deepEqual(hesaplar(6), ['120.0001', '120.0002', '120.01', '600']);
  assert.deepEqual(hesaplar(3), ['120', '600']);
  assert.deepEqual(hesaplar(20), ['120.0001', '120.0002', '120.01.001', '600']);
  assert.deepEqual(hesaplar(99), hesaplar(20));
});

test('geçerli kuralı olmayan tarih DefterHatasi(KURAL) verir', () => {
  const t = new KuralTablosu('Deneme', [{ baslangic: '2026-01-01', deger: 1, kaynak: 'x', dogrulandi: false }]);
  assert.throws(() => t.gecerli('2025-12-31'), (e: unknown) => e instanceof DefterHatasi && e.kod === 'KURAL' && /geçerli kural yok/.test((e as Error).message));
});
