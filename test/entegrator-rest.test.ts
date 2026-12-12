import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { ebelgeHazirla, ebelgeGonder, ebelgeOku, durumlariGuncelle, gelenleriCek, ticariYanit, yenidenDene } from '../src/ebelge/entegrator.ts';
import { NilveraEntegratoru, nilveraEFaturaDurumu, nilveraEArsivDurumu } from '../src/ebelge/nilvera.ts';
import { NesEntegratoru, nesEFaturaDurumu, nesEArsivDurumu } from '../src/ebelge/nes.ts';
import { entegratorKur, ENTEGRATORLER } from '../src/ebelge/entegratorler.ts';
import { etiketSec, RestIstemci } from '../src/ebelge/rest.ts';
import { turkiyeSaati } from '../src/ebelge/entegrator.ts';
import { TestEntegratoru } from '../src/ebelge/entegrator.ts';

/** Sahte entegratör sunucusu: kayıtlı istekleri tutar, yönlendiriciye göre cevap verir. */
type Kayit = { yontem: string; yol: string; sorgu: URLSearchParams; yetki: string | null; form?: FormData; govde?: string };
function sahteSunucu(kok: string, yonlendir: (k: Kayit) => Promise<Response> | Response) {
  const kayitlar: Kayit[] = [];
  const f = (async (girdi: string | URL | Request, secenek: RequestInit = {}) => {
    const u = new URL(String(girdi));
    assert.equal(u.origin, kok, 'yalnız seçilen ortamın adresine gidilir');
    const h = new Headers(secenek.headers);
    const k: Kayit = { yontem: secenek.method ?? 'GET', yol: u.pathname, sorgu: u.searchParams, yetki: h.get('Authorization') };
    if (secenek.body instanceof FormData) k.form = secenek.body; else if (typeof secenek.body === 'string') k.govde = secenek.body;
    kayitlar.push(k);
    return yonlendir(k);
  }) as typeof fetch;
  return { f, kayitlar };
}
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
const bos = (status: number, metin = '') => new Response(metin, { status });

function faturalar() {
  const o = ortam();
  const kalem = [{ aciklama: 'Kahve', miktar: '1', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 20n }];
  const eFaturaCari = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Kafe', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const arsivCari = cariAc(o.depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const ef = satisFaturasiKes(o.depo, o.defter, { cariKodu: eFaturaCari.kod, tarih: '2026-11-02', kalemler: kalem }, mert, simdi).fatura.no;
  const ea = satisFaturasiKes(o.depo, o.defter, { cariKodu: arsivCari.kod, tarih: '2026-11-02', kalemler: kalem }, mert, simdi).fatura.no;
  return { ...o, ef, ea };
}

/** Gelen fatura için başka bir firmanın ürettiği ticari e-Fatura XML'i */
function gelenXml() {
  const s = ortam({ vergiNo: '9876543217', unvan: 'Toptancı A.Ş.' } as any);
  const a = cariAc(s.depo, { tur: 'musteri', unvan: 'Lezzet Durağı', vergiNo: '1234567890', eFatura: true }, mert, simdi);
  const no = satisFaturasiKes(s.depo, s.defter, { cariKodu: a.kod, tarih: '2026-11-02', kalemler: [{ aciklama: 'Un', miktar: '1', birim: 'C62', birimFiyat: 5_000n, kdvOrani: 10n }] }, mert, simdi).fatura.no;
  return ebelgeHazirla(s.depo, no, mert, simdi);
}

