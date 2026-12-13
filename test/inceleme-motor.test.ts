import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { mcpIsle } from '../src/mcp/sunucu.ts';
import { mukellefEkle, mukellefPasifle, mukellefler, calisanEkle, calisanAta } from '../src/musavir/panel.ts';
import { secilenleriIsaretle, aktarimHazirla } from '../src/musavir/aktarim.ts';
import type { MuhurKoprusu, MuhurIstegi } from '../src/edefter/kart.ts';

const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const klasor = mkdtempSync(join(tmpdir(), 'denk-inceleme-'));
writeFileSync(join(klasor, 'index.html'), '<!--DENK_OTURUM-->');
// Kart köprüsü: yalnız imzala isteklerini sayar (PIN hep yanlış).
const kartIstekleri: MuhurIstegi[] = [];
const muhur: MuhurKoprusu = async i => { kartIstekleri.push(i); return i.islem === 'listele' ? { kartlar: [] } : { hata: 'PIN kabul edilmedi' }; };
const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', belirtec: 'b', arayuzKlasoru: klasor, muhur });
after(() => { m.sunucu.close(); depo.kapat(); });

let n = 0;
function iste(yol: string, govde?: string): Promise<{ kod: number; v: any }> {
  return new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m.port, path: yol, method: govde === undefined ? 'GET' : 'POST', headers: { 'x-denk-belirtec': 'b', 'x-denk-istek': `inceleme-motor-${String(n++).padStart(4, '0')}` } }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s.startsWith('{') || s.startsWith('[') ? JSON.parse(s) : s }));
    });
    r.on('error', red); if (govde !== undefined) r.write(govde); r.end();
  });
}
const P = (yol: string, v: unknown) => iste(yol, JSON.stringify(v));

test('bulgu 1: bozuk yüzde kodlu adres 400 döner, motor düşmez', async () => {
  assert.equal((await iste('/%E0')).kod, 400);
  assert.equal((await iste('/index.html')).kod, 200);
});

test('bulgu 2: eksik sertifika/PIN yanlış PIN sayılmaz, kilitlemez', async () => {
  for (let i = 0; i < 3; i++) {
    const r = await P('/api/muhur/dene', { yuva: 1, sertifika: 'a1', pin: '' });
    assert.equal(r.kod, 400); assert.match(r.v.hata, /PIN eksik/);
    assert.equal((await P('/api/muhur/dene', { yuva: 1, pin: '1' })).kod, 400);
  }
  // Kart hiç denenmedi; ilk gerçek deneme kartın kendi hatasını verir, bekleme uyarısını değil.
  const r = await P('/api/muhur/dene', { yuva: 1, sertifika: 'a1', pin: '000000' });
  assert.doesNotMatch(r.v.hata, /15 dakika/);
});

test('bulgu 3: JSON-RPC olmayan ileti -32600 ile reddedilir; köprü düşmez', async () => {
  const oku = async () => ({});
  for (const x of [null, 5, 'a', [1]]) assert.equal((await mcpIsle(x as never, oku))?.error?.code, -32600);
  const betik = join(klasor, 'kopru.ts');
  writeFileSync(betik, `import { mcpKopruCalistir } from ${JSON.stringify(new URL('../src/mcp/kopru.ts', import.meta.url).pathname)};\nmcpKopruCalistir('yok');\n`);
  const c = spawn(process.execPath, [betik], { env: { ...process.env, DENK_MCP_ANAHTAR: 'x', DENK_MCP_PORT: '1' } });
  let cikti = '', hata = '';
  c.stdout.on('data', d => (cikti += d)); c.stderr.on('data', d => (hata += d));
  const bitti = new Promise<number | null>(ok => c.on('close', ok));
  c.stdin.write('null\n[]\n{"jsonrpc":"2.0","id":7,"method":"ping"}\n'); c.stdin.end();
  assert.equal(await bitti, 0, hata);
  const satirlar = cikti.trim().split('\n').map(s => JSON.parse(s));
  assert.equal(satirlar.filter(s => s.error?.code === -32600).length, 2);
  assert.deepEqual(satirlar.find(s => s.id === 7)?.result, {});
});

