import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet, faturaIptalEt, faturaOku, alisAnahtari, type FaturaKalemi } from '../src/belge/fatura.ts';
import { smmDuzenle } from '../src/belge/smm.ts';
import { mustahsilDuzenle, mustahsilHesapla } from '../src/belge/mustahsil.ts';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';

const kalem = (birimFiyat: bigint, d: Partial<FaturaKalemi> = {}): FaturaKalemi => ({ aciklama: 'Defter', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...d });

test('fatura iptali: fatura tarihinden önce ve ileri tarihli iptal reddedilir', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const r = satisFaturasiKes(depo, defter, { cariKodu: m.kod, tarih: '2026-11-10', kalemler: [kalem(1000n)] }, mert, simdi);
  assert.throws(() => faturaIptalEt(depo, defter, r.fatura.no, '2026-11-09', 'hata', mert, simdi), hata('TARIH'));
  assert.throws(() => faturaIptalEt(depo, defter, r.fatura.no, '2026-12-01', 'hata', mert, simdi), hata('TARIH'));
  assert.throws(() => faturaIptalEt(depo, defter, r.fatura.no, '2026/11/12', 'hata', mert, simdi), hata('TARIH'));
  assert.equal(faturaIptalEt(depo, defter, r.fatura.no, '2026-11-10', 'hata', mert, simdi).tarih, '2026-11-10', 'aynı gün iptal olur');
});

test('alış faturası: numara büyük/küçük harf ve boşluk farkıyla mükerrer girilemez', () => {
  const { depo, defter } = ortam();
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  const g = { no: 'abc2026000000001', cariKodu: t.kod, tarih: '2026-11-01', kalemler: [kalem(1000n, { hesap: '770' })] };
  const r = alisFaturasiKaydet(depo, defter, g, mert, simdi);
  assert.equal(r.fatura.no, 'ABC2026000000001');
  assert.equal(faturaOku(depo, alisAnahtari(r.fatura))?.yevmiyeNo, r.fis.yevmiyeNo);
  assert.throws(() => alisFaturasiKaydet(depo, defter, { ...g, no: ' ABC2026000000001 ' }, mert, simdi), hata('MUKERRER'));
  // Eski sürümde küçük harfle kaydedilmiş fatura da yakalanır
  depo.kartYaz('fatura', `alis:${t.vergiNo}:xyz1`, { ...r.fatura, no: 'xyz1' });
  assert.throws(() => alisFaturasiKaydet(depo, defter, { ...g, no: 'XYZ1' }, mert, simdi), hata('MUKERRER'));
});

test('SMM: tarih biçimi, ileri tarih ve seri içinde tarih sırası', () => {
  const { depo, defter } = ortam();
  const s = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const g = { cariKodu: s.kod, tarih: '2026-11-10', aciklama: 'Danışmanlık', brut: 100_000n, kdvOrani: 20n, stopajVar: true };
  assert.throws(() => smmDuzenle(depo, defter, { ...g, tarih: '2026-12-01' }, mert, simdi), hata('TARIH'));
  assert.throws(() => smmDuzenle(depo, defter, { ...g, tarih: '10.11.2026' }, mert, simdi), hata('TARIH'));
  assert.equal(smmDuzenle(depo, defter, g, mert, simdi).smm.no, 'SMM2026000000001');
  assert.throws(() => smmDuzenle(depo, defter, { ...g, tarih: '2026-11-09' }, mert, simdi), hata('TARIH_SIRASI'));
  assert.equal(smmDuzenle(depo, defter, { ...g, tarih: '2026-11-09', seri: 'SMB' }, mert, simdi).smm.no, 'SMB2026000000001', 'başka seri etkilenmez');
  assert.equal(smmDuzenle(depo, defter, g, mert, simdi).smm.no, 'SMM2026000000002');
  assert.equal(depo.seriSon('smm-SMM-2026'), 2, 'reddedilenler numara harcamadı');
});

test('müstahsil: tarih biçimi, ileri tarih, seri içinde tarih sırası; sıfır miktar her yazımda reddedilir', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'tedarikci', unvan: 'Hasan Kaya', vergiNo: '10000000146' }, mert, simdi);
  const g = { cariKodu: c.kod, tarih: '2026-11-10', tur: 'bitkisel' as const, borsaTescili: false, kalemler: [{ aciklama: 'Patates', miktar: '10', birim: 'KGM', birimFiyat: 1_000n }] };
  assert.throws(() => mustahsilDuzenle(depo, defter, { ...g, tarih: '2026-12-01' }, mert, simdi), hata('TARIH'));
  assert.throws(() => mustahsilDuzenle(depo, defter, { ...g, tarih: '2026-11-1' }, mert, simdi), hata('TARIH'));
  assert.equal(mustahsilDuzenle(depo, defter, g, mert, simdi).makbuz.no, 'MMK2026000000001');
  assert.throws(() => mustahsilDuzenle(depo, defter, { ...g, tarih: '2026-11-09' }, mert, simdi), hata('TARIH_SIRASI'));
  assert.equal(mustahsilDuzenle(depo, defter, g, mert, simdi).makbuz.no, 'MMK2026000000002');
  for (const miktar of ['0', '00', '0.0', '0.0000']) {
    assert.throws(() => mustahsilHesapla({ ...g, kalemler: [{ ...g.kalemler[0]!, miktar }] }), hata('MIKTAR'), miktar);
  }
  assert.equal(mustahsilHesapla({ ...g, kalemler: [{ ...g.kalemler[0]!, miktar: '0.5' }] }).brut, 500n);
});
