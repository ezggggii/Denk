import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { nakitHesapAc, nakitHareketiKaydet, nakitBakiyesi } from '../src/kartlar/nakit.ts';
import { cariAc, cariBakiyesi } from '../src/kartlar/cari.ts';
import { evrakGir, evrakDurumu, evrakGeriAl, evrakOku, vadeListesi } from '../src/banka/cekSenet.ts';
import { csvOku, ekstreYukle, hareketGeriAl, hareketOku, hareketOnayla, hareketler } from '../src/banka/hareket.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';

const IBAN = 'TR330006100519786457841326';

test('banka hareketi: yanlış hesapla onaylanan hareket ters kayıtla geri alınır, doğru hesapla yeniden onaylanır', () => {
  const { depo, defter } = ortam();
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN }, mert, simdi);
  ekstreYukle(depo, b.kod, csvOku('Tarih;Açıklama;Tutar\n05.11.2026;Kira ödemesi;-1.000,00'), { tarih: 0, aciklama: 1, tutar: 2 }, mert);
  const h = hareketler(depo, b.kod)[0]!;
  assert.throws(() => hareketGeriAl(depo, defter, h.id, '2026-11-06', 'yanlış', mert), hata('DURUM'));
  const yanlis = hareketOnayla(depo, defter, h.id, { karsiHesap: '770' }, mert);
  assert.throws(() => hareketGeriAl(depo, defter, h.id, '2026-11-06', ' ', mert), hata('GEREKCE'));
  const ters = hareketGeriAl(depo, defter, h.id, '2026-11-06', 'kira 770 değil 760 olmalıydı', mert)!;
  assert.equal(ters.tersKayitOlduguFis, yanlis.yevmiyeNo);
  const geri = hareketOku(depo, h.id)!;
  assert.equal(geri.durum, 'bekliyor');
  assert.equal(geri.yevmiyeNo, undefined);
  assert.deepEqual(geri.geriAlinan, [{ yevmiyeNo: yanlis.yevmiyeNo, tersNo: ters.yevmiyeNo, gerekce: 'kira 770 değil 760 olmalıydı' }]);
  assert.equal(nakitBakiyesi(defter.fisler(), b).tl, 0n, 'ters kayıttan sonra hareket defterde yok');
  hareketOnayla(depo, defter, h.id, { karsiHesap: '760' }, mert);
  assert.equal(nakitBakiyesi(defter.fisler(), b).tl, -100_000n);
  const bk = bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31');
  assert.equal(bk.dengede, true);
  assert.equal(depo.fisler().find(f => f.yevmiyeNo === yanlis.yevmiyeNo)!.iptalEdenFis, ters.yevmiyeNo, 'asıl fiş silinmedi, iptal işaretli');
  // Fiş önceden elle ters kayıtla iptal edildiyse yalnız hareket bekleyene döner
  const ikinci = hareketOku(depo, h.id)!.yevmiyeNo!;
  defter.tersKayit(ikinci, '2026-11-07', 'elle', mert);
  assert.equal(hareketGeriAl(depo, defter, h.id, '2026-11-07', 'fiş zaten iptal', mert), undefined);
  assert.equal(hareketOku(depo, h.id)!.durum, 'bekliyor');
});

