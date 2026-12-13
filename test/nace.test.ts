import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { naceKdvUyarilari } from '../src/vergi/nace.ts';
import { NACE_KDV_KONTROLU } from '../src/cekirdek/kurallar.ts';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';

const tablo = (yururlukte: boolean) => ({ yururlukte, eslesmeler: [{ nace: '56.10', oranlar: [10n] }, { nace: '47.11', oranlar: [1n, 10n, 20n] }] });
const k = (kdvOrani: bigint, d = {}) => ({ aciklama: 'Yemek', kdvOrani, ...d });

ornek(['NACE_KDV_KONTROLU'], 'NACE: erteleme sürüyor ve resmî tablo yok, bugünkü kural uyarı üretmez', () => {
  const t = NACE_KDV_KONTROLU.gecerli('2026-12-06');
  assert.equal(t.deger.yururlukte, false);
  assert.equal(t.deger.eslesmeler.length, 0, 'uydurma eşleşme konmaz');
  assert.equal(t.dogrulandi, false);
  assert.deepEqual(naceKdvUyarilari({ nace: '56.10.03' }, [k(20n)], '2026-12-06'), []);
});

ornek(['nace-kdv', 'NACE_KDV_KONTROLU', 'NACE-KDV'], 'NACE: oran faaliyet koduyla uyuşmazsa uyarır; 555, tevkifat, istisna ve ek faaliyet kodu uyarıyı kaldırır', () => {
  assert.match(naceKdvUyarilari({ nace: '56.10.03' }, [k(20n)], '2026-12-06', tablo(false))[0]!, /%20 KDV.*56\.10\.03.*%10/);
  assert.doesNotMatch(naceKdvUyarilari({ nace: '56.10.03' }, [k(20n)], '2026-12-06', tablo(false))[0]!, /reddedebilir/);
  assert.match(naceKdvUyarilari({ nace: '56.10.03' }, [k(20n)], '2026-12-06', tablo(true))[0]!, /reddedebilir/);
  assert.deepEqual(naceKdvUyarilari({ nace: '56.10.03' }, [k(10n)], '2026-12-06', tablo(true)), []);
  assert.deepEqual(naceKdvUyarilari({ nace: '56.10.03' }, [k(20n, { oranKontroluDisi: true })], '2026-12-06', tablo(true)), []);
  assert.deepEqual(naceKdvUyarilari({ nace: '56.10.03' }, [k(20n, { tevkifatIsTuru: 'temizlik' })], '2026-12-06', tablo(true)), []);
  assert.deepEqual(naceKdvUyarilari({ nace: '56.10.03', ekNaceKodlari: ['47.11.01'] }, [k(20n)], '2026-12-06', tablo(true)), []);
  assert.deepEqual(naceKdvUyarilari({ nace: '56.10.03', ekNaceKodlari: ['62.01.01'] }, [k(20n)], '2026-12-06', tablo(true)), [], 'eşleşmesi bilinmeyen kod varken yanlış uyarı verilmez');
  assert.match(naceKdvUyarilari({}, [k(20n)], '2026-12-06', tablo(true))[0]!, /faaliyet \(NACE\) kodu girilmemiş/);
  assert.deepEqual(naceKdvUyarilari({}, [k(20n)], '2026-12-06', tablo(false)), []);
});

test('NACE: satış faturası işaretli kalemle kesilir ve işaret saklanır', () => {
  const { depo, defter } = ortam({ nace: '56.10.03' });
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const r = satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-11-20', kalemler: [{ aciklama: 'Demirbaş satışı', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 20n, oranKontroluDisi: true }] }, mert, simdi);
  assert.equal(r.fatura.kalemler[0]!.oranKontroluDisi, true);
});
