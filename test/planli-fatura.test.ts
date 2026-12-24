import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { faturalar, type FaturaKalemi } from '../src/belge/fatura.ts';
import { kesilecekler, planDurumu, planEkle, planOku, planliKes, sonrakiDonem } from '../src/belge/planliFatura.ts';
import { TestEntegratoru, ebelgeOku } from '../src/ebelge/entegrator.ts';
import { geceIsiCalistir } from '../src/ebelge/gece.ts';

const kira: FaturaKalemi = { aciklama: 'Aylık bakım', miktar: '1', birim: 'C62', birimFiyat: 1_000_000n, kdvOrani: 20n };
const calisan = { id: 'c', ad: 'Ayşe', rol: 'calisan' as const };

test('sıklık: aylıkta ayın günü korunur (31 → ay sonu), haftalık 7 gün, bitişten sonra dönem yok', () => {
  const p = { siklik: 'aylik' as const, baslangic: '2026-01-31' };
  assert.equal(sonrakiDonem(p, '2026-01-31'), '2026-02-28');
  assert.equal(sonrakiDonem(p, '2026-02-28'), '2026-03-31');
  assert.equal(sonrakiDonem({ siklik: 'uc-aylik', baslangic: '2026-11-30' }, '2026-11-30'), '2027-02-28');
  assert.equal(sonrakiDonem({ siklik: 'yillik', baslangic: '2024-02-29' }, '2024-02-29'), '2025-02-28');
  assert.equal(sonrakiDonem({ siklik: 'haftalik', baslangic: '2026-12-28' }, '2026-12-28'), '2027-01-04');
  assert.equal(sonrakiDonem({ siklik: 'tek', baslangic: '2026-12-01' }, '2026-12-01'), undefined);
  assert.equal(sonrakiDonem({ siklik: 'aylik', baslangic: '2026-10-15', bitis: '2026-11-30' }, '2026-11-15'), undefined);
});

ornek(['fatura.satis', 'belge-numarasi'], 'planlı fatura: günü gelmeden kesilmez, kaçırılan dönemler tek tek kesilir, aynı dönem iki kez kesilmez', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Kafe Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  assert.throws(() => planEkle(depo, { ad: 'Bakım', cariKodu: m.kod, kalemler: [kira], siklik: 'aylik', baslangic: '2026-09-10', otomatik: true }, calisan), hata('YETKI'));
  const p = planEkle(depo, { ad: 'Bakım', cariKodu: m.kod, kalemler: [kira], siklik: 'aylik', baslangic: '2026-09-10', vadeGun: 15 }, mert);
  assert.deepEqual(kesilecekler(depo, '2026-09-09'), []);
  assert.deepEqual(kesilecekler(depo, '2026-11-12')[0]!.donemler, ['2026-09-10', '2026-10-10', '2026-11-10']);
  assert.throws(() => planliKes(depo, defter, p.kod, '2026-09-09', mert, simdi), hata('TARIH'));
  // Kaçırılan dönemler: fatura kesildiği günün tarihini taşır, dönem açıklamada
  const r1 = planliKes(depo, defter, p.kod, '2026-11-12', mert, simdi);
  assert.equal(r1.donem, '2026-09-10');
  assert.equal(r1.fatura.tarih, '2026-11-12');
  assert.equal(r1.fatura.vadeTarihi, '2026-11-27');
  assert.match(r1.fatura.not ?? '', /2026-09-10 dönemine aittir/);
  planliKes(depo, defter, p.kod, '2026-11-12', mert, simdi);
  const r3 = planliKes(depo, defter, p.kod, '2026-11-12', mert, simdi);
  assert.equal(r3.donem, '2026-11-10');
  assert.throws(() => planliKes(depo, defter, p.kod, '2026-11-12', mert, simdi), hata('TARIH'), 'aralık dönemi henüz gelmedi');
  assert.equal(planOku(depo, p.kod)!.sonraki, '2026-12-10');
  assert.equal(planOku(depo, p.kod)!.kesilenler.length, 3);
  assert.equal(faturalar(depo, 'satis').length, 3);
  // Durdurulan plan kesilmez ve listeye düşmez
  planDurumu(depo, p.kod, false, mert);
  assert.deepEqual(kesilecekler(depo, '2026-12-20'), []);
  assert.throws(() => planliKes(depo, defter, p.kod, '2026-12-20', mert, simdi), hata('DURUM'));
  // Tek seferlik plan bir kez kesilir
  const tek = planEkle(depo, { ad: 'Kurulum', cariKodu: m.kod, kalemler: [kira], siklik: 'tek', baslangic: '2026-11-12' }, mert);
  planliKes(depo, defter, tek.kod, '2026-11-12', mert, simdi);
  assert.equal(planOku(depo, tek.kod)!.sonraki, undefined);
  assert.throws(() => planliKes(depo, defter, tek.kod, '2026-11-13', mert, simdi), hata('DURUM'));
});

test('gece işi: kendiliğinden kesilen planlı fatura Türkiye gününe tarihlenir, gönderilmeden bekler; elle onaylı plan beklemede kalır', async () => {
  const { depo } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Kafe Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const oto = planEkle(depo, { ad: 'Abonelik', cariKodu: m.kod, kalemler: [kira], siklik: 'aylik', baslangic: '2026-12-11', otomatik: true }, mert);
  const elle = planEkle(depo, { ad: 'Bakım', cariKodu: m.kod, kalemler: [kira], siklik: 'aylik', baslangic: '2026-12-11' }, mert);
  const ent = new TestEntegratoru();
  // 02:30 Türkiye = 23:30Z bir önceki gün: fatura Türkiye gününe (11 Aralık) kesilir
  const s = await geceIsiCalistir(depo, ent, new Date('2026-12-10T23:30:00Z'));
  assert.equal(s.hata, undefined);
  assert.equal(s.planli!.length, 1);
  const f = faturalar(depo, 'satis')[0]!;
  assert.equal(f.tarih, '2026-12-11');
  // Kullanıcı kararı (24 Ara): kesilir ama entegratöre kendiliğinden gitmez; kişi "Gönder" der.
  assert.equal(s.planli![0]!.gonderildi, false);
  assert.equal(ebelgeOku(depo, f.no), undefined);
  assert.equal(planOku(depo, oto.kod)!.sonraki, '2027-01-11');
  assert.equal(planOku(depo, elle.kod)!.kesilenler.length, 0);
  // İkinci çalışma aynı dönemi yeniden kesmez
  const s2 = await geceIsiCalistir(depo, ent, new Date('2026-12-11T23:30:00Z'));
  assert.equal(s2.planli, undefined);
  assert.equal(faturalar(depo, 'satis').length, 1);
});

test('Türkiye günü: gece 00:00-03:00 arası kesilen belge ileri tarihli sayılmaz', async () => {
  const { turkiyeGunu } = await import('../src/genel/tarih.ts');
  const { satisFaturasiKes } = await import('../src/belge/fatura.ts');
  assert.equal(turkiyeGunu(new Date('2026-12-10T21:30:00Z')), '2026-12-11');
  assert.equal(turkiyeGunu(new Date('2026-12-10T20:59:59Z')), '2026-12-10');
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Kafe Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const gece = new Date('2026-12-10T22:15:00Z'); // 01:15 Türkiye, 11 Aralık
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-12-11', kalemler: [kira] }, mert, gece).fatura.tarih, '2026-12-11');
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-12-12', kalemler: [kira] }, mert, gece), hata('TARIH'));
});