test('bulgu 4: nesne olmayan gövde, bozuk kalem, sayı olmayan soru ve aşırı uzun tutar 400 döner', async () => {
  const cari = (await iste('/api/cariler')).v.find((c: any) => c.tur !== 'tedarikci').kod;
  const kalem = { aciklama: 'x', miktar: '1', birimFiyat: '100', kdvOrani: 20 };
  for (const [yol, g] of [
    ['/api/cari', 'null'], ['/api/cari', '[1]'], ['/api/cari', '5'], ['/api/asistan', 'null'], ['/api/asistan', '{"soru":5}'],
    ['/api/fatura/satis', JSON.stringify({ cariKodu: cari, tarih: '2026-11-30', kalemler: [null] })],
    ['/api/fatura/satis', JSON.stringify({ cariKodu: cari, tarih: '2026-11-30', kalemler: [{ ...kalem, birimFiyat: '9'.repeat(41) }] })],
    ['/api/fatura/satis', JSON.stringify({ cariKodu: cari, tarih: '2026-11-30', kalemler: [{ ...kalem, lotlar: [null] }] })],
  ] as const) assert.equal((await iste(yol, g)).kod, 400, `${yol} ${g.slice(0, 80)}`);
});

test('bulgu 5: aktarım yalnız önizlenen fişleri işaretler; sonradan eklenen fiş sonraki aktarımda gelir', async () => {
  const q = '/api/musavir/aktarim?hedef=zirve&bas=2026-01-01&bit=2026-11-30';
  const a = (await iste(q)).v;
  assert.ok(a.fisler > 0 && Array.isArray(a.nolar) && a.nolar.length === a.fisler);
  // Önizlemeden sonra yeni fiş
  const kasa = (await iste('/api/kasa-banka')).v[0].kod;
  const h = await P('/api/kasa-banka/hareket', { hesapKodu: kasa, tarih: '2026-11-30', yon: 'giris', karsiHesap: '649', tutar: '1000', aciklama: 'Sonradan' });
  assert.equal(h.kod, 200, JSON.stringify(h.v));
  // Liste olmadan, aralık dışı, olmayan fişle işaretleme reddedilir
  assert.equal((await P('/api/aktarim/isaretle', { hedef: 'zirve', bas: '2026-01-01', bit: '2026-11-30' })).kod, 400);
  assert.equal((await P('/api/aktarim/isaretle', { hedef: 'zirve', bas: '2026-01-01', bit: '2026-11-30', nolar: [999999] })).kod, 400);
  assert.equal((await P('/api/aktarim/isaretle', { hedef: 'zirve', bas: '2026-01-01', bit: '2026-01-31', nolar: [h.v.yevmiyeNo] })).kod, 400);
  const r = await P('/api/aktarim/isaretle', { hedef: 'zirve', bas: '2026-01-01', bit: '2026-11-30', nolar: a.nolar });
  assert.equal(r.kod, 200, JSON.stringify(r.v)); assert.equal(r.v.fisler, a.fisler);
  const b = (await iste(q)).v;
  assert.deepEqual(b.nolar, [h.v.yevmiyeNo]); assert.equal(b.atlanan, a.fisler);
  // İkinci kez işaretleme reddedilir
  assert.equal((await P('/api/aktarim/isaretle', { hedef: 'zirve', bas: '2026-01-01', bit: '2026-11-30', nolar: [a.nolar[0]] })).kod, 400);
  assert.throws(() => secilenleriIsaretle(depo, 'zirve', [], '2026-01-01', '2026-11-30', { id: 's', ad: 'S', rol: 'sahip' }), /fiş yok/);
  assert.equal(aktarimHazirla(depo, 'zirve', '2026-01-01', '2026-11-30').fisler.length, 1);
});

test('bulgu 6: bırakılan mükellef yeniden eklenince geri açılır, atamalar korunur', () => {
  const ofis = new SqliteDepo(':memory:');
  const mm = { id: 'mm', ad: 'Müşavir', rol: 'mali-musavir' as const };
  mukellefEkle(ofis, { vkn: '1234567890', unvan: 'Lezzet', dosya: 'a.denk' }, mm);
  calisanEkle(ofis, { id: 'c1', ad: 'Çalışan', rol: 'musavir-calisani' }, mm);
  calisanAta(ofis, '1234567890', 'c1', mm);
  mukellefPasifle(ofis, '1234567890', mm, 'Sözleşme bitti');
  assert.equal(mukellefler(ofis).length, 0);
  const g = mukellefEkle(ofis, { vkn: '1234567890', unvan: 'Lezzet Durağı', dosya: 'b.denk' }, mm);
  assert.equal(g.pasif, false); assert.equal(g.not, undefined); assert.equal(g.unvan, 'Lezzet Durağı'); assert.equal(g.dosya, 'b.denk');
  assert.deepEqual(g.atananlar, ['c1']);
  assert.equal(mukellefler(ofis).length, 1);
  assert.throws(() => mukellefEkle(ofis, { vkn: '1234567890', unvan: 'x', dosya: 'a.denk' }, mm), /zaten kayıtlı/);
  ofis.kapat();
});
