import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { satisFaturasiKes, type FaturaKalemi } from '../src/belge/fatura.ts';
import { gelirTablosu, bilanco } from '../src/rapor/maliTablolar.ts';
import { gelirGiderOzeti, nakitAkisi } from '../src/rapor/ozet.ts';
import { merkezAc, merkezRaporu, butceKaydet, butceKarsilastir } from '../src/rapor/masrafMerkezi.ts';
import { dijitalDenetim } from '../src/rapor/denetim.ts';

const kalem = (birimFiyat: bigint): FaturaKalemi => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n });
const satir = (hesap: string, borc: bigint, alacak: bigint) => ({ hesap, borc, alacak });

test('gelir-gider özeti: 63x faaliyet gideri gidere yazılır, gelirden düşülmez', () => {
  const { defter } = ortam();
  defter.kaydet({ tarih: '2026-03-01', aciklama: 'Satış', satirlar: [satir('100', 1000n, 0n), satir('600', 0n, 1000n)] }, mert);
  defter.kaydet({ tarih: '2026-03-02', aciklama: 'Genel yönetim gideri', satirlar: [satir('632', 300n, 0n), satir('100', 0n, 300n)] }, mert);
  defter.kaydet({ tarih: '2026-03-03', aciklama: 'İade', satirlar: [satir('610', 50n, 0n), satir('100', 0n, 50n)] }, mert);
  defter.kaydet({ tarih: '2026-03-04', aciklama: 'Faiz geliri', satirlar: [satir('102', 20n, 0n), satir('642', 0n, 20n)] }, mert);
  const m = gelirGiderOzeti(defter.fisler(), 2026).find(x => x.ay === '2026-03')!;
  assert.equal(m.gelir, 1020n);
  assert.equal(m.gider, 350n);
  assert.equal(m.fark, 670n);
});

test('bilanço: kapanış ve yeni yıl 590 → 570 aktarımından sonra 570 tek satır, eksi 590 yok', () => {
  const { defter } = ortam();
  defter.kaydet({ tarih: '2026-03-01', aciklama: 'Satış', satirlar: [satir('100', 1000n, 0n), satir('600', 0n, 1000n)] }, mert);
  defter.kaydet({ tarih: '2026-12-31', aciklama: 'Vergi karşılığı', satirlar: [satir('691', 250n, 0n), satir('370', 0n, 250n)] }, mert);
  // Kapanış yapılmadan: 590 vergi sonrası kârı göstermeli
  const once = bilanco(defter.fisler(), '2026-12-31');
  assert.equal(once.dengede, true);
  assert.deepEqual(once.pasif.filter(x => /^5[789]/.test(x.kod)).map(x => [x.kod, x.tutar]), [['590', 750n]]);
  const K = 'KAPANIS-2026';
  defter.kaydet({ tarih: '2026-12-31', aciklama: 'Kapanış', kaynakBelge: K, satirlar: [satir('600', 1000n, 0n), satir('690', 0n, 1000n)] }, mert);
  defter.kaydet({ tarih: '2026-12-31', aciklama: 'Kapanış', kaynakBelge: K, satirlar: [satir('690', 1000n, 0n), satir('691', 0n, 250n), satir('692', 0n, 750n)] }, mert);
  defter.kaydet({ tarih: '2026-12-31', aciklama: 'Kapanış', kaynakBelge: K, satirlar: [satir('692', 750n, 0n), satir('590', 0n, 750n)] }, mert);
  const yilSonu = bilanco(defter.fisler(), '2026-12-31');
  assert.equal(yilSonu.dengede, true);
  assert.deepEqual(yilSonu.pasif.filter(x => /^5[789]/.test(x.kod)).map(x => [x.kod, x.tutar]), [['590', 750n]]);
  assert.equal(gelirTablosu(defter.fisler(), '2026-01-01', '2026-12-31').donemKari, 1000n, 'gelir tablosu kapanışı saymaz');
  defter.kaydet({ tarih: '2027-01-05', aciklama: 'Geçmiş yıl kârına aktarım', satirlar: [satir('590', 750n, 0n), satir('570', 0n, 750n)] }, mert);
  const b = bilanco(defter.fisler(), '2027-01-31');
  assert.equal(b.dengede, true);
  assert.deepEqual(b.pasif.filter(x => /^5[789]/.test(x.kod)).map(x => [x.kod, x.tutar]), [['570', 750n]]);
});

