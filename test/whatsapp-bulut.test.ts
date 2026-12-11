import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { BellekBulut, type BulutDeposu } from '../src/bulut/depo.ts';
import { PostgresBulut } from '../src/bulut/postgres.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutIstemci } from '../src/bulut/istemci.ts';
import { Esitleyici } from '../src/bulut/esitleme.ts';
import { GRAPH, gelenAc, gelenMuhurle, numaraOzeti } from '../src/belge/whatsapp.ts';
import { anahtarCiftiUret } from '../src/bulut/sifre.ts';
import { kuyruk } from '../src/belge/kuyruk.ts';

// WhatsApp'tan belge alma, bulut tarafı (hizmet: belge.kanallar): webhook → numara özetiyle firma → cihaz anahtarlarına
// mühürlü gelen kutusu → cihaz açıp onay kuyruğuna alır. Sunucu belgeyi açık saklamaz.
const saat = () => new Date('2026-12-11T21:00:00Z');
const mert: Kullanici = { id: 'u1', ad: 'Mert', rol: 'sahip' };
const SIR = 'uygulama-sirri', BIBER = 'biber-deneme';
const pdf = Buffer.from('%PDF-1.4 Kasım faturası 1.250,00 TL');
const govde = (mesajlar: unknown[]) => Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PNID' }, messages: mesajlar } }] }] }));
const belgeMesaji = (from: string, id: string, medya = 'MEDYA1') => ({ from, id, timestamp: '1796990000', type: 'document', document: { filename: 'fatura.pdf', mime_type: 'application/pdf', id: medya, sha256: createHash('sha256').update(pdf).digest('hex') } });

