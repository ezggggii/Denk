import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';

const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', belirtec: 'gizli-belirtec' });
after(() => { m.sunucu.close(); depo.kapat(); });

function iste(yol: string, g: { yontem?: string; baslik?: Record<string, string>; govde?: string } = {}): Promise<{ kod: number; v: any; basliklar: Record<string, unknown> }> {
  return new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m.port, path: yol, method: g.yontem ?? 'GET', headers: g.baslik ?? {} }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null, basliklar: res.headers }));
    });
    r.on('error', red); if (g.govde) r.write(g.govde); r.end();
  });
}
const B = { 'x-denk-belirtec': 'gizli-belirtec' };

test('motor: belirteçsiz ve yanlış belirteçli istek reddedilir', async () => {
  assert.equal((await iste('/api/ana-sayfa')).kod, 401);
  assert.equal((await iste('/api/ana-sayfa', { baslik: { 'x-denk-belirtec': 'yanlis' } })).kod, 401);
});

test('motor: yerel olmayan Host başlığı reddedilir (DNS rebinding)', async () => {
  assert.equal((await iste('/api/ana-sayfa', { baslik: { ...B, host: 'saldirgan.example' } })).kod, 403);
});

test('motor: yalnız Tauri kökenine CORS izni verilir', async () => {
  const t = await iste('/api/cariler', { baslik: { ...B, origin: 'tauri://localhost' } });
  assert.equal(t.basliklar['access-control-allow-origin'], 'tauri://localhost');
  const y = await iste('/api/cariler', { baslik: { ...B, origin: 'https://baska.site' } });
  assert.equal(y.basliklar['access-control-allow-origin'], undefined);
});

test('motor: ana sayfa özeti deneme verisiyle tutarlı', async () => {
  const { kod, v } = await iste('/api/ana-sayfa', { baslik: B });
  assert.equal(kod, 200);
  assert.match(v.firma.unvan, /DENEME/);
  assert.equal(v.nakitToplam, String(v.nakit.reduce((a: bigint, h: any) => a + BigInt(h.bakiye), 0n)));
  assert.equal(v.kdv.donem, '2026-11');
  assert.ok(v.takvim.every((t: any) => t.sonGun >= '2026-11-30'));
  assert.equal(v.bekleyenBelge, 2);
});

test('motor: cari listesinde kişisel verinin kimlik numarası gönderilmez', async () => {
  const { v } = await iste('/api/cariler', { baslik: B });
  const kisi = v.find((c: any) => c.kisiselVeri);
  assert.ok(kisi); assert.equal(kisi.vergiNo, undefined);
  assert.ok(v.some((c: any) => !c.kisiselVeri && c.vergiNo));
});

test('motor: hesap bakiyeleri dengede, asistan yerel cevap verir', async () => {
  const mz = await iste('/api/hesap-bakiyeleri', { baslik: B });
  assert.equal(mz.v.dengede, true);
  assert.equal(mz.v.toplam.borc, mz.v.toplam.alacak);
  const a = await iste('/api/asistan', { yontem: 'POST', baslik: { ...B, 'content-type': 'application/json' }, govde: JSON.stringify({ soru: 'Bu ay KDV ne kadar?' }) });
  assert.equal(a.kod, 200); assert.equal(a.v.kaynak, 'yerel'); assert.match(a.v.cevap, /KDV/);
  assert.equal((await iste('/api/asistan', { yontem: 'POST', baslik: B, govde: '{bozuk' })).kod, 400);
});

test('motor: arayüz klasörü verilmezse dosya sunulmaz', async () => {
  assert.equal((await iste('/index.html')).kod, 404);
});
