import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, calisan, simdi, hata } from './yardim/ortam.ts';
import { mcpAc, mcpKapat, mcpAnahtariGecerli, mcpErisimi, mcpIsle, ARACLAR, MCP_SURUMU } from '../src/mcp/sunucu.ts';
import { vknSorgula } from '../src/kartlar/vknSorgu.ts';
import { TestEntegratoru } from '../src/ebelge/entegrator.ts';
import { cariAc } from '../src/kartlar/cari.ts';

ornek(['asistan.mcp', 'KVKK'], 'MCP erişimi: varsayılan kapalı, yalnız sahip ve KVKK onayıyla açılır, anahtar yalnız özetiyle saklanır, kapatınca geçersiz', () => {
  const { depo } = ortam();
  assert.equal(mcpErisimi(depo).acik, false);
  assert.throws(() => mcpAc(depo, calisan, true, simdi), hata('YETKI'));
  assert.throws(() => mcpAc(depo, mert, false, simdi), hata('KVKK'));
  const { anahtar } = mcpAc(depo, mert, true, simdi);
  assert.match(anahtar, /^denk_mcp_/);
  assert.ok(!JSON.stringify(mcpErisimi(depo)).includes(anahtar), 'anahtarın kendisi saklanmaz');
  assert.equal(mcpAnahtariGecerli(depo, anahtar), true);
  assert.equal(mcpAnahtariGecerli(depo, anahtar + 'x'), false);
  assert.equal(mcpAnahtariGecerli(depo, ''), false);
  const ikinci = mcpAc(depo, mert, true, simdi).anahtar;
  assert.equal(mcpAnahtariGecerli(depo, anahtar), false, 'yeni anahtar eskisini geçersiz kılar');
  mcpKapat(depo, mert, simdi);
  assert.equal(mcpAnahtariGecerli(depo, ikinci), false);
  assert.ok(depo.denetimKayitlari().some(d => d.islem === 'MCP erişimi açıldı'));
});

test('MCP protokolü: initialize, tools/list salt okunur, tools/call motor ucunu çağırır, hatalar JSON-RPC biçiminde', async () => {
  const okunan: string[] = [];
  const oku = async (y: string) => { okunan.push(y); if (y.startsWith('/cariler')) throw new Error('kapalı'); return { tamam: true }; };
  const i = await mcpIsle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: MCP_SURUMU } }, oku) as any;
  assert.equal(i.result.serverInfo.name, 'denk'); assert.equal(i.result.protocolVersion, MCP_SURUMU);
  assert.equal(await mcpIsle({ jsonrpc: '2.0', method: 'notifications/initialized' }, oku), undefined, 'bildirime cevap yok');
  const l = await mcpIsle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, oku) as any;
  assert.equal(l.result.tools.length, ARACLAR.length);
  assert.ok(l.result.tools.every((t: any) => t.annotations.readOnlyHint === true));
  const c = await mcpIsle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'hesap_bakiyeleri', arguments: { bas: '2026-01-01', bit: '2026-11-30' } } }, oku) as any;
  assert.equal(c.result.isError, false); assert.deepEqual(JSON.parse(c.result.content[0].text), { tamam: true });
  assert.equal(okunan.at(-1), '/hesap-bakiyeleri?bas=2026-01-01&bit=2026-11-30');
  const e = await mcpIsle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'cariler' } }, oku) as any;
  assert.equal(e.result.isError, true);
  assert.equal((await mcpIsle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'vkn_sorgula', arguments: {} } }, oku) as any).error.code, -32602);
  assert.equal((await mcpIsle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'fatura_kes' } }, oku) as any).error.code, -32602);
  assert.equal((await mcpIsle({ jsonrpc: '2.0', id: 7, method: 'resources/list' }, oku) as any).error.code, -32601);
});

