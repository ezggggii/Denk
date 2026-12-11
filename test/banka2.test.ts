import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { nakitHesapAc, nakitHareketiKaydet, nakitBakiyesi } from '../src/kartlar/nakit.ts';
import { cariAc, cariBakiyesi } from '../src/kartlar/cari.ts';
import { virmanYap } from '../src/banka/virman.ts';
import { evrakGir, evrakDurumu, vadeListesi } from '../src/banka/cekSenet.ts';
import { posTanimla, posTahsilat, posHesabaGecis, firmaKartiTanimla, kartHarcamasi, kartEkstreOdemesi } from '../src/banka/krediKarti.ts';
import { degerlemeHesapla, degerlemeKaydet } from '../src/kur/degerleme.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';

const IBAN1 = 'TR330006100519786457841326', IBAN2 = 'TR320010009999901234567890';

ornek(['banka.virman', 'kasa-alacak-bakiye'], 'virman: TL, döviz bozdurma kur farkıyla, kasa eksiye düşmez', () => {
  const { depo, defter } = ortam();
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Merkez kasa' }, mert, simdi);
  const tl = nakitHesapAc(depo, { tur: 'banka', ad: 'TL hesap', iban: IBAN1 }, mert, simdi);
  const usd = nakitHesapAc(depo, { tur: 'banka', ad: 'USD hesap', iban: IBAN2, paraBirimi: 'USD' }, mert, simdi);
  nakitHareketiKaydet(depo, defter, { hesapKodu: tl.kod, tarih: '2026-01-02', yon: 'giris', karsiHesap: '500', tutar: 10_000_000n, aciklama: 'Sermaye' }, mert);
  // 1.000 USD @ 30 = 30.000 TL ve 1.000 USD @ 32 = 32.000 TL → ortalama 31
  nakitHareketiKaydet(depo, defter, { hesapKodu: usd.kod, tarih: '2026-01-03', yon: 'giris', karsiHesap: '500', tutar: 3_000_000n, doviz: { birim: 'USD', tutar: 100_000n, kur: '30' }, aciklama: 'S' }, mert);
  nakitHareketiKaydet(depo, defter, { hesapKodu: usd.kod, tarih: '2026-01-04', yon: 'giris', karsiHesap: '500', tutar: 3_200_000n, doviz: { birim: 'USD', tutar: 100_000n, kur: '32' }, aciklama: 'S' }, mert);
  assert.throws(() => virmanYap(depo, defter, { cikisHesabi: kasa.kod, girisHesabi: tl.kod, tarih: '2026-01-05', aciklama: '', cikisTutari: 100n }, mert), hata('KASA_EKSI'));
  virmanYap(depo, defter, { cikisHesabi: tl.kod, girisHesabi: kasa.kod, tarih: '2026-01-05', aciklama: 'Kasaya para çekildi', cikisTutari: 500_000n }, mert);
  assert.equal(nakitBakiyesi(defter.fisler(), kasa).tl, 500_000n);
  // 500 USD bozdurma @ 33: çıkan defter değeri 15.500, giren 16.500 → 1.000 TL kur kârı
  const f = virmanYap(depo, defter, { cikisHesabi: usd.kod, girisHesabi: tl.kod, tarih: '2026-01-06', aciklama: 'Döviz bozdurma', cikisTutari: 50_000n, girisTutari: 1_650_000n, kur: { kur: '33', kaynak: 'Banka dekontu' } }, mert);
  assert.deepEqual(f.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [[tl.hesap, 1_650_000n, 0n], [usd.hesap, 0n, 1_550_000n], ['646', 0n, 100_000n]]);
  assert.equal(nakitBakiyesi(defter.fisler(), usd).doviz, 150_000n);
  assert.throws(() => virmanYap(depo, defter, { cikisHesabi: usd.kod, girisHesabi: tl.kod, tarih: '2026-01-07', aciklama: '', cikisTutari: 200_000n, girisTutari: 1n, kur: { kur: '33' } }, mert), hata('KASA_EKSI'));
  // Dönem sonu değerleme: 1.500 USD, defter 46.500, kur 34 → 51.000, 4.500 kâr
  const d = degerlemeHesapla(defter.fisler(), '2026-12-31', new Map([['USD', { kur: '34' }]]));
  assert.deepEqual(d.map(x => [x.hesap, x.fark]), [[usd.hesap, 450_000n]]);
  assert.throws(() => degerlemeKaydet(defter, '2026-12-31', d, mert), hata('YETKI'));
  const df = degerlemeKaydet(defter, '2026-12-31', d, mm)!;
  assert.deepEqual(df.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [[usd.hesap, 450_000n, 0n], ['646', 0n, 450_000n]]);
  assert.deepEqual(degerlemeHesapla(defter.fisler(), '2026-12-31', new Map([['USD', { kur: '34' }]])), []);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
});

