import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { xbrlGlUret, envanterXml, beratUret, beratDogrula, edefterDogrula, type YazilimKimligi } from '../src/edefter/edefter.ts';
import { ayristir, kanonikBelge, imzaDogrula, xadesImzala, ilk, metinOf, elemanlar } from '../src/edefter/imza.ts';
import { testMuhru, gibOrnegi } from './yardim/muhur.ts';

const YB = '1234567808-201804-YB-000000.xml';
const yaz: YazilimKimligi = { ureticiNo: '1234567890', uretici: 'Denk', uygulama: 'Denk e-Defter', surum: '1.0' };

test('GİB örnek beratının gerçek imzası bizim kanonikleştirmemizle doğrulanır; tek kuruş değişince bozulur', () => {
  const xml = gibOrnegi(YB);
  const r = imzaDogrula(xml);
  assert.deepEqual(r.hatalar, []);
  assert.equal(r.sertifika!.konu, 'CN=Test Kurum Sekiz, serialNumber=1234567808');
  assert.deepEqual(beratDogrula(xml, YB), []);
  assert.deepEqual(imzaDogrula(xml.replace('>42373<', '>42374<')).hatalar, ['Özet tutmuyor: belge']);
  assert.ok(imzaDogrula(xml.replace('2018-10-12T15:08:42.829', '2018-10-12T15:08:43.829')).hatalar.includes('Özet tutmuyor: #Prop_Id_4616f080-1126-4c6d-b127-76a0f72364e9'));
});

test('kanonik XML: boş eleman açılır, nitelikler sıralanır, ad alanı tekrarı atılır, CRLF normalleşir', () => {
  const b = ayristir('<?xml version="1.0"?>\r\n<!-- y --><a xmlns:z="u:z" xmlns="u:d" b="2" z:c="3" a="1"><z:e xmlns:z="u:z"/>t&amp;&#x41;\r\n</a>');
  assert.equal(kanonikBelge(b), '<a xmlns="u:d" xmlns:z="u:z" a="1" b="2" z:c="3"><z:e></z:e>t&amp;A\n</a>');
  assert.equal(kanonikBelge(b, { yorumlar: true }), '<!-- y -->\n<a xmlns="u:d" xmlns:z="u:z" a="1" b="2" z:c="3"><z:e></z:e>t&amp;A\n</a>');
});

function kur() {
  const o = ortam({ binaNo: '1', postaKodu: '34710', telefon: '02160000000', eposta: 'info@lezzet.test', nace: '56.10.01', webSitesi: 'lezzet.test', musavir: { ad: 'SMMM Deneme', sozlesme: 'SMMM sözleşmesi, 2026-01-01' } });
  o.defter.kaydet({ tarih: '2026-10-01', aciklama: 'Sermaye', satirlar: [{ hesap: '102', borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  const c = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  satisFaturasiKes(o.depo, o.defter, { cariKodu: c.kod, tarih: '2026-10-05', kalemler: [{ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 20n }] }, mert, simdi);
  satisFaturasiKes(o.depo, o.defter, { cariKodu: c.kod, tarih: '2026-10-20', kalemler: [{ aciklama: 'Hizmet', miktar: '2', birim: 'C62', birimFiyat: 50_000n, kdvOrani: 20n }] }, mert, simdi);
  o.defter.donemKilitle('2026-10', mm, 'Ekim kapandı');
  return o;
}

test('defter mühürle imzalanır, berat üretilir ve imzalanır; GİB berat kurallarına uyar', async () => {
  const { depo } = kur();
  const muhur = testMuhru();
  const z = new Date('2026-11-10T09:00:00Z');
  let y;
  try { y = xbrlGlUret(depo, '2026-10', 'Y', z, yaz); } catch (e) { assert.fail(`Yevmiye üretilemedi: ${(e as Error).message}`); }
  const iy = await xadesImzala(y.xml, muhur, z);
  assert.deepEqual(imzaDogrula(iy).hatalar, []);
  assert.deepEqual(edefterDogrula(iy, 'Y', y.dosyaAdi), []);
  assert.equal(imzaDogrula(iy).imzaZamani, '2026-11-10T12:00:00.000+03:00');
  // İmzalı defter değişirse imza bozulur
  assert.ok(!imzaDogrula(iy.replace('Yıldız', 'Yildiz')).gecerli);
  await assert.rejects(xadesImzala(iy, muhur, z), /zaten imzalı/);

  const yb = beratUret(depo, iy, y.dosyaAdi, z);
  assert.match(yb.dosyaAdi, /-202610-YB-000000\.xml$/);
  const iyb = await xadesImzala(yb.xml, muhur, z);
  assert.deepEqual(beratDogrula(iyb, yb.dosyaAdi), []);
  const b = ayristir(iyb), xbrl = ilk(b.kok, 'xbrl');
  // Kökteki imza değeri defterin imza değeri
  assert.equal(metinOf(elemanlar(b.kok, 'SignatureValue')[0]), imzaDogrula(iy).imzaDegeri);
  assert.equal(metinOf(ilk(xbrl, 'context', 'entity', 'segment', 'numberOfEntries')), String(y.maddeSayisi));
  // Vergi detayı: 600 alacak 2.000,00; 391 alacak 400,00; diğerleri 0
  const vd = new Map(elemanlar(ilk(xbrl, 'accountingEntries', 'entryHeader')!, 'entryDetail').map(d => [metinOf(ilk(d, 'account', 'accountMainID')) + metinOf(ilk(d, 'debitCreditCode')), metinOf(ilk(d, 'amount'))]));
  assert.equal(vd.get('600C'), '2000.00');
  assert.equal(vd.get('391C'), '400.00');
  assert.equal(vd.get('191D'), '0.00');
  // İmzasız ya da bozuk imzalı defterden berat üretilmez
  assert.throws(() => beratUret(depo, y.xml, y.dosyaAdi, z), /imza/i);

  // Büyük defter beratı: numberOfEntries yok
  const k = xbrlGlUret(depo, '2026-10', 'K', z, yaz);
  const kb = beratUret(depo, await xadesImzala(k.xml, muhur, z), k.dosyaAdi, z);
  assert.deepEqual(beratDogrula(await xadesImzala(kb.xml, muhur, z), kb.dosyaAdi), []);
  assert.ok(!kb.xml.includes('numberOfEntries'));

  // Envanter beratı: kök envanter:berat, vergi detayı yok
  const e = envanterXml(depo, '2026-10-31', z, yaz);
  const eb = beratUret(depo, await xadesImzala(e.xml, muhur, z), e.dosyaAdi, z);
  assert.match(eb.xml, /<envanter:berat /);
  assert.deepEqual(beratDogrula(await xadesImzala(eb.xml, muhur, z), eb.dosyaAdi), []);
});
