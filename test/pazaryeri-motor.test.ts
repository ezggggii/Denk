import { test, after } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { baglantilar } from '../src/genel/baglanti.ts';

// Ayarlar > Bağlantılar > Trendyol: anahtarlar kasaya, deneme okuması, çekim ve faturalama motor üzerinden.
const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const kasa = new Map<string, string>();
const paket = { shipmentPackageId: 55, orderNumber: '1055', orderDate: Date.parse('2026-11-29T08:00:00Z'), status: 'Picking', customerId: 9, customerFirstName: 'Deniz', customerLastName: 'Kaya', currencyCode: 'TRY',
  invoiceAddress: { fullName: 'Deniz Kaya', fullAddress: 'Moda', city: 'İstanbul', countryCode: 'TR' }, lines: [{ quantity: 1, productName: 'Kitap', lineUnitPrice: 110, lineGrossAmount: 110, vatRate: 10 }] };
const sahte = (async (url: string | URL | Request, init?: RequestInit) => {
  const r = new Request(url, init);
  if (new URL(r.url).host === 'api.n11.com') {
    if (r.headers.get('appsecret') !== 'N11-SIR') return new Response('{}', { status: 401 });
    return Response.json({ content: [{ id: 901, orderNumber: 'N901', orderDate: Date.parse('2026-11-29T08:00:00Z'), shipmentPackageStatus: 'Picking', customerId: 4, billingAddress: { fullName: 'Ece Kaya', city: 'Ankara' }, lines: [{ productName: 'Defter', quantity: 1, price: 55, vatRate: 10 }] }], totalPages: 1 });
  }
  if (r.headers.get('Authorization') !== `Basic ${Buffer.from('ANAHTAR-77x:GIZLI-99y').toString('base64')}`) return new Response('{"exception":"ClientApiAuthenticationException"}', { status: 401 });
  return Response.json({ content: [paket], totalPages: 1 });
}) as typeof fetch;
const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', saat: () => new Date('2026-11-30T09:00:00Z'), belirtec: 'py-belirtec', pazaryeriFetch: sahte,
  sirKasasi: { async oku(a) { return kasa.get(a); }, async yaz(a, d) { kasa.set(a, d); return true; } } });
after(() => { m.sunucu.close(); depo.kapat(); });
let n = 0;
function iste(yol: string, govde?: unknown): Promise<{ kod: number; v: any }> {
  return new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m.port, path: yol, method: govde ? 'POST' : 'GET', headers: { 'x-denk-belirtec': 'py-belirtec', ...(govde ? { 'content-type': 'application/json', 'x-denk-istek': `py-istek-${String(++n).padStart(6, '0')}` } : {}) } }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null }));
    });
    r.on('error', red); if (govde) r.write(JSON.stringify(govde)); r.end();
  });
}

ornek(['satis.pazaryeri', 'ayar.baglanti'], 'Trendyol: bağlanmadan çekim yok, yanlış anahtar denemede görünür, anahtar veritabanına yazılmaz, çekim ve fatura', async () => {
  assert.equal((await iste('/api/pazaryeri')).v.baglanti, null);
  assert.equal((await iste('/api/pazaryeri/cek', {})).kod, 400);
  const yanlis = (await iste('/api/pazaryeri/trendyol/baglanti', { saticiId: '4321', apiAnahtari: 'ANAHTAR-77x', apiSirri: 'yanlis' })).v;
  assert.equal(yanlis.basarili, false); assert.match(yanlis.mesaj, /401/);
  const dogru = (await iste('/api/pazaryeri/trendyol/baglanti', { saticiId: '4321', apiAnahtari: 'ANAHTAR-77x', apiSirri: 'GIZLI-99y' })).v;
  assert.equal(dogru.basarili, true, dogru.mesaj);
  assert.ok(kasa.has('trendyol-4321-test'));
  assert.ok(!JSON.stringify(baglantilar(depo)).includes('GIZLI-99y') && !JSON.stringify(baglantilar(depo)).includes('ANAHTAR-77x'));
  const c = (await iste('/api/pazaryeri/cek', {})).v;
  assert.equal(c.yeni, 1);
  const ozet = (await iste('/api/pazaryeri')).v;
  assert.equal(ozet.sayilar.bekliyor, 1);
  const f = await iste('/api/pazaryeri/faturala', { paketId: '55' });
  assert.equal(f.kod, 200, JSON.stringify(f.v));
  assert.equal((await iste('/api/pazaryeri')).v.paketler[0].durum, 'faturalandi');
  assert.equal((await iste('/api/pazaryeri/trendyol/baglanti', { saticiId: 'abc' })).kod, 400);
});

ornek(['satis.pazaryeri', 'ayar.baglanti', 'satis.pazaryeri'], 'n11: anahtarlar kasaya, deneme okuması, çekim ve fatura; anahtar veritabanına yazılmaz', async () => {
  const yanlis = (await iste('/api/pazaryeri/n11/baglanti', { appKey: 'N11-AK', appSecret: 'yanlis' })).v;
  assert.equal(yanlis.basarili, false);
  const dogru = (await iste('/api/pazaryeri/n11/baglanti', { appKey: 'N11-AK', appSecret: 'N11-SIR' })).v;
  assert.equal(dogru.basarili, true, dogru.mesaj);
  assert.ok(kasa.has('n11-test'));
  assert.ok(!JSON.stringify(baglantilar(depo)).includes('N11-SIR'));
  assert.equal((await iste('/api/pazaryeri/n11/cek', {})).v.yeni, 1);
  assert.equal((await iste('/api/pazaryeri')).v.digerBaglantilar.n11.acik, true);
  const f = await iste('/api/pazaryeri/faturala', { paketId: 'n11-901' });
  assert.equal(f.kod, 200, JSON.stringify(f.v));
});