test('çek/senet: son adım geri alınır, evrak önceki durum ve hesabına döner; giriş geri alınınca evrak iptal olur', () => {
  const { depo, defter } = ortam();
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN }, mert, simdi);
  nakitHareketiKaydet(depo, defter, { hesapKodu: b.kod, tarih: '2026-01-02', yon: 'giris', karsiHesap: '500', tutar: 10_000_000n, aciklama: 'Sermaye' }, mert);
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Tedarikçi', vergiNo: '4567890128' }, mert, simdi);

  // Tahsile verilmiş çek yanlışlıkla "tahsil edildi" yapıldı: geri alınınca tahsilde (101.02) kalır
  const c = evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'A1', cariKodu: m.kod, tutar: 100_000n, vade: '2026-02-01', tarih: '2026-01-10', banka: 'X' }, mert).evrak;
  evrakDurumu(depo, defter, c.no, { durum: 'tahsilde', tarih: '2026-01-20' }, mert);
  evrakDurumu(depo, defter, c.no, { durum: 'tahsil-edildi', tarih: '2026-02-01', karsi: b.kod, masraf: 500n }, mert);
  assert.throws(() => evrakGeriAl(depo, defter, c.no, '2026-01-31', 'erken', mert), hata('TARIH'));
  const g = evrakGeriAl(depo, defter, c.no, '2026-02-02', 'banka tahsil etmedi, karşılıksız çıktı', mert);
  assert.equal(g.evrak.durum, 'tahsilde');
  assert.equal(g.evrak.hesap, '101.02');
  assert.equal(nakitBakiyesi(defter.fisler(), b).tl, 10_000_000n);
  // Doğru adım: karşılıksız → alacak cariye geri döner
  evrakDurumu(depo, defter, c.no, { durum: 'karsiliksiz', tarih: '2026-02-02' }, mert);
  assert.equal(cariBakiyesi(defter.fisler(), m).alacak, 0n);
  assert.equal(evrakOku(depo, c.no)!.geriAlinan!.length, 1);

  // Yanlış ciro geri alınır: tedarikçi borcu eski hâline döner, çek portföyde
  const c2 = evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'A2', cariKodu: m.kod, tutar: 50_000n, vade: '2026-03-01', tarih: '2026-01-10', banka: 'X' }, mert).evrak;
  evrakDurumu(depo, defter, c2.no, { durum: 'ciro-edildi', tarih: '2026-01-15', karsi: t.kod }, mert);
  const g2 = evrakGeriAl(depo, defter, c2.no, '2026-01-16', 'yanlış tedarikçiye ciro', mert);
  assert.equal(g2.evrak.durum, 'portfoy');
  assert.equal(g2.evrak.hesap, '101.01');
  assert.equal(cariBakiyesi(defter.fisler(), t).borc, 0n);

  // Senet tahsilden geri: 121.02 → tahsilde kalır; bir adım daha geri: portföy (121)
  const s = evrakGir(depo, defter, { tur: 'alacak-senedi', seriNo: 'S1', cariKodu: m.kod, tutar: 20_000n, vade: '2026-03-01', tarih: '2026-01-10' }, mert).evrak;
  evrakDurumu(depo, defter, s.no, { durum: 'tahsilde', tarih: '2026-01-11' }, mert);
  assert.equal(evrakGeriAl(depo, defter, s.no, '2026-01-12', 'yanlış', mert).evrak.hesap, '121');

  // Giriş yanlış: evrak iptal olur, vade listesinden çıkar, aynı numara yeniden girilebilir
  const y = evrakGir(depo, defter, { tur: 'verilen-cek', seriNo: 'V1', cariKodu: t.kod, tutar: 20_000n, vade: '2026-02-10', tarih: '2026-01-10' }, mert).evrak;
  const gi = evrakGeriAl(depo, defter, y.no, '2026-01-10', 'tutar yanlış girildi', mert);
  assert.equal(gi.evrak.durum, 'iptal');
  assert.equal(cariBakiyesi(defter.fisler(), t).borc, 0n);
  assert.ok(!vadeListesi(depo, '2026-02-05').yaklasan.some(e => e.no === y.no));
  assert.throws(() => evrakGeriAl(depo, defter, y.no, '2026-01-11', 'tekrar', mert), hata('DURUM'));
  assert.throws(() => evrakDurumu(depo, defter, y.no, { durum: 'odendi', tarih: '2026-02-10', karsi: b.kod }, mert), hata('DURUM'));
  evrakGir(depo, defter, { tur: 'verilen-cek', seriNo: 'V1', cariKodu: t.kod, tutar: 25_000n, vade: '2026-02-10', tarih: '2026-01-10' }, mert);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
});

test('kasa/banka fişi geri alma: belgeye bağlı fiş kendi yolundan, kasa eksiye düşmez, fatura fişi reddedilir', async () => {
  const { nakitFisiGeriAl } = await import('../src/banka/geriAl.ts');
  const { satisFaturasiKes } = await import('../src/belge/fatura.ts');
  const { depo, defter } = ortam();
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Kasa' }, mert, simdi);
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN }, mert, simdi);
  const giris = nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-01', yon: 'giris', karsiHesap: '500', tutar: 100_000n, aciklama: 'Sermaye' }, mert);
  const cikis = nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-02', yon: 'cikis', karsiHesap: '770', tutar: 80_000n, aciklama: 'Kırtasiye' }, mert);
  // Girişi geri almak kasayı eksiye düşürür (80 çıkış hâlâ duruyor)
  assert.throws(() => nakitFisiGeriAl(depo, defter, giris.yevmiyeNo, '2026-11-03', 'yanlış', mert), hata('KASA_EKSI'));
  // Çıkış geri alınır, sonra giriş de
  assert.equal(nakitFisiGeriAl(depo, defter, cikis.yevmiyeNo, '2026-11-03', 'yanlış hesap', mert).tur, 'fis');
  nakitFisiGeriAl(depo, defter, giris.yevmiyeNo, '2026-11-03', 'yanlış', mert);
  assert.equal(nakitBakiyesi(defter.fisler(), kasa).tl, 0n);
  assert.throws(() => nakitFisiGeriAl(depo, defter, giris.yevmiyeNo, '2026-11-04', 'tekrar', mert), hata('ZATEN_IPTAL'));
  // Banka hareketi fişi: hareket yeniden onay bekler
  ekstreYukle(depo, b.kod, csvOku('T;A;Tutar\n05.11.2026;Faiz;10,00'), { tarih: 0, aciklama: 1, tutar: 2 }, mert);
  const h = hareketler(depo, b.kod)[0]!;
  const f = hareketOnayla(depo, defter, h.id, { karsiHesap: '642' }, mert);
  assert.equal(nakitFisiGeriAl(depo, defter, f.yevmiyeNo, '2026-11-06', 'yanlış', mert).tur, 'banka-hareketi');
  assert.equal(hareketOku(depo, h.id)!.durum, 'bekliyor');
  // Kasa/banka fişi olmayan fiş reddedilir
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const sf = satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-11-07', kalemler: [{ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 20n }] }, mert, simdi);
  assert.throws(() => nakitFisiGeriAl(depo, defter, sf.fatura.yevmiyeNo, '2026-11-08', 'x', mert), hata('DURUM'));
});