test('Nilvera: e-Fatura ve e-Arşiv gönderimi, etiket, durum, gelen fatura ve kabul/red', async () => {
  const { depo, ef, ea } = faturalar();
  const giden = new Map<string, 'efatura' | 'earsiv'>();
  const gelen = gelenXml();
  const { f, kayitlar } = sahteSunucu('https://apitest.nilvera.com', async k => {
    if (k.yol === '/general/GlobalCompany/Check/TaxNumber/9876543217') return json([{ TaxNumber: '9876543217', Name: 'urn:mail:defaultgb@yildiz', Type: 'GB' }, { TaxNumber: '9876543217', Name: 'urn:mail:defaultpk@yildiz', Type: 'PK' }]);
    if (k.yol.startsWith('/general/GlobalCompany/Check/TaxNumber/')) return bos(404);
    if (k.yol === '/einvoice/Send/Xml' || k.yol === '/earchive/Send/Xml') {
      const dosya = k.form!.get('file') as File;
      const ettn = dosya.name.replace('.xml', '');
      if (giden.has(ettn)) return json({ Errors: [{ Description: 'Kayıt zaten var' }] }, 409);
      giden.set(ettn, k.yol.startsWith('/einvoice') ? 'efatura' : 'earsiv');
      return json({ UUID: ettn, InvoiceNumber: 'NLV2026000000001' });
    }
    const sd = k.yol.match(/^\/einvoice\/Sale\/(.+)\/Status$/);
    if (sd) return giden.get(sd[1]!) === 'efatura' ? json({ InvoiceStatus: { Code: 'succeed' }, Answer: { AnswerCode: 'approved' } }) : bos(404);
    const ad = k.yol.match(/^\/earchive\/Invoices\/(.+)\/Status$/);
    if (ad) return giden.get(ad[1]!) === 'earsiv' ? json({ StatusCode: 'succeed', CancelStatus: false }) : bos(404);
    if (k.yol === '/einvoice/Purchase') return json({ Page: 1, PageSize: 100, TotalCount: 1, TotalPages: 1, Content: [{ UUID: gelen.ettn, CreatedDate: '2026-11-29T10:00:00Z' }] });
    if (k.yol === `/einvoice/Purchase/${gelen.ettn}/xml`) return new Response(gelen.xml, { headers: { 'Content-Type': 'application/xml' } });
    if (k.yol === '/einvoice/Purchase/SendAnswer') return json('ok');
    return bos(500, 'beklenmeyen istek ' + k.yol);
  });
  const ent = new NilveraEntegratoru({ anahtar: 'test-anahtari', fetch: f });
  assert.equal(ent.ad, 'Nilvera (test)');

  const k1 = await ebelgeGonder(depo, ent, ef, mert, simdi);
  assert.equal(k1.durum, 'gonderildi');
  const gonderim = kayitlar.find(k => k.yol === '/einvoice/Send/Xml')!;
  assert.equal(gonderim.sorgu.get('Alias'), 'urn:mail:defaultpk@yildiz', 'alıcının PK etiketi kullanılır');
  assert.equal(gonderim.yetki, 'Bearer test-anahtari');
  assert.equal(await (gonderim.form!.get('file') as File).text(), k1.xml, 'Denk\'ın ürettiği UBL olduğu gibi gider');

  const k2 = await ebelgeGonder(depo, ent, ea, mert, simdi);
  assert.equal(k2.belgeTuru, 'e-arsiv'); assert.equal(k2.durum, 'gonderildi');
  // 2026-12-11: e-Arşiv alıcısı göndermeden önce yeniden sorgulanır (e-Fatura'ya geçmişse e-Arşiv cezalı olur); kayıtlı değil, gönderim sürer.
  assert.ok(kayitlar.some(k => k.yol.endsWith('/10000000146')), 'e-Arşiv alıcısı göndermeden önce sorgulanır');

  assert.equal(await durumlariGuncelle(depo, ent, simdi), 2);
  assert.equal(ebelgeOku(depo, ef)!.durum, 'kabul');
  assert.equal(ebelgeOku(depo, ea)!.durum, 'teslim');
  assert.equal(await ent.durum('00000000-0000-0000-0000-000000000000'), undefined);

  // 409: aynı ETTN ikinci kez gelirse mükerrer sayılır, durum entegratörden alınır
  assert.deepEqual((await ent.gonder(k1.xml, k1.ettn, 'e-fatura')).mukerrer, true);

  const g = await gelenleriCek(depo, ent);
  assert.equal(g.yeni.length, 1); assert.equal(g.yeni[0]!.ettn, gelen.ettn);
  await ticariYanit(depo, ent, gelen.ettn, false, 'Fiyat hatalı', mert, new Date('2026-11-30T10:00:00Z'));
  const yanit = kayitlar.find(k => k.yol === '/einvoice/Purchase/SendAnswer')!;
  assert.deepEqual(JSON.parse(yanit.govde!), { UUID: gelen.ettn, AnswerCode: 'rejected', RejectNote: 'Fiyat hatalı' });
});