test('bilanço: kapanmamış önceki yıl sonucu 570/580 satırına, bu yılınki 590/591 satırına gider', () => {
  const { defter } = ortam();
  defter.kaydet({ tarih: '2026-03-01', aciklama: 'Satış', satirlar: [satir('100', 1000n, 0n), satir('600', 0n, 1000n)] }, mert);
  defter.kaydet({ tarih: '2027-02-01', aciklama: 'Kira', satirlar: [satir('770', 400n, 0n), satir('100', 0n, 400n)] }, mert);
  const b = bilanco(defter.fisler(), '2027-02-28');
  assert.equal(b.dengede, true);
  assert.deepEqual(b.pasif.filter(x => /^5[789]/.test(x.kod)).map(x => [x.kod, x.tutar]), [['591', -400n], ['570', 1000n]]);
});

test('bütçe: alt hesaba (770.01) yazılan bütçe yalnız o alt hesapla karşılaştırılır; merkez raporu ana hesapta toplar', () => {
  const { depo, defter } = ortam();
  merkezAc(depo, { kod: 'MAGAZA', ad: 'Mağaza' }, mert);
  defter.kaydet({ tarih: '2026-11-05', aciklama: 'Kira', satirlar: [satir('770.01', 1000n, 0n), satir('102', 0n, 1000n)] }, mert);
  defter.kaydet({ tarih: '2026-11-06', aciklama: 'Kırtasiye', satirlar: [satir('770.02', 300n, 0n), satir('102', 0n, 300n)] }, mert);
  butceKaydet(depo, { kod: 'ANA', ad: 'b', yil: 2026, satirlar: [{ hesap: '770.01', aylar: Array(12).fill(100n) }, { hesap: '770', aylar: Array(12).fill(200n) }] }, mert);
  assert.deepEqual(butceKarsilastir(depo, 2026, 'ANA', 11).map(x => [x.hesap, x.gerceklesen]), [['770.01', 1000n], ['770', 1300n]]);
  const r = merkezRaporu(depo, '2026-11-01', '2026-11-30');
  assert.deepEqual(r[0]!.hesaplar.map(h => [h.hesap, h.tutar]), [['770', 1300n]]);
});

test('nakit akışı: ödenmiş fatura beklenen girişe yazılmaz, kısmen ödenmişin yalnız kalanı yazılır', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-10', vadeTarihi: '2026-12-05', kalemler: [kalem(100_000n)] }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-20', vadeTarihi: '2026-12-10', kalemler: [kalem(100_000n)] }, mert, simdi);
  // 120.000 + 50.000 tahsil edildi: ilk fatura kapandı, ikincinin 70.000'i açık
  defter.kaydet({ tarih: '2026-11-25', aciklama: 'Tahsilat', satirlar: [satir('102', 170_000n, 0n), satir(c.alacakHesabi!, 0n, 170_000n)] }, mert);
  const n = nakitAkisi(depo, '2026-11-30', 30);
  assert.deepEqual(n.beklenenGiris.map(x => [x.tarih, x.tutar]), [['2026-12-10', 70_000n]]);
});

test('denetim: aynı gün önce gider sonra satış kasayı eksiye düşürmez; kapanış fişi yıllık satışı sıfırlamaz', () => {
  const { depo, defter } = ortam();
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Merkez' }, mert, simdi);
  defter.kaydet({ tarih: '2026-03-01', aciklama: 'Gider', satirlar: [satir('770', 50_000n, 0n), satir(kasa.hesap, 0n, 50_000n)] }, mert);
  defter.kaydet({ tarih: '2026-03-01', aciklama: 'Satış', satirlar: [satir(kasa.hesap, 100_000n, 0n), satir('600', 0n, 100_000n)] }, mert);
  assert.ok(!dijitalDenetim(depo, '2026-11-30').some(b => b.kod === 'KASA_EKSI'));
  // Gün sonunda eksi kalırsa yakalanır
  defter.kaydet({ tarih: '2026-03-02', aciklama: 'Gider', satirlar: [satir('770', 60_000n, 0n), satir(kasa.hesap, 0n, 60_000n)] }, mert);
  assert.ok(dijitalDenetim(depo, '2026-11-30').some(b => b.kod === 'KASA_EKSI'));
  defter.kaydet({ tarih: '2026-03-03', aciklama: 'Satış', satirlar: [satir('100', 100_000n, 0n), satir('600', 0n, 100_000n)] }, mert);
  assert.ok(dijitalDenetim(depo, '2026-11-30').some(b => b.kod === 'KASA_YUKSEK'));
  defter.kaydet({ tarih: '2026-11-30', aciklama: 'Kapanış', kaynakBelge: 'KAPANIS-2026', satirlar: [satir('600', 200_000n, 0n), satir('690', 0n, 200_000n)] }, mert);
  assert.ok(dijitalDenetim(depo, '2026-11-30').some(b => b.kod === 'KASA_YUKSEK'));
});
