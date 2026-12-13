import { test, after } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { baglantilar } from '../src/genel/baglanti.ts';

// Ayarlar > e-Belge: entegratör anahtarı anahtar zincirine yazılır, veritabanına yazılmaz; bağlantı kaydedilirken denenir.
const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const kasa = new Map<string, string>();
const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', belirtec: 'ayar-belirtec', sirKasasi: { async oku(a) { return kasa.get(a); }, async yaz(a, d) { kasa.set(a, d); return true; } } });
after(() => { m.sunucu.close(); depo.kapat(); });
let n = 0;
function iste(yol: string, govde?: unknown): Promise<{ kod: number; v: any }> {
  return new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m.port, path: yol, method: govde ? 'POST' : 'GET', headers: { 'x-denk-belirtec': 'ayar-belirtec', ...(govde ? { 'content-type': 'application/json', 'x-denk-istek': `ayar-istek-${String(++n).padStart(6, '0')}` } : {}) } }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null }));
    });
    r.on('error', red); if (govde) r.write(JSON.stringify(govde)); r.end();
  });
}

test('e-Belge bağlantısı: kurulmamış, test entegratörü, anahtarsız gerçek entegratör hatası, kapatma', async () => {
  const bos = (await iste('/api/ebelge/baglanti')).v;
  assert.equal(bos.baglanti, null); assert.equal(bos.kasaVar, true);
  assert.ok(bos.entegratorler.some((e: any) => e.kod === 'nes'));
  const t = (await iste('/api/ebelge/baglanti', { saglayici: 'test', ortam: 'test' })).v;
  assert.equal(t.basarili, true);
  // Anahtarsız Nilvera: ayar kaydedilir ama deneme başarısız döner (ağa çıkılmaz).
  const nv = (await iste('/api/ebelge/baglanti', { saglayici: 'nilvera', ortam: 'test' })).v;
  assert.equal(nv.basarili, false); assert.match(nv.mesaj, /anahtar/i);
  // Anahtar verilince anahtar zincirine yazılır; veritabanındaki bağlantı kaydında anahtarın kendisi yoktur.
  await iste('/api/ebelge/baglanti', { saglayici: 'test', ortam: 'test', anahtar: 'gizli-deger-123' });
  assert.equal(kasa.get('entegrator-test-test'), 'gizli-deger-123');
  assert.ok(!JSON.stringify(baglantilar(depo)).includes('gizli-deger-123'));
  assert.equal((await iste('/api/ebelge/baglanti', { saglayici: 'yok' })).kod, 400);
  assert.equal((await iste('/api/ebelge/baglanti/kapat', {})).kod, 200);
  assert.equal((await iste('/api/ebelge/baglanti')).v.baglanti.acik, false);
});

ornek(['ayar.firma', 'zorunlu-bilanco'], 'firma ilk kez girilir: hukuki yapı, faaliyet ve defter türü kurallara göre denetlenir', async () => {
  const bos = new SqliteDepo(':memory:');
  const m2 = await motorBaslat(bos, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', belirtec: 'ayar-belirtec-2' });
  const P = (g: unknown, i: string) => new Promise<{ kod: number; v: any }>((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m2.port, path: '/api/firma', method: 'POST', headers: { 'x-denk-belirtec': 'ayar-belirtec-2', 'content-type': 'application/json', 'x-denk-istek': i } }, res => { let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: JSON.parse(s) })); });
    r.on('error', red); r.write(JSON.stringify(g)); r.end();
  });
  try {
    // Limited şirket işletme defteri tutamaz (VUK 177).
    const h = await P({ vergiNo: '4567890128', unvan: 'Örnek Ltd.', vergiDairesi: 'Kadıköy', hukukiYapi: 'limited', faaliyet: 'alim-satim', defterTuru: 'isletme', eArsiv: true }, 'firma-ilk-0000001');
    assert.equal(h.kod, 400); assert.match(h.v.hata, /bilanço/);
    assert.equal((await P({ vergiNo: '4567890128', unvan: 'Örnek', vergiDairesi: 'K', hukukiYapi: 'bilinmeyen', faaliyet: 'alim-satim', defterTuru: 'bilanco' }, 'firma-ilk-0000002')).kod, 400);
    const y = await P({ vergiNo: '4567890128', unvan: 'Örnek Ltd.', vergiDairesi: 'Kadıköy', hukukiYapi: 'limited', faaliyet: 'alim-satim', defterTuru: 'bilanco', eArsiv: true, il: 'İstanbul' }, 'firma-ilk-0000003');
    assert.equal(y.kod, 200, JSON.stringify(y.v)); assert.equal(y.v.kimlikTuru, 'vkn'); assert.deepEqual(y.v.subeler, []);
  } finally { m2.sunucu.close(); bos.kapat(); }
});