test('Nilvera: geçici, kalıcı, yetki ve bağlantı hataları çift gönderim korumasıyla uyumlu', async () => {
  const { depo, ea } = faturalar();
  let mod: 'mesgul' | 'kopuk' | 'red' | 'yetki' | 'tamam' = 'mesgul';
  let gonderim = 0;
  const { f } = sahteSunucu('https://api.nilvera.com', k => {
    if (k.yol === '/earchive/Send/Xml') {
      gonderim++;
      if (mod === 'kopuk') throw new TypeError('fetch failed');
      if (mod === 'mesgul') return bos(503, 'Bakımda');
      if (mod === 'red') return json({ Errors: [{ Description: 'Vergi tutarı hatalı' }] }, 422);
      if (mod === 'yetki') return bos(401);
      return json({ UUID: (k.form!.get('file') as File).name.replace('.xml', '') });
    }
    if (k.yol.startsWith('/einvoice/Sale/') || k.yol.startsWith('/earchive/Invoices/')) return bos(404);
    return bos(500);
  });
  const ent = new NilveraEntegratoru({ anahtar: 'x', ortam: 'canli', fetch: f });
  assert.equal(ent.ad, 'Nilvera (canlı)');

  const h1 = await ebelgeGonder(depo, ent, ea, mert, simdi);
  assert.equal(h1.durum, 'hata'); assert.equal(h1.geciciHata, true, '503 yeniden denenir');

  mod = 'kopuk';
  await yenidenDene(depo, ent, mert, new Date(simdi.getTime() + 2 * 60_000));
  assert.equal(ebelgeOku(depo, ea)!.durum, 'belirsiz', 'bağlantı koptu: gitti mi bilinmiyor');

  mod = 'tamam';
  await yenidenDene(depo, ent, mert, new Date(simdi.getTime() + 3 * 60_000));
  const son = ebelgeOku(depo, ea)!;
  assert.equal(son.durum, 'gonderildi');
  assert.equal(son.ettn, h1.ettn, 'ETTN hiç değişmez');
  assert.equal(gonderim, 3);

  mod = 'red';
  const r = await ent.gonder(son.xml, son.ettn, 'e-arsiv');
  assert.equal(r.basarili, false); assert.ok(!r.gecici); assert.match(r.mesaj!, /Vergi tutarı hatalı/);
  mod = 'yetki';
  assert.match((await ent.gonder(son.xml, son.ettn, 'e-arsiv')).mesaj!, /anahtarı geçersiz/);
  assert.throws(() => new NilveraEntegratoru({ anahtar: ' ' }), /anahtarı verilmedi/);
});

