import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { ublCoz } from '../src/ebelge/ubl.ts';
import { xmlOku, bul, hepsi, metin, t, kacis } from '../src/ebelge/xml.ts';
import { ebelgeHazirla } from '../src/ebelge/entegrator.ts';

test('UBL: vergi numarasız e-Arşiv alıcısı 11111111111 TCKN şemasıyla ve kişi bloğuyla yazılır', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Nur Demir' }, mert, simdi);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: [
    { aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 1000n, kdvOrani: 20n },
  ] }, mert, simdi).fatura;
  const d = xmlOku(ebelgeHazirla(depo, f.no, mert, simdi).xml);
  const p = bul(d, 'AccountingCustomerParty/Party');
  const id = bul(p, 'PartyIdentification/ID')!;
  assert.equal(id.metin, '11111111111');
  assert.equal(id.nitelik.schemeID, 'TCKN');
  assert.equal(bul(p, 'PartyName'), undefined);
  assert.equal(metin(p, 'Person/FamilyName'), 'Demir');
  assert.equal(ublCoz(ebelgeHazirla(depo, f.no, mert, simdi).xml).alici.unvan, 'Ayşe Nur Demir');
});

test('UBL: iskontolu kalemde satır AllowanceCharge yazılır, TaxTotal öncesinde; iskontosuz kalemde yazılmaz', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Kafe', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: [
    { aciklama: 'Kitap', miktar: '2.5', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 10n, iskonto: '10' },
    { aciklama: 'Defter', miktar: '3', birim: 'C62', birimFiyat: 333n, kdvOrani: 20n, iskonto: '2.5' },
    { aciklama: 'Kalem', miktar: '1', birim: 'C62', birimFiyat: 500n, kdvOrani: 20n },
  ] }, mert, simdi).fatura;
  const xml = ebelgeHazirla(depo, f.no, mert, simdi).xml;
  const [l1, l2, l3] = hepsi(xmlOku(xml), 'InvoiceLine');
  assert.equal(metin(l1, 'AllowanceCharge/ChargeIndicator'), 'false');
  assert.equal(metin(l1, 'AllowanceCharge/MultiplierFactorNumeric'), '0.1');
  assert.equal(metin(l1, 'AllowanceCharge/BaseAmount'), '250.00');
  assert.equal(metin(l1, 'AllowanceCharge/Amount'), '25.00');
  assert.equal(metin(l1, 'LineExtensionAmount'), '225.00');
  const sira = l1!.cocuk.map(x => x.ad);
  assert.ok(sira.indexOf('LineExtensionAmount') < sira.indexOf('AllowanceCharge') && sira.indexOf('AllowanceCharge') < sira.indexOf('TaxTotal'));
  assert.equal(metin(l2, 'AllowanceCharge/MultiplierFactorNumeric'), '0.025');
  assert.equal(metin(l2, 'AllowanceCharge/BaseAmount'), '9.99');
  assert.equal(f.kalemler[1]!.matrah + 25n, 999n); // 9.99 × %2.5 = 0.2497 → 0.25
  assert.equal(metin(l2, 'AllowanceCharge/Amount'), '0.25');
  assert.equal(bul(l3, 'AllowanceCharge'), undefined);
  // Geri okuma bozulmaz
  assert.deepEqual(ublCoz(xml).uyarilar, []);
});

