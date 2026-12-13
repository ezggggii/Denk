import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import { hata } from './yardim/ortam.ts';
import { webhookDogrula, imzaDogru, belgeMesajlari, medyaIndir, numaraBicimle, numaraOzeti, GRAPH } from '../src/belge/whatsapp.ts';

// WhatsApp'tan belge alma (hizmet: belge.kanallar): webhook doğrulama, imza, mesaj ayrıştırma, medya indirme.
const govde = (mesajlar: unknown[]) => ({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value: {
  messaging_product: 'whatsapp', metadata: { display_phone_number: '908501234567', phone_number_id: 'PNID' }, contacts: [{ profile: { name: 'Ali' }, wa_id: '905321234567' }], messages: mesajlar } }] }] });

test('webhook kaydı yalnız doğru jetonla onaylanır; imza uygulama sırrıyla denetlenir', () => {
  const q = (j: string) => new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': j, 'hub.challenge': '1158201444' });
  assert.equal(webhookDogrula(q('denk-jeton'), 'denk-jeton'), '1158201444');
  assert.equal(webhookDogrula(q('yanlis'), 'denk-jeton'), undefined);
  assert.equal(webhookDogrula(q(''), ''), undefined);
  const ham = Buffer.from(JSON.stringify(govde([])));
  const imza = `sha256=${createHmac('sha256', 'uygulama-sirri').update(ham).digest('hex')}`;
  assert.equal(imzaDogru(ham, imza, 'uygulama-sirri'), true);
  assert.equal(imzaDogru(Buffer.concat([ham, Buffer.from(' ')]), imza, 'uygulama-sirri'), false);
  assert.equal(imzaDogru(ham, undefined, 'uygulama-sirri'), false);
});

test('belge ve fotoğraf mesajları alınır; metin ve ses atlanır; dosya adı yoksa üretilir', () => {
  const r = belgeMesajlari(govde([
    { from: '905321234567', id: 'wamid.AAA111', timestamp: '1796990000', type: 'document', document: { filename: 'fatura/kasım.pdf', mime_type: 'application/pdf', sha256: 'x', id: 'MEDYA1', caption: 'Kasım faturası' } },
    { from: '905321234567', id: 'wamid.BBB222', timestamp: '1796990100', type: 'image', image: { mime_type: 'image/jpeg', sha256: 'y', id: 'MEDYA2' } },
    { from: '905321234567', id: 'wamid.CCC', timestamp: '1796990200', type: 'text', text: { body: 'merhaba' } },
    { from: '905321234567', id: 'wamid.DDD', timestamp: '1796990300', type: 'document', document: { filename: 'x.exe', mime_type: 'application/x-msdownload', id: 'M3' } },
  ]));
  assert.deepEqual(r.belgeler.map(b => [b.medyaId, b.dosyaAdi, b.tur, b.gonderen, b.numaraId]), [
    ['MEDYA1', 'fatura_kasım.pdf', 'application/pdf', '905321234567', 'PNID'],
    ['MEDYA2', 'whatsapp-2026-12-11-d.BBB222.jpg', 'image/jpeg', '905321234567', 'PNID'],
  ]);
  assert.equal(r.belgeler[0]!.aciklama, 'Kasım faturası');
  assert.deepEqual(r.atlanan.map(a => a.tur), ['text', 'document']);
  assert.deepEqual(belgeMesajlari({ object: 'page' }).belgeler, []);
});

test('medya iki adımda indirilir (Bearer), özet ve boyut denetlenir', async () => {
  const pdf = Buffer.from('%PDF-1.4 deneme');
  const ozet = createHash('sha256').update(pdf).digest('hex');
  const istekler: string[] = [];
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    istekler.push(url);
    if ((init?.headers as Record<string, string>)?.Authorization !== 'Bearer JETON') return new Response('{}', { status: 401 });
    if (url === `${GRAPH}/MEDYA1`) return Response.json({ url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1', mime_type: 'application/pdf', file_size: pdf.length, id: 'MEDYA1' });
    if (url.startsWith('https://lookaside.fbsbx.com/')) return new Response(pdf);
    return new Response('', { status: 404 });
  }) as typeof fetch;
  assert.deepEqual(await medyaIndir({ medyaId: 'MEDYA1', sha256: ozet }, 'JETON', f), pdf);
  assert.equal(istekler.length, 2);
  await assert.rejects(medyaIndir({ medyaId: 'MEDYA1', sha256: 'baska' }, 'JETON', f), hata('WHATSAPP'));
  await assert.rejects(medyaIndir({ medyaId: 'MEDYA1' }, 'YANLIS', f), (e: Error) => /jetonu geçersiz/.test(e.message));
});

test('numara biçimi ve özet: aynı numaranın farklı yazılışları aynı özete gider', () => {
  assert.equal(numaraBicimle('0532 123 45 67'), '905321234567');
  assert.equal(numaraBicimle('+90 (532) 123-4567'), '905321234567');
  assert.equal(numaraBicimle('5321234567'), '905321234567');
  assert.throws(() => numaraBicimle('12'), hata('GIRDI'));
  assert.equal(numaraOzeti(numaraBicimle('0532 123 45 67'), 'biber'), numaraOzeti('905321234567', 'biber'));
  assert.notEqual(numaraOzeti('905321234567', 'biber'), numaraOzeti('905321234567', 'baska'));
});
