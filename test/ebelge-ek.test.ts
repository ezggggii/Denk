import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, asistan, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { satisBelgesiOlustur } from '../src/satis/siparis.ts';
import { smmDuzenle } from '../src/belge/smm.ts';
import { mustahsilDuzenle, mustahsilHesapla } from '../src/belge/mustahsil.ts';
import { stopajKayitlari } from '../src/vergi/muhtasar.ts';
import { belgeTuru } from '../src/edefter/edefter.ts';
import { xmlOku, metin, bul, hepsi } from '../src/ebelge/xml.ts';
import { irsaliyeDogrula, irsaliyeCoz, plakaDuzelt, type SevkBilgisi } from '../src/ebelge/irsaliye.ts';
import { makbuzDogrula } from '../src/ebelge/makbuz.ts';
import { TestEntegratoru } from '../src/ebelge/entegrator.ts';
import { eIrsaliyeHazirla, eSmmHazirla, eMmHazirla, ekBelgeGonder, ekBelgeleriIsle, ekBelgeOku } from '../src/ebelge/ekbelge.ts';
import { NesEntegratoru } from '../src/ebelge/nes.ts';
import { NilveraEntegratoru } from '../src/ebelge/nilvera.ts';

const sevk: SevkBilgisi = {
  soforler: [{ ad: 'Ahmet Can', soyad: 'Yılmaz', tckn: '10000000146' }], plaka: '34 abc 123', dorsePlakalari: ['34 DR 4088'],
  teslimAdresi: { adres: 'Atatürk Cd. 5', ilce: 'Bornova', il: 'İzmir', postaKodu: '35040' }, sevkSaati: '14:30:00', siparis: { no: 'SIP2026000000001', tarih: '2026-11-01' },
};

function irsaliyeOrtami(eIrsaliye = true) {
  const o = ortam({ eIrsaliye, postaKodu: '34710' });
  const c = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Kafe Ltd.', vergiNo: '9876543217', il: 'İzmir', ilce: 'Bornova' }, mert, simdi);
  const irs = satisBelgesiOlustur(o.depo, { tur: 'irsaliye', cariKodu: c.kod, tarih: '2026-11-04', sevkTarihi: '2026-11-04', kalemler: [
    { aciklama: 'Kahve çekirdeği 1 kg', miktar: '12', birim: 'C62', birimFiyat: 45_000n, kdvOrani: 10n, stokKodu: 'KHV1' },
    { aciklama: 'Süt', miktar: '2.5', birim: 'LTR', birimFiyat: 3_990n, kdvOrani: 1n },
  ] }, mert);
  return { ...o, c, irs };
}

ornek(['e-irsaliye', 'E-IRSALIYE'], 'e-İrsaliye: GİB kurallarına uygun DespatchAdvice üretilir', () => {
  const { depo, irs } = irsaliyeOrtami();
  const k = eIrsaliyeHazirla(depo, irs.no, sevk, mert, simdi);
  assert.equal(eIrsaliyeHazirla(depo, irs.no, sevk, mert, simdi).ettn, k.ettn, 'ETTN bir kez verilir');
  assert.deepEqual(irsaliyeDogrula(k.xml), []);
  const d = xmlOku(k.xml);
  assert.equal(d.ad, 'DespatchAdvice');
  assert.equal(metin(d, 'ProfileID'), 'TEMELIRSALIYE'); assert.equal(metin(d, 'DespatchAdviceTypeCode'), 'SEVK');
  assert.equal(metin(d, 'CustomizationID'), 'TR1.2.1'); assert.equal(metin(d, 'ID'), irs.no);
  assert.equal(metin(d, 'IssueTime'), '12:00:00', 'Türkiye saati (UTC+3)');
  assert.equal(metin(d, 'Shipment/ShipmentStage/TransportMeans/RoadTransport/LicensePlateID'), '34ABC123');
  assert.equal(bul(d, 'Shipment/TransportHandlingUnit/TransportEquipment/ID')?.nitelik.schemeID, 'DORSEPLAKA');
  assert.equal(metin(d, 'Shipment/Delivery/DeliveryAddress/PostalZone'), '35040');
  assert.equal(metin(d, 'Shipment/Delivery/Despatch/ActualDespatchTime'), '14:30:00');
  assert.equal(metin(d, 'Shipment/GoodsItem/ValueAmount'), '5499.75', '12 × 450 + 2,5 × 39,90');
  assert.equal(hepsi(d, 'DespatchLine').length, 2);
  const o = irsaliyeCoz(k.xml);
  assert.equal(o.gonderici.vkn, '1234567890'); assert.equal(o.alici.vkn, '9876543217');
  assert.deepEqual(o.satirlar.map(s => [s.miktar, s.birim]), [['12', 'C62'], ['2.5', 'LTR']]);
  assert.equal(plakaDuzelt('06 dr-4077'), '06DR4077');
  // Entegratörde IRS serisi otomatik numaralıysa (NES test hesabı) başka seriyle kesilir
  const c2 = satisBelgesiOlustur(depo, { tur: 'irsaliye', cariKodu: irs.cariKodu, tarih: '2026-11-05', sevkTarihi: '2026-11-05', seri: 'DNK', kalemler: [{ aciklama: 'Süt', miktar: '1', birim: 'LTR', birimFiyat: 3_990n, kdvOrani: 1n }] }, mert);
  assert.equal(c2.no, 'DNK2026000000001');
  assert.deepEqual(irsaliyeDogrula(eIrsaliyeHazirla(depo, c2.no, sevk, mert, simdi).xml), []);
  assert.throws(() => satisBelgesiOlustur(depo, { tur: 'irsaliye', cariKodu: irs.cariKodu, tarih: '2026-11-05', sevkTarihi: '2026-11-05', seri: 'dn', kalemler: [] }, mert), hata('SERI'));
});

