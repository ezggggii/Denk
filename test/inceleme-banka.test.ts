import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { nakitHesapAc, nakitHareketiKaydet, nakitBakiyesi } from '../src/kartlar/nakit.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { virmanYap } from '../src/banka/virman.ts';
import { evrakGir, evrakDurumu } from '../src/banka/cekSenet.ts';
import { posTanimla, firmaKartiTanimla, kartHarcamasi, kartEkstreOdemesi } from '../src/banka/krediKarti.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';

const IBAN1 = 'TR330006100519786457841326', IBAN2 = 'TR320010009999901234567890';

test('çek/senet ödemesi ve kart ekstresi kasayı eksiye düşüremez; dövizli hesap kabul edilmez', () => {
  const { depo, defter } = ortam();
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Kasa' }, mert, simdi);
  const usd = nakitHesapAc(depo, { tur: 'banka', ad: 'USD', iban: IBAN2, paraBirimi: 'USD' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Tedarikçi', vergiNo: '4567890128' }, mert, simdi);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const v = evrakGir(depo, defter, { tur: 'borc-senedi', seriNo: 'B1', cariKodu: t.kod, tutar: 20_000n, vade: '2026-02-10', tarih: '2026-01-10' }, mert).evrak;
  assert.throws(() => evrakDurumu(depo, defter, v.no, { durum: 'odendi', tarih: '2026-02-10', karsi: kasa.kod }, mert), hata('KASA_EKSI'));
  assert.throws(() => evrakDurumu(depo, defter, v.no, { durum: 'odendi', tarih: '2026-02-10', karsi: usd.kod }, mert), hata('DOVIZ'));
  const a = evrakGir(depo, defter, { tur: 'alacak-senedi', seriNo: 'S1', cariKodu: m.kod, tutar: 5_000n, vade: '2026-02-10', tarih: '2026-01-10' }, mert).evrak;
  assert.throws(() => evrakDurumu(depo, defter, a.no, { durum: 'tahsil-edildi', tarih: '2026-02-10', karsi: usd.kod }, mert), hata('DOVIZ'));
  nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-01-02', yon: 'giris', karsiHesap: '500', tutar: 25_000n, aciklama: 'Sermaye' }, mert);
  evrakDurumu(depo, defter, v.no, { durum: 'odendi', tarih: '2026-02-10', karsi: kasa.kod }, mert);
  assert.equal(nakitBakiyesi(defter.fisler(), kasa).tl, 5_000n);

  const k = firmaKartiTanimla(depo, { ad: 'Kart', son4: '1234', kesimGunu: 10, sonOdemeGunu: 20 }, mert);
  kartHarcamasi(depo, defter, { kartKodu: k.kod, tarih: '2026-03-03', giderHesabi: '770', matrah: 10_000n, kdvOrani: 20n, belgeNo: 'F', aciklama: 'Yazılım' }, mert);
  assert.throws(() => kartEkstreOdemesi(depo, defter, { kartKodu: k.kod, bankaHesabi: kasa.kod, tarih: '2026-03-20', tutar: 12_000n }, mert), hata('KASA_EKSI'));
  assert.throws(() => kartEkstreOdemesi(depo, defter, { kartKodu: k.kod, bankaHesabi: usd.kod, tarih: '2026-03-20', tutar: 12_000n }, mert), hata('DOVIZ'));
  assert.throws(() => posTanimla(depo, { ad: 'POS', bankaHesabi: usd.kod, komisyonYuzde: '2', blokeGun: 1 }, mert), hata('DOVIZ'));
});

test('nakit hareketi: karşı hesap kasaysa o kasa da eksiye düşmez', () => {
  const { depo, defter } = ortam();
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Kasa' }, mert, simdi);
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN1 }, mert, simdi);
  assert.throws(() => nakitHareketiKaydet(depo, defter, { hesapKodu: b.kod, tarih: '2026-01-05', yon: 'giris', karsiHesap: kasa.hesap, tutar: 1_000n, aciklama: 'Kasadan bankaya' }, mert), hata('KASA_EKSI'));
  nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-01-02', yon: 'giris', karsiHesap: '500', tutar: 1_000n, aciklama: 'Sermaye' }, mert);
  nakitHareketiKaydet(depo, defter, { hesapKodu: b.kod, tarih: '2026-01-05', yon: 'giris', karsiHesap: kasa.hesap, tutar: 1_000n, aciklama: 'Kasadan bankaya' }, mert);
  assert.equal(nakitBakiyesi(defter.fisler(), kasa).tl, 0n);
  // Bankadan kasaya (çıkışta karşı kasa borçlanır) serbest
  nakitHareketiKaydet(depo, defter, { hesapKodu: b.kod, tarih: '2026-01-06', yon: 'cikis', karsiHesap: kasa.hesap, tutar: 500n, aciklama: 'Bankadan kasaya' }, mert);
});