ornek(['banka.cek-senet', 'CEK-KANUNU', 'TTK-KIYMETLI-EVRAK'], 'çek ve senet: portföy, tahsile verme, tahsil, ciro, karşılıksız, verilen çek ödemesi', () => {
  const { depo, defter } = ortam();
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN1 }, mert, simdi);
  nakitHareketiKaydet(depo, defter, { hesapKodu: b.kod, tarih: '2026-01-02', yon: 'giris', karsiHesap: '500', tutar: 10_000_000n, aciklama: 'Sermaye' }, mert);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Tedarikçi', vergiNo: '4567890128' }, mert, simdi);
  const c1 = evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'A1', cariKodu: m.kod, tutar: 100_000n, vade: '2026-02-01', tarih: '2026-01-10', banka: 'X' }, mert).evrak;
  assert.equal(cariBakiyesi(defter.fisler(), m).alacak, -100_000n);
  evrakDurumu(depo, defter, c1.no, { durum: 'tahsilde', tarih: '2026-01-20' }, mert);
  const r = evrakDurumu(depo, defter, c1.no, { durum: 'tahsil-edildi', tarih: '2026-02-01', karsi: b.kod, masraf: 500n }, mert);
  assert.deepEqual(r.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [[b.hesap, 99_500n, 0n], ['653', 500n, 0n], ['101.02', 0n, 100_000n]]);
  assert.throws(() => evrakDurumu(depo, defter, c1.no, { durum: 'karsiliksiz', tarih: '2026-02-02' }, mert), hata('DURUM'));
  const c2 = evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'A2', cariKodu: m.kod, tutar: 50_000n, vade: '2026-03-01', tarih: '2026-01-10', banka: 'X' }, mert).evrak;
  evrakDurumu(depo, defter, c2.no, { durum: 'ciro-edildi', tarih: '2026-01-15', karsi: t.kod }, mert);
  assert.equal(cariBakiyesi(defter.fisler(), t).borc, -50_000n);
  const c3 = evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'A3', cariKodu: m.kod, tutar: 30_000n, vade: '2026-01-25', tarih: '2026-01-10', banka: 'X' }, mert).evrak;
  assert.deepEqual(vadeListesi(depo, '2026-01-20').yaklasan.map(e => e.no), [c3.no]);
  evrakDurumu(depo, defter, c3.no, { durum: 'karsiliksiz', tarih: '2026-01-26' }, mert);
  assert.equal(cariBakiyesi(defter.fisler(), m).alacak, -150_000n);
  const v = evrakGir(depo, defter, { tur: 'verilen-cek', seriNo: 'V1', cariKodu: t.kod, tutar: 20_000n, vade: '2026-02-10', tarih: '2026-01-10' }, mert).evrak;
  evrakDurumu(depo, defter, v.no, { durum: 'odendi', tarih: '2026-02-10', karsi: b.kod }, mert);
  assert.throws(() => evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'A1', cariKodu: m.kod, tutar: 1n, vade: '2026-02-01', tarih: '2026-01-10', banka: 'X' }, mert), hata('TEKRAR'));
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
});

ornek(['banka.kredi-karti', 'ILK-IS-ODEME'], 'POS ve firma kredi kartı: tahsilat, komisyonla hesaba geçiş, harcama ve ekstre ödemesi', () => {
  const { depo, defter } = ortam();
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN1 }, mert, simdi);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const p = posTanimla(depo, { ad: 'Banka POS', bankaHesabi: b.kod, komisyonYuzde: '2.5', blokeGun: 1 }, mert);
  posTahsilat(depo, defter, { posKodu: p.kod, cariKodu: m.kod, tarih: '2026-03-01', tutar: 100_000n, slipNo: 'S1' }, mert);
  assert.throws(() => posHesabaGecis(depo, defter, { posKodu: p.kod, tarih: '2026-03-02', brut: 200_000n }, mert), hata('TUTAR'));
  const g = posHesabaGecis(depo, defter, { posKodu: p.kod, tarih: '2026-03-02', brut: 100_000n }, mert);
  assert.deepEqual(g.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [[b.hesap, 97_500n, 0n], ['653', 2_500n, 0n], ['108.01', 0n, 100_000n]]);
  const k = firmaKartiTanimla(depo, { ad: 'Şirket kartı', son4: '1234', kesimGunu: 10, sonOdemeGunu: 20 }, mert);
  kartHarcamasi(depo, defter, { kartKodu: k.kod, tarih: '2026-03-03', giderHesabi: '770', matrah: 10_000n, kdvOrani: 20n, belgeNo: 'F', aciklama: 'Yazılım' }, mert);
  kartEkstreOdemesi(depo, defter, { kartKodu: k.kod, bankaHesabi: b.kod, tarih: '2026-03-20', tutar: 12_000n }, mert);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').satirlar.find(s => s.hesap === '309')!.alacakBakiye, 0n);
});