test('e-İrsaliye: şematron kuralları hatalı belgeyi yakalar', () => {
  const { depo, irs } = irsaliyeOrtami();
  // Şoför de taşıyıcı da yok
  assert.throws(() => eIrsaliyeHazirla(depo, irs.no, { ...sevk, soforler: [], plaka: undefined } as SevkBilgisi, mert, simdi), /Şoför ya da taşıyıcı/);
  // Şoför var, plaka yok
  assert.throws(() => eIrsaliyeHazirla(depo, irs.no, { ...sevk, plaka: undefined } as SevkBilgisi, mert, simdi), /plakası zorunlu/);
  // Plaka biçimi, posta kodu
  assert.throws(() => eIrsaliyeHazirla(depo, irs.no, { ...sevk, plaka: '99ABC1' }, mert, simdi), /Plaka biçimi/);
  assert.throws(() => eIrsaliyeHazirla(depo, irs.no, { ...sevk, teslimAdresi: { ...sevk.teslimAdresi, postaKodu: '99100' } }, mert, simdi), /posta kodu/);
  // Taşıyıcı firmayla (şoför yok) geçerli
  const k = eIrsaliyeHazirla(depo, irs.no, { teslimAdresi: sevk.teslimAdresi, sevkSaati: '09:00:00', tasiyici: { vkn: '1288331523', unvan: 'CCC Lojistik A.Ş.', il: 'Çorum' } }, mert, simdi);
  assert.deepEqual(irsaliyeDogrula(k.xml), []);
  assert.match(k.xml, /<cac:CarrierParty>/);
  // Elle bozulan belge
  const bozuk = k.xml.replace(/<cbc:ID>IRS/, '<cbc:ID>IR').replace('TR1.2.1', 'TR1.3').replace(/<cbc:Name>Kahve[^<]*<\/cbc:Name>/, '<cbc:Name></cbc:Name>');
  const h = irsaliyeDogrula(bozuk);
  assert.ok(h.some(x => /numarası/.test(x)) && h.some(x => /CustomizationID/.test(x)) && h.some(x => /mal adı/.test(x)), h.join('|'));
  // Firma e-İrsaliye kullanıcısı değilse
  const b = irsaliyeOrtami(false);
  assert.throws(() => eIrsaliyeHazirla(b.depo, b.irs.no, sevk, mert, simdi), hata('FIRMA'));
});

test('e-İrsaliye gönderimi: alıcı kayıtlı değilse kâğıt irsaliye, belirsiz gönderim tekrarlanmaz, mükerrer korunur', async () => {
  const { depo, irs } = irsaliyeOrtami();
  const ent = new TestEntegratoru();
  eIrsaliyeHazirla(depo, irs.no, sevk, mert, simdi);
  await assert.rejects(ekBelgeGonder(depo, ent, 'e-irsaliye', irs.no, asistan, simdi), hata('YETKI'));
  let k = await ekBelgeGonder(depo, ent, 'e-irsaliye', irs.no, mert, simdi);
  assert.equal(k.durum, 'hata'); assert.match(k.gecmis.at(-1)!.aciklama!, /kâğıt irsaliye/);
  ent.irsaliyeKullanicilari.add('9876543217');
  ent.ariza = 'cevapsiz';
  k = await ekBelgeGonder(depo, ent, 'e-irsaliye', irs.no, mert, simdi);
  assert.equal(k.durum, 'belirsiz');
  ent.ariza = undefined;
  const once = ent.gonderimSayisi;
  k = await ekBelgeGonder(depo, ent, 'e-irsaliye', irs.no, mert, simdi);
  assert.equal(k.durum, 'teslim'); assert.equal(ent.gonderimSayisi, once, 'entegratöre ulaşmış belge yeniden gönderilmez');
  assert.equal(ent.ekGiden.get(k.ettn)!.etiket, 'urn:mail:irsaliyepk@9876543217');
  await assert.rejects(ekBelgeGonder(depo, ent, 'e-irsaliye', irs.no, mert, simdi), hata('GONDERILDI'));
});