test('alacak senedi tahsile verilince 121 altında kalır, portföye 121e döner', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const s = evrakGir(depo, defter, { tur: 'alacak-senedi', seriNo: 'S1', cariKodu: m.kod, tutar: 5_000n, vade: '2026-02-10', tarih: '2026-01-10' }, mert).evrak;
  const r1 = evrakDurumu(depo, defter, s.no, { durum: 'tahsilde', tarih: '2026-01-11' }, mert);
  assert.deepEqual(r1.fis.satirlar.map(x => [x.hesap, x.borc, x.alacak]), [['121.02', 5_000n, 0n], ['121', 0n, 5_000n]]);
  const r2 = evrakDurumu(depo, defter, s.no, { durum: 'portfoy', tarih: '2026-01-12' }, mert);
  assert.deepEqual(r2.fis.satirlar.map(x => [x.hesap, x.borc, x.alacak]), [['121', 5_000n, 0n], ['121.02', 0n, 5_000n]]);
  assert.equal(r2.evrak.hesap, '121');
  const c = evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'C1', cariKodu: m.kod, tutar: 1_000n, vade: '2026-02-10', tarih: '2026-01-10', banka: 'X' }, mert).evrak;
  assert.equal(evrakDurumu(depo, defter, c.no, { durum: 'tahsilde', tarih: '2026-01-11' }, mert).evrak.hesap, '101.02');
});

test('virman: büyük tutarlı aynı dövizli virman 1 kuruş toleransına takılmaz', () => {
  const { depo, defter } = ortam();
  const u1 = nakitHesapAc(depo, { tur: 'banka', ad: 'USD1', iban: IBAN1, paraBirimi: 'USD' }, mert, simdi);
  const u2 = nakitHesapAc(depo, { tur: 'banka', ad: 'USD2', iban: IBAN2, paraBirimi: 'USD' }, mert, simdi);
  // 10.000.000 USD, ortalama kur 8 ondalığa sığmaz
  nakitHareketiKaydet(depo, defter, { hesapKodu: u1.kod, tarih: '2026-01-02', yon: 'giris', karsiHesap: '500', tutar: 30_000_000_000n, doviz: { birim: 'USD', tutar: 1_000_000_000n, kur: '30' }, aciklama: 'S' }, mert);
  nakitHareketiKaydet(depo, defter, { hesapKodu: u1.kod, tarih: '2026-01-03', yon: 'giris', karsiHesap: '500', tutar: 4n, doviz: { birim: 'USD', tutar: 1n, kur: '4' }, aciklama: 'S' }, mert);
  const f = virmanYap(depo, defter, { cikisHesabi: u1.kod, girisHesabi: u2.kod, tarih: '2026-01-05', aciklama: 'Virman', cikisTutari: 1_000_000_001n, kur: { kur: '30' } }, mert);
  assert.equal(f.satirlar.length, 2);
  assert.equal(nakitBakiyesi(defter.fisler(), u2).doviz, 1_000_000_001n);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
});
