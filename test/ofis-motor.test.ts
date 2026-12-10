import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeOfisiKur, denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';

// Ofis kipi: mali müşavir mükellef tablosunu görür ve yönetir; çalışan yalnız kendisine atananları görür.
const kafe = new SqliteDepo(':memory:');
denemeVerisiKur(kafe);
const ofis = denemeOfisiKur(kafe);
const mm = await motorBaslat(kafe, { kullanici: { id: 'deneme-mm', ad: 'MM', rol: 'mali-musavir' }, bugun: () => '2026-11-30', belirtec: 'b1-gizli', ofis });
const cal = await motorBaslat(kafe, { kullanici: { id: 'stajyer', ad: 'Stajyer', rol: 'musavir-calisani' }, bugun: () => '2026-11-30', belirtec: 'b2-gizli', ofis });
const yalin = await motorBaslat(kafe, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', belirtec: 'b3-gizli' });
after(() => { for (const m of [mm, cal, yalin]) m.sunucu.close(); kafe.kapat(); });

function iste(port: number, belirtec: string, yol: string, govde?: unknown, istek?: string): Promise<{ kod: number; v: any }> {
  return new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port, path: yol, method: govde ? 'POST' : 'GET', headers: { 'x-denk-belirtec': belirtec, ...(govde ? { 'content-type': 'application/json', 'x-denk-istek': istek ?? `ofis-${Math.random().toString(36).slice(2, 14)}xx` } : {}) } }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null }));
    });
    r.on('error', red); if (govde) r.write(JSON.stringify(govde)); r.end();
  });
}
const M = (yol: string, g?: unknown) => iste(mm.port, 'b1-gizli', yol, g);
const C = (yol: string, g?: unknown) => iste(cal.port, 'b2-gizli', yol, g);

test('ofis: dönem kontrol tablosu, açılamayan dosya satırda hata olur', async () => {
  const o = (await M('/api/ofis?yil=2026')).v;
  assert.equal(o.kullanilabilir, true);
  assert.equal(o.toplam.mukellef, 3); assert.equal(o.toplam.hatali, 1);
  const toptan = o.mukellefler.find((r: any) => r.vkn === '4567890128');
  assert.equal(toptan.aylar[0].durum, 'kapandi'); assert.equal(toptan.aylar[10].durum, 'devam'); assert.equal(toptan.aylar[11].durum, 'bos');
  assert.match(o.mukellefler.find((r: any) => r.vkn === '9876543217').hata, /bu bilgisayarda yok/);
  assert.equal(o.toplam.acikTalep, 1);
  assert.deepEqual(o.atamalar['4567890128'], ['stajyer']);
  assert.equal((await M('/api/ana-sayfa')).v.ofis, true);
  assert.equal((await iste(yalin.port, 'b3-gizli', '/api/ofis')).v.kullanilabilir, false);
  assert.equal((await iste(yalin.port, 'b3-gizli', '/api/ana-sayfa')).v.ofis, false);
});

test('ofis: çalışan yalnız atanan mükellefi görür ve ofis ayarı yapamaz', async () => {
  const o = (await C('/api/ofis?yil=2026')).v;
  assert.deepEqual(o.mukellefler.map((r: any) => r.vkn), ['4567890128']);
  assert.equal(o.calisanlar, undefined);
  assert.equal((await C('/api/ofis/mukellef', { vkn: '10000000146', unvan: 'X' })).kod, 403);
});

test('ofis: mükellef ekleme, CSV ile alma, atama ve bırakma', async () => {
  assert.equal((await M('/api/ofis/mukellef', { vkn: '1000 0000 146', unvan: 'Ayşe Demir' })).v.dosya, '10000000146.denk');
  assert.equal((await M('/api/ofis/mukellef', { vkn: '10000000146', unvan: 'Ayşe Demir' })).kod, 400);
  assert.equal((await M('/api/ofis/mukellef', { vkn: '123', unvan: 'Y' })).kod, 400);
  const r = (await M('/api/ofis/ice-al', { metin: 'Vergi No;Unvan;Dosya\n1111111111;Hatalı;\n' })).v;
  assert.equal(r.eklenen, 0); assert.equal(r.hatalar[0].satir, 2);
  assert.equal((await M('/api/ofis/calisan', { id: 'ali', ad: 'Ali', rol: 'musavir-calisani' })).kod, 200);
  assert.equal((await M('/api/ofis/ata', { vkn: '10000000146', calisan: 'ali' })).kod, 200);
  assert.equal((await M('/api/ofis/ata', { vkn: '10000000146', calisan: 'yok' })).kod, 400);
  assert.equal((await M('/api/ofis/pasifle', { vkn: '10000000146', not: 'Sözleşme bitti' })).kod, 200);
  assert.ok(!(await M('/api/ofis?yil=2026')).v.mukellefler.some((m: any) => m.vkn === '10000000146'));
  assert.equal((await iste(yalin.port, 'b3-gizli', '/api/ofis/mukellef', { vkn: '10000000146', unvan: 'X' })).kod, 400);
});
