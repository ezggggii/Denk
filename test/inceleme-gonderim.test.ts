import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, faturaIptalEt } from '../src/belge/fatura.ts';
import { satisBelgesiOlustur, irsaliyeIptal } from '../src/satis/siparis.ts';
import { TestEntegratoru, ebelgeHazirla, ebelgeGonder, ebelgeOku, yenidenDene, durumlariGuncelle } from '../src/ebelge/entegrator.ts';
import { eIrsaliyeHazirla, ekBelgeGonder, ekBelgeleriIsle, ekBelgeOku } from '../src/ebelge/ekbelge.ts';
import type { SevkBilgisi } from '../src/ebelge/irsaliye.ts';

const kalem = [{ aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 1000n, kdvOrani: 20n }];
const sonra = (dk: number) => new Date(simdi.getTime() + dk * 60_000);

function faturaOrtami() {
  const o = ortam();
  const c = cariAc(o.depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const kes = (t: string) => satisFaturasiKes(o.depo, o.defter, { cariKodu: c.kod, tarih: t, kalemler: kalem }, mert, simdi).fatura.no;
  return { ...o, kes, ent: new TestEntegratoru() };
}

test('e-Fatura: hazırlandıktan sonra iptal edilen fatura gönderilmez, kayıt iptal olur', async () => {
  const { depo, defter, kes, ent } = faturaOrtami();
  const no = kes('2026-11-02');
  ebelgeHazirla(depo, no, mert, simdi);
  faturaIptalEt(depo, defter, no, '2026-11-02', 'hata', mert);
  await assert.rejects(ebelgeGonder(depo, ent, no, mert, simdi), hata('IPTAL'));
  assert.equal(ent.gonderimSayisi, 0);
  assert.equal(ebelgeOku(depo, no)!.durum, 'iptal');
});

test('e-Fatura: geçici hatadan sonra iptal edilen fatura yeniden denemede gönderilmez', async () => {
  const { depo, defter, kes, ent } = faturaOrtami();
  const no = kes('2026-11-02');
  ent.ariza = 'mesgul';
  assert.equal((await ebelgeGonder(depo, ent, no, mert, simdi)).durum, 'hata');
  ent.ariza = undefined;
  faturaIptalEt(depo, defter, no, '2026-11-02', 'hata', mert);
  const once = ent.gonderimSayisi;
  await yenidenDene(depo, ent, mert, sonra(10));
  assert.equal(ent.gonderimSayisi, once);
  assert.equal(ent.giden.size, 0);
  assert.equal(ebelgeOku(depo, no)!.durum, 'iptal');
  assert.equal((await yenidenDene(depo, ent, mert, sonra(20))).denenen, 0, 'iptal kayıt bir daha denenmez');
});

test('e-Fatura: belirsiz + iptal; entegratör biliyorsa durumu alınır, bilmiyorsa gönderilmez', async () => {
  const { depo, defter, kes, ent } = faturaOrtami();
  // Gitti ama cevap gelmedi, sonra iptal edildi: entegratörden durum alınır (gönderim yok).
  const a = kes('2026-11-02');
  ent.ariza = 'cevapsiz';
  await ebelgeGonder(depo, ent, a, mert, simdi);
  // Hiç gitmedi, sonra iptal edildi: entegratör bilmiyor, yükleme yapılmaz.
  const b = kes('2026-11-03');
  ent.ariza = 'kopuk';
  await ebelgeGonder(depo, ent, b, mert, simdi);
  ent.ariza = undefined;
  faturaIptalEt(depo, defter, a, '2026-11-03', 'hata', mert);
  faturaIptalEt(depo, defter, b, '2026-11-03', 'hata', mert);
  const once = ent.gonderimSayisi;
  await yenidenDene(depo, ent, mert, simdi);
  assert.equal(ent.gonderimSayisi, once);
  assert.equal(ebelgeOku(depo, a)!.durum, 'teslim');
  assert.equal(ebelgeOku(depo, b)!.durum, 'iptal');
  assert.equal(ent.giden.size, 1);
});

test('e-Fatura: geçici hata işaretleri başarılı gönderimden sonra kalmaz; sonradan gelen hata her gece yeniden gönderilmez', async () => {
  const { depo, kes, ent } = faturaOrtami();
  const no = kes('2026-11-02');
  ent.ariza = 'mesgul';
  await ebelgeGonder(depo, ent, no, mert, simdi);
  ent.ariza = undefined;
  await yenidenDene(depo, ent, mert, sonra(2));
  const k = ebelgeOku(depo, no)!;
  assert.equal(k.durum, 'gonderildi');
  assert.equal(k.geciciHata, undefined); assert.equal(k.sonrakiDeneme, undefined);
  // Entegratör sonradan belgeyi hatalı bildirir (GİB reddi): kalıcı hata, otomatik yeniden gönderilmez.
  ent.giden.get(k.ettn)!.durum = 'hata';
  await durumlariGuncelle(depo, ent, sonra(60));
  assert.equal(ebelgeOku(depo, no)!.durum, 'hata');
  const once = ent.gonderimSayisi;
  assert.equal((await yenidenDene(depo, ent, mert, sonra(24 * 60))).denenen, 0);
  assert.equal(ent.gonderimSayisi, once);
});

const sevk: SevkBilgisi = {
  soforler: [{ ad: 'Ahmet', soyad: 'Yılmaz', tckn: '10000000146' }], plaka: '34ABC123',
  teslimAdresi: { ilce: 'Bornova', il: 'İzmir', postaKodu: '35040' }, sevkSaati: '14:30:00',
};

function irsaliyeOrtami() {
  const o = ortam({ eIrsaliye: true, postaKodu: '34710' });
  const c = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Kafe Ltd.', vergiNo: '9876543217', il: 'İzmir', ilce: 'Bornova' }, mert, simdi);
  const yeni = (t: string) => satisBelgesiOlustur(o.depo, { tur: 'irsaliye', cariKodu: c.kod, tarih: t, sevkTarihi: t, kalemler: [{ aciklama: 'Süt', miktar: '1', birim: 'LTR', birimFiyat: 3_990n, kdvOrani: 1n }] }, mert).no;
  const ent = new TestEntegratoru();
  ent.irsaliyeKullanicilari.add('9876543217');
  return { ...o, yeni, ent };
}

test('e-İrsaliye: hazırlandıktan sonra iptal edilen irsaliye gönderilmez', async () => {
  const { depo, yeni, ent } = irsaliyeOrtami();
  const no = yeni('2026-11-04');
  eIrsaliyeHazirla(depo, no, sevk, mert, simdi);
  irsaliyeIptal(depo, no, '2026-11-04', 'vazgeçildi', mert);
  await assert.rejects(ekBelgeGonder(depo, ent, 'e-irsaliye', no, mert, simdi), hata('IPTAL'));
  assert.equal(ent.gonderimSayisi, 0);
  assert.equal(ekBelgeOku(depo, 'e-irsaliye', no)!.durum, 'iptal');
});

test('e-İrsaliye: belirsiz kalan ve iptal edilen irsaliyeyi gece işi yüklemez; ulaşmışsa durumu alınır', async () => {
  const { depo, yeni, ent } = irsaliyeOrtami();
  const a = yeni('2026-11-04'), b = yeni('2026-11-05');
  eIrsaliyeHazirla(depo, a, sevk, mert, simdi); eIrsaliyeHazirla(depo, b, sevk, mert, simdi);
  ent.ariza = 'kopuk';
  assert.equal((await ekBelgeGonder(depo, ent, 'e-irsaliye', a, mert, simdi)).durum, 'belirsiz');
  ent.ariza = 'cevapsiz';
  assert.equal((await ekBelgeGonder(depo, ent, 'e-irsaliye', b, mert, simdi)).durum, 'belirsiz');
  ent.ariza = undefined;
  irsaliyeIptal(depo, a, '2026-11-05', 'vazgeçildi', mert);
  irsaliyeIptal(depo, b, '2026-11-05', 'vazgeçildi', mert);
  const once = ent.gonderimSayisi;
  await ekBelgeleriIsle(depo, ent, mert, simdi);
  assert.equal(ent.gonderimSayisi, once);
  assert.equal(ekBelgeOku(depo, 'e-irsaliye', a)!.durum, 'iptal');
  assert.equal(ekBelgeOku(depo, 'e-irsaliye', b)!.durum, 'teslim', 'entegratöre ulaşmış belgenin durumu alınır');
  assert.equal((await ekBelgeleriIsle(depo, ent, mert, sonra(60))).denenen, 0);
});

test('e-İrsaliye: geçici hata işaretleri başarılı gönderimden sonra kalmaz', async () => {
  const { depo, yeni, ent } = irsaliyeOrtami();
  const no = yeni('2026-11-04');
  eIrsaliyeHazirla(depo, no, sevk, mert, simdi);
  ent.ariza = 'mesgul';
  assert.equal((await ekBelgeGonder(depo, ent, 'e-irsaliye', no, mert, simdi)).geciciHata, true);
  ent.ariza = undefined;
  await ekBelgeleriIsle(depo, ent, mert, sonra(2));
  const k = ekBelgeOku(depo, 'e-irsaliye', no)!;
  assert.equal(k.durum, 'teslim');
  assert.equal(k.geciciHata, undefined); assert.equal(k.sonrakiDeneme, undefined);
  ent.ekGiden.get(k.ettn)!.durum = 'hata';
  // Entegratör sonradan hatalı bildirir: kalıcıdır, yeniden yüklenmez.
  await ekBelgeleriIsle(depo, ent, mert, sonra(60));
  assert.equal(ekBelgeOku(depo, 'e-irsaliye', no)!.durum, 'hata');
  const once = ent.gonderimSayisi;
  assert.equal((await ekBelgeleriIsle(depo, ent, mert, sonra(24 * 60))).denenen, 0);
  assert.equal(ent.gonderimSayisi, once);
});
