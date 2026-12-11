import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { alisFaturasiKaydet, type FaturaKalemi } from '../src/belge/fatura.ts';
import { csvOku, ekstreYukle, hareketler, topluOnayla } from '../src/banka/hareket.ts';
import { nakitAkisi } from '../src/rapor/ozet.ts';
import { acikFaturalar } from '../src/kartlar/tahsilat.ts';

const kalem = (birimFiyat: bigint): FaturaKalemi => ({ aciklama: 'Malzeme', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, hesap: '770' });

test('ekstre (bakiyesiz): başka biçimde indirilen aynı hareket olası tekrar diye işaretlenir, toplu onaya girmez', () => {
  const { depo, defter } = ortam();
  const b = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: 'TR330006100519786457841326' }, mert, simdi);
  const s = { tarih: 0, aciklama: 1, tutar: 2 };
  // İlk yükleme (Excel): aynı gün aynı tutarda iki gerçek hareket — ikisi de yeni, uyarı yok
  const r1 = ekstreYukle(depo, b.kod, csvOku('T;A;Tutar\n05.11.2026;EFT ALI VELI;100,00\n05.11.2026;EFT AYSE KAYA;100,00\n06.11.2026;KIRA;-50,00'), s, mert);
  assert.equal(r1.eklenen.length, 3);
  assert.deepEqual(r1.uyarilar, []);
  // Aynı dosya: birebir tekrar
  assert.equal(ekstreYukle(depo, b.kod, csvOku('T;A;Tutar\n05.11.2026;EFT ALI VELI;100,00\n05.11.2026;EFT AYSE KAYA;100,00\n06.11.2026;KIRA;-50,00'), s, mert).tekrar, 3);
  // PDF'ten okunan aynı dönem: açıklamalar farklı yazılmış; biri birebir aynı
  const r2 = ekstreYukle(depo, b.kod, csvOku('T;A;Tutar\n05.11.2026;Gelen EFT - Ali Veli;100,00\n05.11.2026;EFT AYSE KAYA;100,00\n06.11.2026;Kira ödemesi;-50,00\n07.11.2026;Faiz;1,00'), s, mert);
  assert.equal(r2.tekrar, 1);
  assert.equal(r2.eklenen.length, 3);
  assert.equal(r2.uyarilar.length, 2, 'Ali Veli ve kira olası tekrar; faiz yeni');
  assert.deepEqual(r2.eklenen.map(h => !!h.olasiTekrar), [true, true, false]);
  // Birebir eşleşen (Ayşe Kaya) eski kaydı sahiplendi; Ali Veli eskisiyle eşleşti, Ayşe'ninkiyle değil
  const ali = hareketler(depo, b.kod).find(h => h.aciklama === 'EFT ALI VELI')!;
  assert.equal(r2.eklenen[0]!.olasiTekrar, ali.id);
  const t = topluOnayla(depo, defter, r2.eklenen.map(h => h.id), mert, 0);
  assert.equal(t.hatalar.filter(h => /olası tekrar/.test(h.hata)).length, 2);
});

test('nakit akışı: alış faturasının ödenmiş kısmı beklenen çıkışa girmez', () => {
  const { depo, defter } = ortam();
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'Banka', iban: 'TR330006100519786457841326' }, mert, simdi);
  defter.kaydet({ tarih: '2026-11-01', aciklama: 'Sermaye', satirlar: [{ hesap: banka.hesap, borc: 10_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 10_000_000n }] }, mert);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  const f1 = alisFaturasiKaydet(depo, defter, { no: 'KGT2026000000001', cariKodu: t.kod, tarih: '2026-11-05', vadeTarihi: '2026-12-05', kalemler: [kalem(100_000n)] }, mert, simdi).fatura;
  const f2 = alisFaturasiKaydet(depo, defter, { no: 'KGT2026000000002', cariKodu: t.kod, tarih: '2026-11-20', vadeTarihi: '2026-12-20', kalemler: [kalem(50_000n)] }, mert, simdi).fatura;
  // 1.000 TL ödendi: en eski fatura (1.200) kısmen kapanır
  defter.kaydet({ tarih: '2026-11-25', aciklama: 'Ödeme', satirlar: [{ hesap: t.borcHesabi!, borc: 100_000n, alacak: 0n }, { hesap: banka.hesap, borc: 0n, alacak: 100_000n }] }, mert);
  assert.deepEqual(acikFaturalar(depo, t.kod, '2026-11-30', 'borc').map(a => [a.no, a.acik]), [[f1.no, 20_000n], [f2.no, 60_000n]]);
  const n = nakitAkisi(depo, '2026-11-30', 30);
  assert.deepEqual(n.beklenenCikis.map(c => c.tutar), [20_000n, 60_000n]);
  // Tamamı ödenince beklenen çıkış kalmaz
  defter.kaydet({ tarih: '2026-11-30', aciklama: 'Ödeme', satirlar: [{ hesap: t.borcHesabi!, borc: 80_000n, alacak: 0n }, { hesap: banka.hesap, borc: 0n, alacak: 80_000n }] }, mert);
  assert.deepEqual(nakitAkisi(depo, '2026-11-30', 30).beklenenCikis, []);
});