const gelen = (satirVergi: string, belgeVergi: string, matrah: string, odenecek: string) => `<?xml version="1.0"?>
<Invoice xmlns:cac="a" xmlns:cbc="b"><cbc:ID>ABC2026000000001</cbc:ID><cbc:UUID>u</cbc:UUID><cbc:IssueDate>2026-11-02</cbc:IssueDate>
<cac:TaxTotal>${belgeVergi}</cac:TaxTotal>
<cac:LegalMonetaryTotal><cbc:TaxExclusiveAmount currencyID="TRY">${matrah}</cbc:TaxExclusiveAmount><cbc:PayableAmount currencyID="TRY">${odenecek}</cbc:PayableAmount></cac:LegalMonetaryTotal>
<cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="C62">1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="TRY">${matrah}</cbc:LineExtensionAmount>
<cac:TaxTotal>${satirVergi}</cac:TaxTotal><cac:Item><cbc:Name>Oda</cbc:Name></cac:Item><cac:Price><cbc:PriceAmount currencyID="TRY">${matrah}</cbc:PriceAmount></cac:Price></cac:InvoiceLine></Invoice>`;
const alt = (matrah: string, tutar: string, oran: string, kod: string) =>
  `<cac:TaxSubtotal><cbc:TaxableAmount>${matrah}</cbc:TaxableAmount><cbc:TaxAmount>${tutar}</cbc:TaxAmount><cbc:Percent>${oran}</cbc:Percent><cac:TaxCategory><cac:TaxScheme><cbc:Name>x</cbc:Name><cbc:TaxTypeCode>${kod}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`;

test('ublCoz: konaklama vergisi + KDV olan kalemde KDV yalnız 0015 alt toplamından okunur', () => {
  // 1000 TL oda: %2 konaklama vergisi 20, KDV %10 matrahı 1020 → 102
  const vergi = '<cbc:TaxAmount>122.00</cbc:TaxAmount>' + alt('1000.00', '20.00', '2', '0059') + alt('1020.00', '102.00', '10', '0015');
  const o = ublCoz(gelen(vergi, vergi, '1000.00', '1122.00'));
  assert.equal(o.kalemler[0]!.kdv, 10200n);
  assert.equal(o.kalemler[0]!.kdvOrani, 10n);
  assert.equal(o.toplam.kdv, 10200n);
  assert.ok(o.uyarilar.some(u => u.includes('0059')), o.uyarilar.join('|'));
});

test('ublCoz: ÖTV önce yazılmış olsa da KDV oranı 0015 alt toplamından alınır', () => {
  const vergi = '<cbc:TaxAmount>300.00</cbc:TaxAmount>' + alt('1000.00', '100.00', '10', '0071') + alt('1000.00', '200.00', '20', '0015');
  const o = ublCoz(gelen(vergi, vergi, '1000.00', '1300.00'));
  assert.equal(o.kalemler[0]!.kdvOrani, 20n);
  assert.equal(o.kalemler[0]!.kdv, 20000n);
  assert.equal(o.toplam.kdv, 20000n);
  assert.ok(o.uyarilar.some(u => u.includes('0071')));
});

test('ublCoz: yalnız KDV olan kalem eskisi gibi okunur', () => {
  const vergi = '<cbc:TaxAmount>200.00</cbc:TaxAmount>' + alt('1000.00', '200.00', '20', '0015');
  const o = ublCoz(gelen(vergi, vergi, '1000.00', '1200.00'));
  assert.equal(o.kalemler[0]!.kdv, 20000n);
  assert.deepEqual(o.uyarilar, []);
});

test('xmlOku: kesik yorum, işlem talimatı, CDATA, bildirim sonsuz döngüye girmez, hata verir', () => {
  for (const x of ['<a><!-- yorum', '<?xml version="1.0"', '<a><![CDATA[abc', '<!DOCTYPE a', '<a><!x']) {
    assert.throws(() => xmlOku(x), /XML kapanmamış/, x);
  }
  assert.throws(() => xmlOku('<a>&#x110000;</a>'), /XML geçersiz karakter/);
  assert.throws(() => xmlOku('<a b="&#99999999;"/>'), /XML geçersiz karakter/);
  assert.equal(xmlOku('<a>&#x1F600;<![CDATA[<b>]]><!-- y --></a>').metin, '😀<b>');
});

test('kacis: XML 1.0 dışı denetim karakterleri atılır, sekme/satır sonu kalır', () => {
  assert.equal(kacis('a\x00b\x07c\x0B\x0C\x1Fd\te\nf\rg&'), 'abcd\te\nf\rg&amp;');
  assert.equal(xmlOku(t('x', 'ad\x01soyad')).metin, 'adsoyad');
});