ornek(['cari.vkn-sorgu'], 'vergi numarası sorgulama: kontrol hanesi, mevcut cari, entegratörden e-Fatura kaydı ve unvan', async () => {
  const { depo } = ortam();
  await assert.rejects(vknSorgula(depo, '12345'), hata('VKN'));
  const yanlis = await vknSorgula(depo, '1234567891');
  assert.equal(yanlis.gecerli, false); assert.match(yanlis.uyari!, /Kontrol hanesi/);
  cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd. Şti.', vergiNo: '9876543217' }, mert, simdi);
  const yerel = await vknSorgula(depo, '987 654 3217');
  assert.equal(yerel.gecerli, true); assert.equal(yerel.kaynak, 'kontrol-hanesi'); assert.equal(yerel.mevcutCari?.unvan, 'Yıldız Ltd. Şti.');
  const ent = new TestEntegratoru();
  ent.kayitli.add('9876543217'); ent.unvanlar.set('9876543217', 'YILDIZ TİCARET LİMİTED ŞİRKETİ');
  const k = await vknSorgula(depo, '9876543217', ent);
  assert.equal(k.kaynak, 'entegrator'); assert.equal(k.eFatura, true); assert.equal(k.unvan, 'YILDIZ TİCARET LİMİTED ŞİRKETİ');
  const d = await vknSorgula(depo, '4567890128', ent);
  assert.equal(d.eFatura, false); assert.match(d.uyari!, /e-Arşiv/);
});

test('motor: MCP anahtarı yalnız izinli GET uçlarını okur, yazamaz, her okuma denetim kaydına geçer', async () => {
  const { motorBaslat } = await import('../src/arayuz/motor.ts');
  const { depo } = ortam();
  const mo = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, belirtec: 'b-mcp', saat: () => simdi });
  const url = (y: string) => `http://127.0.0.1:${mo.port}/api${y}`;
  const sahip = (y: string, govde: unknown) => fetch(url(y), { method: 'POST', headers: { 'x-denk-belirtec': 'b-mcp', 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
  try {
    assert.equal((await fetch(url('/cariler'), { headers: { 'x-denk-mcp': 'denk_mcp_yok' } })).status, 401, 'kapalıyken reddedilir');
    assert.notEqual((await sahip('/mcp/ac', {})).status, 200, 'KVKK onayı olmadan açılmaz');
    const r = await sahip('/mcp/ac', { kvkkOnayi: true });
    assert.equal(r.status, 200);
    const { anahtar } = await r.json() as any;
    // Anahtar tekrar koruması kaydında (motor-istek) saklanmaz; o kayıt eşitlenmez
    assert.ok(!depo.kartlar<{ sonuc: string }>('motor-istek').some(k => k.sonuc.includes(anahtar)), 'anahtar kayıtta yok');
    const { YEREL_KART_TURLERI } = await import('../src/bulut/gunluk.ts');
    assert.ok((YEREL_KART_TURLERI as readonly string[]).includes('motor-istek'));
    const m = { 'x-denk-mcp': anahtar };
    assert.equal((await fetch(url('/cariler'), { headers: m })).status, 200);
    assert.equal((await fetch(url('/vkn-sorgu?no=9876543217'), { headers: m })).status, 200);
    assert.equal((await fetch(url('/kullanicilar'), { headers: m })).status, 403, 'listede olmayan uç');
    assert.equal((await fetch(url('/depo'), { method: 'POST', headers: { ...m, 'content-type': 'application/json' }, body: '{"kod":"X","ad":"X"}' })).status, 403, 'yazamaz');
    assert.ok(depo.denetimKayitlari().some(d => d.islem === 'MCP okuma' && d.ayrinti === '/api/cariler'));
    assert.deepEqual(await (await fetch(url('/mcp'), { headers: { 'x-denk-belirtec': 'b-mcp' } })).json(), { acik: true, acilis: simdi.toISOString() });
    assert.equal((await sahip('/mcp/kapat', {})).status, 200);
    assert.equal((await fetch(url('/cariler'), { headers: m })).status, 401);
  } finally { mo.sunucu.close(); }
});