ornek(['belge.mustahsil', 'MUSTAHSIL_STOPAJ', 'GVK-94'], 'müstahsil makbuzu: kesinti oranı, kayıt, muhtasar, e-Defter belge türü', () => {
  const { depo, defter } = ortam();
  const ciftci = cariAc(depo, { tur: 'tedarikci', unvan: 'Hasan Kaya', vergiNo: '10000000146', il: 'Niğde', ilce: 'Merkez' }, mert, simdi);
  const firma = cariAc(depo, { tur: 'tedarikci', unvan: 'Tarım Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Merkez kasa' }, mert, simdi);
  assert.equal(mustahsilHesapla({ tarih: '2026-11-10', tur: 'bitkisel', borsaTescili: false, kalemler: [{ aciklama: 'Patates', miktar: '1000', birim: 'KGM', birimFiyat: 1_250n }] }).stopaj, 50_000n, '%4');
  assert.equal(mustahsilHesapla({ tarih: '2026-11-10', tur: 'bitkisel', borsaTescili: true, kalemler: [{ aciklama: 'Buğday', miktar: '1000', birim: 'KGM', birimFiyat: 1_250n }] }).stopajOrani, 2);
  assert.throws(() => mustahsilHesapla({ tarih: '2026-11-10', tur: 'zirai-hizmet', borsaTescili: true, kalemler: [{ aciklama: 'Hasat', miktar: '1', birim: 'C62', birimFiyat: 100n }] }), hata('BORSA'));
  assert.throws(() => mustahsilDuzenle(depo, defter, { cariKodu: firma.kod, tarih: '2026-11-10', tur: 'bitkisel', borsaTescili: false, kalemler: [{ aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 100n }] }, mert), hata('KIMLIK'));
  const r = mustahsilDuzenle(depo, defter, { cariKodu: ciftci.kod, tarih: '2026-11-10', tur: 'hayvansal', borsaTescili: false, odemeHesabi: kasa.kod,
    kalemler: [{ aciklama: 'Büyükbaş hayvan', miktar: '5', birim: 'C62', birimFiyat: 3_500_000n }], kesintiler: { meraFonu: 35_000n, borsaTescilUcreti: 17_500n } }, mert);
  // 175.000 TL brüt: %2 stopaj 3.500, mera fonu 350, borsa 175 → net 170.975
  assert.equal(r.makbuz.no, 'MMK2026000000001');
  assert.deepEqual(r.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [
    ['153', 17_500_000n, 0n], ['360', 0n, 350_000n], ['360', 0n, 35_000n], ['339', 0n, 17_500n], [kasa.hesap, 0n, 17_097_500n],
  ]);
  assert.equal(r.makbuz.net, 17_097_500n);
  const st = stopajKayitlari(depo, '2026-11');
  assert.equal(st.length, 1); assert.equal(st[0]!.tur, 'zirai-urun'); assert.equal(st[0]!.stopaj, 350_000n);
  assert.deepEqual(belgeTuru(depo, r.fis), { tur: 'receipt', no: r.makbuz.no, tarih: '2026-11-10', aciklama: 'Müstahsil makbuzu' });
});

