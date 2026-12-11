import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { stokKartiAc, stokHareketiYaz, stokDurumu, miktarOku, miktarYaz, envanterYontemiYaz } from '../src/stok/stok.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

ornek(['stok.kart', 'VUK-274-275'], 'stok: ondalık miktar, ağırlıklı ortalama maliyet, eksi stok yok, kritik seviye', () => {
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

test('stok-fatura: alış stoğa girer, satış düşer, sürekli envanterde 621 yazılır, iptal tersine çevirir', async () => {
  const { satisFaturasiKes, alisFaturasiKaydet, faturaIptalEt, alisAnahtari } = await import('../src/belge/fatura.ts');
  const { cariAc } = await import('../src/kartlar/cari.ts');
  const { bakiyeleriCikar } = await import('../src/cekirdek/bakiyeler.ts');
  const simdi = new Date('2026-11-30T09:00:00Z');
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => simdi);
  envanterYontemiYaz(depo, 'surekli', mert);
  const k = stokKartiAc(depo, { ad: 'Defter', birim: 'C62', kdvOrani: 20n }, mert);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  const kalem = (fiyat: bigint, miktar: string, d = {}) => ({ aciklama: 'Defter', miktar, birim: 'C62', birimFiyat: fiyat, kdvOrani: 20n, stokKodu: k.kod, ...d });
  const a = alisFaturasiKaydet(depo, defter, { cariKodu: t.kod, no: 'KGT2026000000009', tarih: '2026-11-01', kalemler: [kalem(1000n, '10', { iskonto: '10' })] }, mert, simdi);
  assert.equal(a.fis.satirlar[0]!.hesap, '153');
  assert.deepEqual(stokDurumu(depo, k.kod), { miktar: miktarOku('10'), tutar: 9000n, ortalamaMaliyet: 900n });
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-11-02', kalemler: [kalem(2000n, '11')] }, mert, simdi), hata('STOK_EKSI'));
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-11-02', kalemler: [kalem(2000n, '1', { birim: 'KGM' })] }, mert, simdi), hata('BIRIM'));
  const s = satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-11-02', kalemler: [kalem(2000n, '3'), kalem(2000n, '1')] }, mert, simdi);
  assert.equal(s.fatura.stokHareketleri!.length, 1, 'aynı stok tek harekette toplanır');
  assert.equal(stokDurumu(depo, k.kod).miktar, miktarOku('6'));
  const maliyet = defter.fisler().find(f => f.satirlar.some(x => x.hesap === '621'))!;
  assert.equal(maliyet.satirlar[0]!.borc, 3600n);
  // alış iptali: mal satıldığı için 10 adedi geri çıkaramaz
  assert.throws(() => faturaIptalEt(depo, defter, alisAnahtari(a.fatura), '2026-11-03', 'yanlış', mert), hata('STOK_EKSI'));
  faturaIptalEt(depo, defter, s.fatura.no, '2026-11-03', 'müşteri vazgeçti', mert);
  assert.deepEqual(stokDurumu(depo, k.kod), { miktar: miktarOku('10'), tutar: 9000n, ortalamaMaliyet: 900n });
  const mz = bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31');
  assert.equal(mz.satirlar.find(x => x.hesap === '621')!.borcBakiye, 0n);
  faturaIptalEt(depo, defter, alisAnahtari(a.fatura), '2026-11-04', 'yanlış', mert);
  assert.equal(stokDurumu(depo, k.kod).miktar, 0n);
});
