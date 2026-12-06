import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnthropicIstemcisi } from '../src/asistan/anthropic.ts';

/** İnternete çıkmadan: SDK'ya sahte fetch verilir, giden istek ve cevap işleme denetlenir. */
function sahte(cevap: object, yakala: (govde: any, url: string, basliklar: Headers) => void) {
  return async (url: string | URL | Request, init?: RequestInit) => {
    yakala(JSON.parse(String(init?.body)), String(url), new Headers(init?.headers));
    return new Response(JSON.stringify(cevap), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
const mesaj = (icerik: object[], stop_reason = 'end_turn', ekstra: object = {}) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: icerik, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...ekstra });

test('Anthropic istemcisi: istek biçimi ve metin cevabı', async () => {
  let govde: any; let url = ''; let basliklar = new Headers();
  const ist = new AnthropicIstemcisi({ istemciSecenekleri: { apiKey: 'test', maxRetries: 0, fetch: sahte(mesaj([{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: 'KDV %20.' }]), (g, u, b) => { govde = g; url = u; basliklar = b; }) } });
  const c = await ist.tamamla({ sistem: 'sistem metni', mesajlar: [{ rol: 'kullanici', metin: 'KDV kaç?' }, { rol: 'asistan', metin: 'Hangi mal?' }, { rol: 'kullanici', metin: 'Ekmek' }], enCokToken: 16000 });
  assert.equal(c, 'KDV %20.');
  assert.match(url, /\/v1\/messages/);
  assert.equal(govde.model, 'claude-opus-5-5');
  assert.equal(govde.system, 'sistem metni');
  assert.equal(govde.max_tokens, 16000);
  assert.deepEqual(govde.thinking, { type: 'adaptive' });
  assert.equal(govde.output_config.effort, 'high');
  assert.equal(govde.fallbacks, 'default');
  assert.match(basliklar.get('anthropic-beta') ?? '', /server-side-fallback-2026-07-01/);
  assert.deepEqual(govde.messages.map((m: any) => m.role), ['user', 'assistant', 'user']);
});

test('Anthropic istemcisi: ret ve boş cevap hata atar (asistan yerel cevaba döner)', async () => {
  const ret = new AnthropicIstemcisi({ istemciSecenekleri: { apiKey: 'test', maxRetries: 0, fetch: sahte(mesaj([], 'refusal', { stop_details: { type: 'refusal', category: 'cyber', explanation: null } }), () => {}) } });
  await assert.rejects(ret.tamamla({ sistem: '', mesajlar: [{ rol: 'kullanici', metin: 'x' }], enCokToken: 100 }), /reddetti \(cyber\)/);
  const bos = new AnthropicIstemcisi({ istemciSecenekleri: { apiKey: 'test', maxRetries: 0, fetch: sahte(mesaj([]), () => {}) } });
  await assert.rejects(bos.tamamla({ sistem: '', mesajlar: [{ rol: 'kullanici', metin: 'x' }], enCokToken: 100 }), /Boş cevap/);
});

test('Anthropic istemcisi: uzunluk sınırında kesilen cevap işaretlenir', async () => {
  const ist = new AnthropicIstemcisi({ istemciSecenekleri: { apiKey: 'test', maxRetries: 0, fetch: sahte(mesaj([{ type: 'text', text: 'Yarım' }], 'max_tokens'), () => {}) } });
  assert.match(await ist.tamamla({ sistem: '', mesajlar: [{ rol: 'kullanici', metin: 'x' }], enCokToken: 100 }), /kesildi/);
});