async function kur(depo: BulutDeposu = new BellekBulut()) {
  let indirmeHatasi = false;
  const sahteMeta: typeof fetch = async (u, init) => {
    const url = String(u);
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer meta-jeton');
    if (indirmeHatasi) return new Response('', { status: 500 });
    if (url === `${GRAPH}/MEDYA1`) return Response.json({ url: 'https://lookaside.fbsbx.com/x', file_size: pdf.length });
    if (url === 'https://lookaside.fbsbx.com/x') return new Response(new Uint8Array(pdf));
    return new Response('', { status: 404 });
  };
  const s = bulutServisi(depo, { saat, whatsapp: { dogrulamaJetonu: 'dogrula', uygulamaSirri: SIR, erisimJetonu: 'meta-jeton', biber: BIBER, fetch: sahteMeta } }).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const webhook = (ham: Buffer, imza = `sha256=${createHmac('sha256', SIR).update(ham).digest('hex')}`) =>
    fetch(`${adres}/v1/whatsapp/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': imza }, body: new Uint8Array(ham) });
  return { depo, adres, istemci: () => new BulutIstemci({ adres }), webhook, hataAc: (h: boolean) => { indirmeHatasi = h; }, kapat: () => new Promise<void>(r => s.close(() => r())) };
}

test('mühür: belge yalnız firmanın cihazlarının açtığı şifreyle saklanır; başka firmanın kimliğiyle açılmaz', () => {
  const a = anahtarCiftiUret(), b = anahtarCiftiUret(), yabanci = anahtarCiftiUret();
  const g = gelenMuhurle('F1', { mesajId: 'wamid.1', gonderen: '905321234567', numaraId: 'P', medyaId: 'M', tur: 'application/pdf', dosyaAdi: 'f.pdf', zaman: '2026-12-11T00:00:00.000Z' }, pdf, [{ id: 'A', acikAnahtar: a.acik }, { id: 'B', acikAnahtar: b.acik }]);
  assert.ok(!g.veri.includes(Buffer.from('Kasım')), 'sunucudaki veride belge açık değil');
  for (const [id, cift] of [['A', a], ['B', b]] as const) {
    const r = gelenAc('F1', { veri: g.veri, zarf: g.zarflar.find(z => z.cihazId === id)!.veri }, cift);
    assert.deepEqual(r.veri, pdf);
    assert.deepEqual([r.bilgi.dosyaAdi, r.bilgi.gonderenSon4], ['f.pdf', '4567']);
  }
  assert.throws(() => gelenAc('F1', { veri: g.veri, zarf: g.zarflar[0]!.veri }, yabanci));
  assert.throws(() => gelenAc('F2', { veri: g.veri, zarf: g.zarflar[0]!.veri }, a));
  assert.throws(() => gelenMuhurle('F1', { mesajId: 'x', gonderen: '1', numaraId: '', medyaId: '', tur: '', dosyaAdi: '', zaman: '' }, pdf, []));
});

async function pgDepo(): Promise<BulutDeposu | undefined> {
  const url = process.env.DENK_PG_TEST;
  if (!url) return undefined;
  const pg = new PostgresBulut(url);
  await pg.havuz.query('DROP TABLE IF EXISTS bulut_wa_zarf, bulut_wa_gelen, bulut_wa_numara, bulut_kurtarma, bulut_goruntu, bulut_paket, bulut_anahtar, bulut_davet, bulut_cihaz, bulut_firma, bulut_sema CASCADE');
  await pg.kur();
  return pg;
}

for (const [ad, depoKur] of [['bellek', async (): Promise<BulutDeposu> => new BellekBulut()], ['PostgreSQL', pgDepo]] as const)
test(`WhatsApp uçtan uca (${ad}): numara kaydı, webhook doğrulama ve imza, firmaya mühürlü kutu, cihazın onay kuyruğuna alması`, async t => {
  const depo = await depoKur();
  if (!depo) { t.skip('PostgreSQL yok (DENK_PG_TEST)'); return; }
  const o = await kur(depo);
  try {
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: '1234567890', unvan: 'Lezzet Durağı' });
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü');
    // Numara kaydı: sunucuda yalnız özet
    assert.deepEqual(await ea.whatsappNumaralari(['0532 123 45 67', '+90 532 123 4567']), { kayitli: ['905321234567'], cakisan: [] });
    assert.equal(await o.depo.waFirma(numaraOzeti('905321234567', BIBER)), ea.firmaId);
    // Başka firma aynı numarayı alamaz
    const b = new SqliteDepo(':memory:');
    b.kartYaz('firma', 'firma', { vergiNo: '4567890128', unvan: 'Başka' });
    const { esitleyici: eb } = await Esitleyici.firmaAc(b, o.istemci(), 'Başka');
    assert.deepEqual(await eb.whatsappNumaralari(['05321234567', '05420000000']), { kayitli: ['905420000000'], cakisan: ['905321234567'] });

    // Meta webhook kaydı: doğru jetonla challenge düz metin döner
    const v = await fetch(`${o.adres}/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=dogrula&hub.challenge=1158201444`);
    assert.equal([v.status, await v.text()].join(' '), '200 1158201444');
    assert.equal((await fetch(`${o.adres}/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=yanlis&hub.challenge=1`)).status, 403);
    // İmzasız ya da yanlış imzalı bildirim reddedilir
    const ham = govde([belgeMesaji('905321234567', 'wamid.A1'), belgeMesaji('905559998877', 'wamid.X9')]);
    assert.equal((await o.webhook(ham, 'sha256=00')).status, 401);
    // Kayıtlı numaranın belgesi alınır, tanınmayan numara atlanır; Meta aynı bildirimi yeniden gönderirse çift kayıt olmaz
    const r1 = await o.webhook(ham);
    assert.deepEqual(await r1.json(), { alinan: 1, bilinmeyen: 1 });
    assert.deepEqual(await (await o.webhook(ham)).json(), { alinan: 0, bilinmeyen: 1 });
    const kutu = await o.depo.gelenler(ea.firmaId, ea.cihazId, 10);
    assert.equal(kutu.length, 1);
    assert.ok(!kutu[0]!.veri.includes(Buffer.from('PDF')), 'sunucu belgeyi açık saklamaz');
    assert.equal((await o.depo.gelenler(eb.firmaId, eb.cihazId, 10)).length, 0, 'başka firma görmez');

    // Cihaz alır: onay kuyruğuna 'whatsapp' kanalıyla düşer, sunucudan silinir
    assert.deepEqual(await ea.whatsappAl(saat()), { alinan: 1, hatali: 0 });
    const k = kuyruk(a).filter(x => x.kanal === 'whatsapp');
    assert.deepEqual(k.map(x => [x.dosyaAdi, x.gonderen, x.durum]), [['fatura.pdf', 'WhatsApp …4567', 'okunamadi']]);
    assert.ok(k[0]!.uyarilar.some(u => /okunamadı/.test(u)), 'bozuk PDF de kuyruğa düşer, kutuda takılmaz');
    assert.equal((await o.depo.gelenler(ea.firmaId, ea.cihazId, 10)).length, 0);
    assert.deepEqual(await ea.whatsappAl(saat()), { alinan: 0, hatali: 0 });

    // İndirme başarısızsa 500: Meta yeniden dener
    o.hataAc(true);
    assert.equal((await o.webhook(govde([belgeMesaji('905321234567', 'wamid.A2')]))).status, 500);
  } finally { await o.kapat(); await depo.kapat?.(); }
});

test('WhatsApp uçları kanal kapalıyken 404; numara kaydını yalnız sahip yapar', async () => {
  const depo = new BellekBulut();
  const s = bulutServisi(depo, { saat }).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  try {
    assert.equal((await fetch(`${adres}/v1/whatsapp/webhook?hub.mode=subscribe`)).status, 404);
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: '1234567890', unvan: 'Lezzet' });
    const { esitleyici } = await Esitleyici.firmaAc(a, new BulutIstemci({ adres }), 'Mert');
    await assert.rejects(esitleyici.whatsappAl(), (e: any) => e.durum === 404);
  } finally { await new Promise<void>(r => s.close(() => r())); }
  const o = await kur();
  try {
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: '1234567890', unvan: 'Lezzet' });
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert');
    const davet = await ea.davetOlustur('musavir');
    const { esitleyici: eb } = await Esitleyici.davetleKatil(new SqliteDepo(':memory:'), o.istemci(), davet.kod, 'Selin');
    await assert.rejects(eb.whatsappNumaralari(['05321234567']), /yalnız işletme sahibinin/);
  } finally { await o.kapat(); }
});