test('e-MM: CreditNote, SMS doğrulaması 05.11.2026 sonrası zorunlu; e-SMM: FreelancerVoucher', async () => {
  const { depo, defter } = ortam();
  const ciftci = cariAc(depo, { tur: 'tedarikci', unvan: 'Hasan Kaya', vergiNo: '10000000146', il: 'Niğde' }, mert, simdi);
  const kalem = [{ aciklama: 'Büyükbaş hayvan', miktar: '5', birim: 'C62', birimFiyat: 3_500_000n }, { aciklama: 'Süt', miktar: '100', birim: 'LTR', birimFiyat: 1_999n }];
  const eski = mustahsilDuzenle(depo, defter, { cariKodu: ciftci.kod, tarih: '2026-11-03', tur: 'hayvansal', borsaTescili: false, kalemler: kalem }, mert).makbuz;
  const yeni = mustahsilDuzenle(depo, defter, { cariKodu: ciftci.kod, tarih: '2026-11-10', tur: 'hayvansal', borsaTescili: false, kalemler: kalem, kesintiler: { meraFonu: 1_000n } }, mert).makbuz;
  assert.doesNotThrow(() => eMmHazirla(depo, eski.no, undefined, mert, simdi), 'SMS kuralından önceki makbuz');
  assert.throws(() => eMmHazirla(depo, yeni.no, undefined, mert, simdi), hata('SMS'));
  const sms = { telefon: '0 532 123 45 67', kod: '483920', saglayici: { ad: 'Örnek SMS Hizmeti', vkn: '1111111111' } };
  const k = eMmHazirla(depo, yeni.no, sms, mert, simdi);
  assert.deepEqual(makbuzDogrula(k.xml), []);
  const d = xmlOku(k.xml);
  assert.equal(d.ad, 'CreditNote'); assert.equal(metin(d, 'ProfileID'), 'EARSIVBELGE'); assert.equal(metin(d, 'CreditNoteTypeCode'), 'MUSTAHSILMAKBUZ');
  assert.equal(metin(d, 'AccountingCustomerParty/Party/Contact/Telephone'), '5321234567');
  assert.equal(metin(d, 'AccountingCustomerParty/Party/Contact/Name'), 'SMS');
  assert.equal(bul(d, 'AccountingSupplierParty/Party/Contact/OtherCommunication/ChannelCode')?.nitelik.name, 'SMS_PROVIDER');
  assert.deepEqual(hepsi(bul(d, 'TaxTotal'), 'TaxSubtotal').map(x => metin(x, 'TaxCategory/TaxScheme/TaxTypeCode')), ['0003', '9040']);
  assert.equal(metin(d, 'LegalMonetaryTotal/PayableAmount'), (Number(yeni.net) / 100).toFixed(2));
  const satirStopaj = hepsi(d, 'CreditNoteLine').reduce((a, l) => a + Math.round(Number(metin(l, 'TaxTotal/TaxAmount')) * 100), 0);
  assert.equal(BigInt(satirStopaj), yeni.stopaj, 'kalem kesintileri toplamla kuruşu kuruşuna aynı');
  assert.ok(makbuzDogrula(k.xml.replace('<cbc:Name>SMS</cbc:Name>', '<cbc:Name>X</cbc:Name>')).some(x => /SMS/.test(x)));

  const sirket = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const s = smmDuzenle(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-12', aciklama: 'Danışmanlık', brut: 1_000_000n, kdvOrani: 20n, stopajVar: true }, mert).smm;
  assert.equal(s.no, 'SMM2026000000001');
  const e = eSmmHazirla(depo, s.no, mert, simdi);
  assert.deepEqual(makbuzDogrula(e.xml), []);
  const x = xmlOku(e.xml);
  assert.equal(x.ad, 'FreelancerVoucher'); assert.equal(metin(x, 'ProfileID'), undefined);
  assert.equal(metin(x, 'FreelancerVoucherLegalMonetaryTotal/GrossWageAmount'), '10000.00');
  assert.equal(metin(x, 'FreelancerVoucherLegalMonetaryTotal/LineExtensionAmount'), '8000.00', 'net ücret: brüt - stopaj');
  assert.equal(metin(x, 'FreelancerVoucherLegalMonetaryTotal/PayableAmount'), '10000.00', 'brüt 10.000 + KDV 2.000 - stopaj 2.000');
  assert.ok(makbuzDogrula(e.xml.replace('<cbc:PayableAmount currencyID="TRY">10000.00', '<cbc:PayableAmount currencyID="TRY">12000.00')).some(y => /Ödenecek/.test(y)));

  const ent = new TestEntegratoru();
  assert.equal((await ekBelgeGonder(depo, ent, 'e-smm', s.no, mert, simdi)).durum, 'gonderildi');
  assert.equal((await ekBelgeGonder(depo, ent, 'e-mm', yeni.no, mert, simdi)).durum, 'gonderildi');
  ent.ekGiden.get(ekBelgeOku(depo, 'e-smm', s.no)!.ettn)!.durum = 'teslim';
  assert.equal((await ekBelgeleriIsle(depo, ent, mert, simdi)).guncellenen, 1);
  assert.equal(ekBelgeOku(depo, 'e-smm', s.no)!.durum, 'teslim');
});

test('NES ve Nilvera bağlayıcıları: doğru uçlar, etiketler ve mükerrer cevabı', async () => {
  const istekler: { yol: string; yontem: string; form?: Record<string, string> }[] = [];
  const sahte = (cevap: (yol: string) => Response): typeof fetch => async (u, init) => {
    const url = new URL(String(u));
    const form = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : 'DOSYA'])) : undefined;
    istekler.push({ yol: url.pathname + url.search, yontem: init?.method ?? 'GET', ...(form ? { form } : {}) });
    return cevap(url.pathname + url.search);
  };
  const json = (j: unknown, s = 200) => new Response(JSON.stringify(j), { status: s, headers: { 'Content-Type': 'application/json' } });
  const ettn = '0b1c2d3e-4f50-4617-8899-aabbccddeeff';
  const nes = new NesEntegratoru({ anahtar: 'x', fetch: sahte(y => {
    if (y.startsWith('/edespatch/v1/users/')) return json({ aliases: [{ alias: 'urn:mail:irsaliyepk@x', creationTime: '2026-01-01' }] });
    if (y === '/general/v1/edespatch/aliases/Gb') return json([{ id: '1', alias: 'urn:mail:irsaliyegb@biz', isDefault: true }]);
    if (y.endsWith('/uploads/document') && y.startsWith('/emm')) return json({ message: 'HATALI ISTEK', errors: [{ code: '422-15', description: 'RECORD_EXISTS', detail: `MMK2026000000001 | ${ettn}` }] }, 422);
    if (y.endsWith('/uploads/document')) return json({ uuid: ettn, documentNumber: 'IRS2026000000001' });
    if (y.startsWith('/edespatch/v1/outgoing/despatches/')) return json({ outgoingStatus: 'EnvelopeHasBeenTransferredToReceiverSuccessfully', despatchAnswer: 'Answered' });
    if (y.startsWith('/esmm/v1/vouchers?')) return json({ page: 1, pageSize: 1, totalCount: 1, data: [{ archiveDocumentStatus: 'Signed' }] });
    return new Response('', { status: 404 });
  }) });
  assert.deepEqual(await nes.irsaliyeKayitli('9876543217'), { kayitli: true, etiket: 'urn:mail:irsaliyepk@x', adaylar: ['urn:mail:irsaliyepk@x'] });
  assert.equal((await nes.ekBelgeGonder('e-irsaliye', '<x/>', ettn, 'urn:mail:irsaliyepk@x')).basarili, true);
  const yuk = istekler.find(i => i.yol === '/edespatch/v1/uploads/document')!;
  assert.equal(yuk.form!.SenderAlias, 'urn:mail:irsaliyegb@biz'); assert.equal(yuk.form!.ReceiverAlias, 'urn:mail:irsaliyepk@x');
  assert.equal((await nes.ekBelgeGonder('e-mm', '<x/>', ettn)).mukerrer, true);
  assert.equal(await nes.ekBelgeDurumu('e-irsaliye', ettn), 'kabul');
  assert.equal(await nes.ekBelgeDurumu('e-smm', ettn), 'teslim');
  assert.equal(await nes.ekBelgeDurumu('e-mm', ettn), undefined);

  istekler.length = 0;
  const nil = new NilveraEntegratoru({ anahtar: 'x', fetch: sahte(y => {
    if (y.startsWith('/general/GlobalCompany/Check/TaxNumber/')) return json([{ Name: 'urn:mail:defaultpk@x', Type: 'PK' }]);
    if (y.includes('/Send/Xml')) return json({ UUID: ettn, VoucherNumber: 'SMM2026000000001' });
    if (y.endsWith('/Status') && y.startsWith('/edespatch')) return json({ DespatchStatus: { Code: 'succeed' }, Answer: { AnswerCode: 'unknown' } });
    if (y.endsWith('/Status')) return json({ StatusCode: 'succeed', CancelStatus: false });
    return new Response('', { status: 404 });
  }) });
  assert.equal((await nil.irsaliyeKayitli('9876543217')).etiket, 'urn:mail:defaultpk@x');
  assert.ok(istekler[0]!.yol.endsWith('globalUserType=DespatchAdvice'));
  await nil.ekBelgeGonder('e-irsaliye', '<x/>', ettn, 'urn:mail:defaultpk@x');
  await nil.ekBelgeGonder('e-smm', '<x/>', ettn);
  await nil.ekBelgeGonder('e-mm', '<x/>', ettn);
  assert.deepEqual(istekler.slice(1).map(i => i.yol), ['/edespatch/Send/Xml?Alias=urn%3Amail%3Adefaultpk%40x', '/evoucher/Send/Xml', '/eproducer/Send/Xml']);
  assert.equal(await nil.ekBelgeDurumu('e-irsaliye', ettn), 'teslim');
  assert.equal(await nil.ekBelgeDurumu('e-mm', ettn), 'teslim');
});
