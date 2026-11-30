import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { stokKartiAc, stokHareketiYaz, stokDurumu, miktarOku, miktarYaz, envanterYontemiYaz } from '../src/stok/stok.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

test('stok: ondalık miktar, ağırlıklı ortalama maliyet, eksi stok yok, kritik seviye', () => {
  const depo = new SqliteDepo(':memory:');
  assert.equal(miktarOku('2.5'), 25_000n);
  assert.equal(miktarYaz(25_000n), '2.5');
  const kahve = stokKartiAc(depo, { ad: 'Kahve çekirdeği', birim: 'KGM', kdvOrani: 10n, kritikSeviye: miktarOku('2') }, mert);
  assert.equal(kahve.kod, 'S00001');
  stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-01', tur: 'giris', miktar: miktarOku('10'), tutar: 100_000n, belge: 'A1' }, mert);
  stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-05', tur: 'giris', miktar: miktarOku('10'), tutar: 140_000n, belge: 'A2' }, mert);
  assert.equal(stokDurumu(depo, kahve.kod).ortalamaMaliyet, 12_000n);
  const c = stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-06', tur: 'cikis', miktar: miktarOku('18.5'), belge: 'NZA1' }, mert);
  assert.equal(c.hareket.tutar, 222_000n);
  assert.match(c.uyari!, /kritik seviyede: 1.5 KGM/);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-07', tur: 'cikis', miktar: miktarOku('2'), belge: 'X' }, mert), hata('STOK_EKSI'));
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-02', tur: 'cikis', miktar: miktarOku('5'), belge: 'X' }, mert), hata('STOK_EKSI'), 'geçmiş tarihli çıkış sonraki çıkışı eksiye düşürmesin');
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-07', tur: 'giris', miktar: 1n, belge: ' ' , tutar: 1n }, mert), hata('BELGE'));
});

test('stok: sürekli envanterde çıkış 621/153 maliyet fişi yazar; yöntem hareketten sonra değişmez', () => {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => new Date('2026-11-30T09:00:00Z'));
  envanterYontemiYaz(depo, 'surekli', mert);
  const k = stokKartiAc(depo, { ad: 'Defter', birim: 'C62', kdvOrani: 20n }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: miktarOku('4'), tutar: 4_000n, belge: 'A1' }, mert, defter);
  const r = stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'cikis', miktar: miktarOku('1'), belge: 'NZA1' }, mert, defter);
  assert.deepEqual(r.fis!.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['621', 1_000n, 0n], ['153', 0n, 1_000n]]);
  assert.throws(() => envanterYontemiYaz(depo, 'aralikli', mert), hata('YONTEM'));
});
