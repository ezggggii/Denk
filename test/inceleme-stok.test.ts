import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { stokKartiAc, stokHareketiYaz, stokDurumu, miktarOku as m, envanterYontemiYaz } from '../src/stok/stok.ts';
import { depoAc, depoTransferi } from '../src/stok/depolar.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, faturaIptalEt } from '../src/belge/fatura.ts';
import { satisBelgesiOlustur, teklifSonuclandir, sonrakiBelge, satisBelgesi } from '../src/satis/siparis.ts';

test('ortalama maliyetle yazılmış sonraki satıştan önceye tarihli hareket reddedilir (stok eksi değere düşmez)', () => {
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Kahve', birim: 'KGM', kdvOrani: 10n }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 100_000n, belge: 'A1' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-07', tur: 'giris', miktar: m('10'), tutar: 100_000n, belge: 'A3' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-10', tur: 'cikis', miktar: m('19'), belge: 'S1' }, mert);
  // Geriye tarihli pahalı alış: sonraki çıkışın maliyetini bayatlatır (önce: miktar 0, tutar -200.000).
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-05', tur: 'giris', miktar: m('10'), tutar: 300_000n, belge: 'A2' }, mert), hata('TARIH'));
  // Ortalamayla geriye tarihli çıkış: arada giriş (A3) olduğu için sonraki ortalamayı değiştirir.
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-05', tur: 'cikis', miktar: m('1'), belge: 'S0' }, mert), hata('TARIH'));
  // Tutarlı geriye tarihli çıkış (alış iadesi) da sonraki ortalamayı değiştirir.
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-08', tur: 'cikis', miktar: m('1'), tutar: 50_000n, belge: 'I0' }, mert), hata('TARIH'));
  // Aynı gün ve sonrası serbest.
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-10', tur: 'giris', miktar: m('10'), tutar: 300_000n, belge: 'A2' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-11', tur: 'cikis', miktar: m('11'), belge: 'S2' }, mert);
  const d = stokDurumu(depo, k.kod);
  assert.equal(d.miktar, 0n); assert.equal(d.tutar, 0n);
});

test('transfer ve tutarlı (iade/iptal) çıkışlar sonraki hareketleri kilitlemez; transfer de engellenmez', () => {
  const { depo, defter } = ortam();
  depoAc(depo, { kod: 'SUBE1', ad: 'Şube' }, mert);
  const k = stokKartiAc(depo, { ad: 'Kahve', birim: 'KGM', kdvOrani: 10n }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 100_000n, belge: 'A1' }, mert);
  depoTransferi(depo, { stokKodu: k.kod, tarih: '2026-11-10', kaynak: 'MERKEZ', hedef: 'SUBE1', miktar: m('2'), belge: 'TR1' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-11', tur: 'cikis', miktar: m('1'), tutar: 10_000n, belge: 'IADE1' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-05', tur: 'giris', miktar: m('1'), tutar: 10_000n, belge: 'A0' }, mert);
  // Ortalama maliyetli satıştan sonra, ondan önceye tarihli transfer toplam maliyeti değiştirmez.
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-20', kalemler: [{ aciklama: 'Kahve', miktar: '1', birim: 'KGM', birimFiyat: 20_000n, kdvOrani: 10n, stokKodu: k.kod }] }, mert, simdi);
  depoTransferi(depo, { stokKodu: k.kod, tarih: '2026-11-15', kaynak: 'MERKEZ', hedef: 'SUBE1', miktar: m('1'), belge: 'TR2' }, mert);
  faturaIptalEt(depo, defter, f.fatura.no, '2026-11-21', 'deneme', mert);
  assert.equal(stokDurumu(depo, k.kod).miktar, m('10'));
});

test('sürekli envanterde satılan malın maliyeti stok hesabına göre: 153→621, 152→620, 150→623', () => {
  const o = ortam();
  envanterYontemiYaz(o.depo, 'surekli', mert);
  for (const [hesap, beklenen] of [['153', '621'], ['152', '620'], ['150', '623'], ['157', '623']] as const) {
    const k = stokKartiAc(o.depo, { ad: `Mal ${hesap}`, birim: 'C62', kdvOrani: 20n, stokHesabi: hesap }, mert);
    stokHareketiYaz(o.depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('2'), tutar: 2_000n, belge: 'A' }, mert);
    const r = stokHareketiYaz(o.depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'cikis', miktar: m('1'), belge: 'S' }, mert, o.defter);
    assert.equal(r.fis!.satirlar[0]!.hesap, beklenen, hesap);
    assert.equal(r.fis!.satirlar[1]!.hesap, hesap);
  }
});

test('kısmen siparişe dönüşmüş teklif kalanıyla yeniden siparişe dönüşür', () => {
  const { depo } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const kal = [{ aciklama: 'Kahve', miktar: '10', birim: 'KGM', birimFiyat: 20_000n, kdvOrani: 10n }];
  const t = satisBelgesiOlustur(depo, { tur: 'teklif', cariKodu: c.kod, tarih: '2026-11-02', kalemler: kal }, mert);
  teklifSonuclandir(depo, t.no, true, mert);
  sonrakiBelge(depo, t.no, 'siparis', '2026-11-03', mert, ['4']);
  assert.equal(satisBelgesi(depo, t.no)!.durum, 'kismi');
  const s2 = sonrakiBelge(depo, t.no, 'siparis', '2026-11-04', mert);
  assert.equal(s2.kalemler[0]!.miktar, '6');
  assert.equal(satisBelgesi(depo, t.no)!.durum, 'tamam');
  assert.throws(() => sonrakiBelge(depo, t.no, 'siparis', '2026-11-05', mert), hata('DURUM'));
});