test('NES: gönderici ve alıcı etiketi, e-Arşiv, durum, gelen fatura ve kabul/red', async () => {
  const { depo, ef, ea } = faturalar();
  const giden = new Map<string, 'efatura' | 'earsiv'>();
  const numara = new Map<string, string>();
  const gelen = gelenXml();
  const { f, kayitlar } = sahteSunucu('https://apitest.nes.com.tr', async k => {
    if (k.yol === '/einvoice/v1/users/9876543217/Pk') return json({ identifier: '9876543217', title: 'Yıldız Kafe', aliases: [{ alias: 'urn:mail:defaultpk@yildiz', type: 'Pk' }] });
    if (k.yol.startsWith('/einvoice/v1/users/')) return bos(404);
    if (k.yol === '/general/v1/einvoice/aliases/Gb') return json([{ id: 'a1', alias: 'urn:mail:ikincigb@lezzet', isDefault: false }, { id: 'a2', alias: 'urn:mail:defaultgb@lezzet', isDefault: true }]);
    if (k.yol === '/einvoice/v1/uploads/document' || k.yol === '/earchive/v1/uploads/document') {
      const ettn = (k.form!.get('File') as File).name.replace('.xml', '');
      // Gerçek NES (test ortamı, 2026-12-09): mükerrer 409 değil 422 + 422-15 RECORD_EXISTS, ayrıntı "no | ETTN"
      const xml = await (k.form!.get('File') as File).text();
      const no = xml.match(/<cbc:ID>([A-Z0-9]{16})<\/cbc:ID>/)?.[1] ?? '';
      const onceki = [...numara].find(([n]) => n === no)?.[1];
      if (giden.has(ettn) || onceki) return json({ message: 'HATALI ISTEK', errors: [{ code: '422-15', description: 'RECORD_EXISTS', detail: `${no} | ${giden.has(ettn) ? ettn : onceki}` }] }, 422);
      numara.set(no, ettn);
      if (k.yol.startsWith('/earchive') && !xml.includes('<cbc:DocumentTypeCode>SEND_TYPE</cbc:DocumentTypeCode>'))
        return json({ message: 'HATALI ISTEK', errors: [{ code: '1150', description: 'SCHEMATRON_CHECK_RESULT_HAS_FAILED', detail: 'GONDERIM TIPI GECERSIZ : SEND_TYPE' }] }, 422);
      giden.set(ettn, k.yol.startsWith('/einvoice') ? 'efatura' : 'earsiv');
      return json({ uuid: ettn, documentNumber: 'NES2026000000001' });
    }
    const od = k.yol.match(/^\/einvoice\/v1\/outgoing\/invoices\/(.+)$/);
    if (od) return giden.get(od[1]!) === 'efatura' ? json({ outgoingStatus: 'EnvelopeHasBeenTransferredToReceiverSuccessfully', documentAnswer: 'Waiting' }) : bos(404);
    const ad = k.yol.match(/^\/earchive\/v1\/invoices\/(.+)$/);
    if (ad) return giden.get(ad[1]!) === 'earsiv' ? json({ archiveDocumentStatus: 'Signed', isCanceled: false }) : bos(404);
    if (k.yol === '/einvoice/v1/incoming/invoices') return json({ page: 1, pageSize: 100, totalCount: 1, data: [{ id: gelen.ettn, createdAt: '2026-11-29T10:00:00Z' }] });
    if (k.yol === `/einvoice/v1/incoming/invoices/${gelen.ettn}/xml`) return new Response(gelen.xml);
    if (k.yol === `/einvoice/v1/incoming/invoices/${gelen.ettn}/documentAnswer`) return json({ id: 'y1' }, 201);
    return bos(500, 'beklenmeyen istek ' + k.yol);
  });
  const ent = new NesEntegratoru({ anahtar: 'nes-anahtar', fetch: f });

  assert.equal((await ebelgeGonder(depo, ent, ef, mert, simdi)).durum, 'gonderildi');
  const g1 = kayitlar.find(k => k.yol === '/einvoice/v1/uploads/document')!.form!;
  assert.equal(g1.get('SenderAlias'), 'urn:mail:defaultgb@lezzet', 'varsayılan gönderici etiketi');
  assert.equal(g1.get('ReceiverAlias'), 'urn:mail:defaultpk@yildiz');
  assert.equal(g1.get('IsDirectSend'), 'true');
  assert.equal(g1.get('SourceApp'), 'denk');

  assert.equal((await ebelgeGonder(depo, ent, ea, mert, simdi)).durum, 'gonderildi');
  const g2 = kayitlar.find(k => k.yol === '/earchive/v1/uploads/document')!.form!;
  assert.equal(g2.get('SenderAlias'), null, 'e-Arşivde etiket gönderilmez');

  assert.equal(await durumlariGuncelle(depo, ent, simdi), 2);
  assert.equal(ebelgeOku(depo, ef)!.durum, 'teslim');
  assert.equal(ebelgeOku(depo, ea)!.durum, 'teslim');
  assert.equal(kayitlar.filter(k => k.yol === '/general/v1/einvoice/aliases/Gb').length, 1, 'gönderici etiketi bir kez sorulur');

  const k1 = ebelgeOku(depo, ef)!;
  assert.equal((await ent.gonder(k1.xml, k1.ettn, 'e-fatura')).mukerrer, true);
  // Aynı belge numarası başka ETTN ile: mükerrer değil, numara çakışması
  const yeniEttn = 'ffffffff-0000-4000-8000-000000000002';
  const r2 = await ent.gonder(k1.xml.replace(k1.ettn, yeniEttn), yeniEttn, 'e-fatura');
  assert.equal(r2.basarili, false); assert.notEqual(r2.mukerrer, true);
  assert.match(r2.mesaj!, /fatura numarası NES'te başka bir belgede/);

  const g = await gelenleriCek(depo, ent);
  assert.equal(g.yeni.length, 1);
  await ticariYanit(depo, ent, gelen.ettn, true, undefined, mert, new Date('2026-11-30T10:00:00Z'));
  assert.deepEqual(JSON.parse(kayitlar.at(-1)!.govde!), { incomingInvoiceAnswerParameter: 'KABUL', answerNote: '' });
});

test('Entegratör durum çevirileri ve bağlantı ayarından kurulum', () => {
  assert.equal(nilveraEFaturaDurumu({ InvoiceStatus: { Code: 'waiting' } }), 'gonderildi');
  assert.equal(nilveraEFaturaDurumu({ InvoiceStatus: { Code: 'succeed' }, Answer: { AnswerCode: 'rejected' } }), 'red');
  assert.equal(nilveraEFaturaDurumu({ InvoiceStatus: { Code: 'error' } }), 'hata');
  assert.equal(nilveraEArsivDurumu({ StatusCode: 'succeed', CancelStatus: true }), 'iptal');
  assert.equal(nesEFaturaDurumu({ outgoingStatus: 'ErrorHasBeenDetectedInEnvelopeByGib' }), 'hata');
  assert.equal(nesEFaturaDurumu({ outgoingStatus: 'EnvelopeHasBeenTransferredToReceiverSuccessfully', documentAnswer: 'Accepted' }), 'kabul');
  assert.equal(nesEFaturaDurumu({ outgoingStatus: 'WaitingToBeSend' }), 'gonderildi');
  assert.equal(nesEArsivDurumu({ archiveDocumentStatus: 'Error' }), 'hata');

  assert.deepEqual(ENTEGRATORLER.filter(e => e.kod !== 'test').map(e => e.kod), ['nilvera', 'nes']);
  const b = (ayarlar: Record<string, string>, acik = true) => ({ tur: 'entegrator' as const, acik, ayarlar });
  assert.ok(entegratorKur(b({ saglayici: 'nilvera' }), () => 'a') instanceof NilveraEntegratoru);
  assert.equal(entegratorKur(b({ saglayici: 'nes', ortam: 'canli' }), () => 'a').ad, 'NES Bilişim (canlı)');
  assert.ok(entegratorKur(b({ saglayici: 'test' }), () => undefined) instanceof TestEntegratoru);
  assert.throws(() => entegratorKur(b({ saglayici: 'nilvera' }), () => undefined), hata('BAGLANTI'));
  assert.throws(() => entegratorKur(b({ saglayici: 'baska' }), () => 'a'), hata('BAGLANTI'));
  assert.throws(() => entegratorKur(b({ saglayici: 'nilvera' }, false), () => 'a'), hata('BAGLANTI'));
});

test('Gerçek NES denemesinden: alıcı etiketi seçimi, hata metni, e-Arşiv gönderim şekli, Türkiye saati', async () => {
  assert.equal(etiketSec([{ etiket: 'urn:mail:pk@a' }]), 'urn:mail:pk@a');
  assert.equal(etiketSec([
    { etiket: 'urn:mail:merkezpk@x', olusturma: '2026-10-01T00:00:00' },
    { etiket: 'urn:mail:defaultpk@eski', olusturma: '2021-03-25T14:30:41' },
    { etiket: 'urn:mail:defaultpk@yeni', olusturma: '2025-09-26T15:46:18' },
  ]), 'urn:mail:defaultpk@yeni', 'defaultpk olanlardan en yenisi');
  assert.equal(etiketSec([]), undefined);

  const m = await RestIstemci.hataMetni(new Response(JSON.stringify({ message: 'HATALI ISTEK', errors: [{ code: '1150', description: 'SCHEMATRON_CHECK_RESULT_HAS_FAILED', detail: 'GONDERIM TIPI GECERSIZ : SEND_TYPE' }] }), { status: 422 }));
  assert.match(m, /SCHEMATRON_CHECK_RESULT_HAS_FAILED: GONDERIM TIPI GECERSIZ/);

  const { depo, ef, ea } = faturalar();
  const xa = ebelgeHazirla(depo, ea, mert, simdi).xml;
  assert.match(xa, /<cac:AdditionalDocumentReference><cbc:ID>ELEKTRONIK<\/cbc:ID><cbc:IssueDate>[0-9-]+<\/cbc:IssueDate><cbc:DocumentTypeCode>SEND_TYPE<\/cbc:DocumentTypeCode><\/cac:AdditionalDocumentReference>/);
  assert.ok(xa.indexOf('SEND_TYPE') < xa.indexOf('cac:AccountingSupplierParty'), 'UBL sırası: AdditionalDocumentReference taraflardan önce');
  assert.doesNotMatch(ebelgeHazirla(depo, ef, mert, simdi).xml, /SEND_TYPE/, 'e-Faturada gönderim şekli yok');

  assert.equal(turkiyeSaati(new Date('2026-11-30T21:30:05Z')), '00:30:05');

  const ent = new NesEntegratoru({ anahtar: 'a', fetch: (async () => json({ identifier: '1', aliases: [{ alias: 'urn:mail:defaultpk@a', creationTime: '2025-01-01' }, { alias: 'urn:mail:defaultpk@nes.com.tr', creationTime: '2021-01-01' }] })) as typeof fetch,
    etiketSec: (_v, a) => a.find(x => x.etiket.endsWith('@nes.com.tr'))?.etiket });
  assert.equal((await ent.kayitliKullanici('1234567802')).etiket, 'urn:mail:defaultpk@nes.com.tr', 'kullanıcının seçimi tahminden önce gelir');
});
