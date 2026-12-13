import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, connect, type AddressInfo } from 'node:net';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { baslikCoz, epostaCoz, epostaBelgeleriniCek } from '../src/belge/eposta.ts';
import { kuyrukDurumu } from '../src/belge/kuyruk.ts';

// Belge e-postası (hizmet: belge.kanallar): posta kutusundaki eklerin onay kuyruğuna düşmesi. Sahte IMAP sunucusuyla.
const XML = `<?xml version="1.0"?><Invoice/>`;
function eposta(kimden: string, mesajId: string, ekAdi: string, ek: string) {
  return [`From: "Ayşe" <${kimden}>`, `Subject: =?UTF-8?B?${Buffer.from('Kasım faturası').toString('base64')}?=`, `Message-ID: <${mesajId}>`, 'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="SINIR"', '', '--SINIR', 'Content-Type: text/plain; charset=utf-8', '', 'Merhaba, fatura ekte.', '--SINIR',
    `Content-Type: application/octet-stream; name="${ekAdi}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(ekAdi)}`, '',
    Buffer.from(ek).toString('base64').replace(/(.{76})/g, '$1\r\n'), '--SINIR--', ''].join('\r\n');
}

/** Yalnız LOGIN, SELECT, UID SEARCH, UID FETCH, UID STORE ve LOGOUT bilen sahte IMAP sunucusu. */
function sahteImap(mesajlar: Map<number, string>, sifre = 'uygulama-sifresi') {
  const okunan = new Set<number>();
  const sunucu = createServer(s => {
    s.write('* OK IMAP hazır\r\n');
    let t = '';
    s.on('data', d => {
      t += d.toString();
      for (let i = t.indexOf('\r\n'); i >= 0; i = t.indexOf('\r\n')) {
        const satir = t.slice(0, i); t = t.slice(i + 2);
        const [etiket, ...k] = satir.split(' ');
        const komut = k.join(' ');
        if (/^LOGIN/.test(komut)) s.write(komut.includes(`"${sifre}"`) ? `${etiket} OK giriş\r\n` : `${etiket} NO yanlış\r\n`);
        else if (/^SELECT/.test(komut)) s.write(`* ${mesajlar.size} EXISTS\r\n${etiket} OK [READ-WRITE] seçildi\r\n`);
        else if (/^UID SEARCH UNSEEN/.test(komut)) s.write(`* SEARCH ${[...mesajlar.keys()].filter(u => !okunan.has(u)).join(' ')}\r\n${etiket} OK\r\n`);
        else if (/^UID FETCH (\d+)/.test(komut)) { const u = Number(/(\d+)/.exec(komut)![1]); const m = Buffer.from(mesajlar.get(u)!); s.write(`* 1 FETCH (UID ${u} BODY[] {${m.length}}\r\n`); s.write(m); s.write(`)\r\n${etiket} OK\r\n`); }
        else if (/^UID STORE (\d+)/.test(komut)) { okunan.add(Number(/(\d+)/.exec(komut)![1])); s.write(`${etiket} OK\r\n`); }
        else if (/^LOGOUT/.test(komut)) { s.write(`* BYE\r\n${etiket} OK\r\n`); s.end(); }
        else s.write(`${etiket} BAD\r\n`);
      }
    });
  });
  return new Promise<{ port: number; okunan: Set<number>; kapat: () => void }>(r => sunucu.listen(0, '127.0.0.1', () => r({ port: (sunucu.address() as AddressInfo).port, okunan, kapat: () => sunucu.close() })));
}
const baglayici = (a: { sunucu: string; port: number }) => connect(a.port, a.sunucu);

test('MIME: kodlu konu, UTF-8 dosya adı ve base64 ek çözülür', () => {
  assert.equal(baslikCoz('=?ISO-8859-9?Q?=DE=FDrket_fatura?='), 'Şırket fatura');
  const e = epostaCoz(Buffer.from(eposta('ayse@ornek.com', 'm1@ornek', 'şubat fatura.xml', XML)));
  assert.equal(e.kimden, 'ayse@ornek.com');
  assert.equal(e.konu, 'Kasım faturası');
  assert.deepEqual(e.ekler.map(x => [x.ad, x.veri.toString()]), [['şubat fatura.xml', XML]]);
});

test('posta kutusundaki ekler kuyruğa düşer, e-posta okundu işaretlenir, tekrar alınmaz; izinli gönderen ve yanlış şifre', async () => {
  const { depo } = ortam();
  const m = new Map([[11, eposta('ayse@ornek.com', 'm1@ornek', 'fatura.xml', XML)], [12, eposta('yabanci@spam.com', 'm2@spam', 'x.pdf', '%PDF-1.4')], [13, eposta('ayse@ornek.com', 'm3@ornek', 'not.txt', 'merhaba')]]);
  const s = await sahteImap(m);
  try {
    const ayar = { sunucu: '127.0.0.1', port: s.port, kullanici: 'belge@denk.test', sifre: 'uygulama-sifresi', izinliGonderenler: ['Ayse@ornek.com'] };
    const r = await epostaBelgeleriniCek(depo, ayar, mert, { baglayici, simdi });
    assert.equal(r.eposta, 3);
    assert.equal(r.belge, 1);
    assert.ok(r.atlanan.some(x => /yabanci@spam.com/.test(x)) && r.atlanan.some(x => /not.txt/.test(x)));
    assert.deepEqual([...s.okunan].sort(), [11, 12, 13]);
    assert.deepEqual(kuyrukDurumu(depo).kanal, { eposta: 1 });
    // Aynı e-posta yeniden okunmamış görünse de ikinci kez alınmaz (Message-ID kaydı)
    s.okunan.clear();
    const r2 = await epostaBelgeleriniCek(depo, ayar, mert, { baglayici, simdi });
    assert.equal(r2.belge, 0);
    await assert.rejects(epostaBelgeleriniCek(depo, { ...ayar, sifre: 'yanlis' }, mert, { baglayici, simdi }), hata('EPOSTA'));
  } finally { s.kapat(); }
});

test('motor: bağlantı şifreyi kasaya yazar, dener; "şimdi kontrol et" ekleri kuyruğa alır', async () => {
  const { SqliteDepo } = await import('../src/depo/sqlite.ts');
  const { denemeVerisiKur } = await import('../src/genel/deneme.ts');
  const { motorBaslat } = await import('../src/arayuz/motor.ts');
  const { request } = await import('node:http');
  const depo = new SqliteDepo(':memory:');
  denemeVerisiKur(depo);
  const kasa = new Map<string, string>();
  const s = await sahteImap(new Map([[5, eposta('ayse@ornek.com', 'm9@ornek', 'fis.xml', XML)]]), 'GIZLI-ZOHO-77');
  const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', saat: () => simdi, belirtec: 'ep-belirtec', epostaBaglayici: baglayici,
    sirKasasi: { async oku(a) { return kasa.get(a); }, async yaz(a, d) { kasa.set(a, d); return true; } } });
  let n = 0;
  const iste = (yol: string, govde?: unknown): Promise<{ kod: number; v: any }> => new Promise((ok, red) => {
    const r = request({ host: '127.0.0.1', port: m.port, path: yol, method: govde ? 'POST' : 'GET', headers: { 'x-denk-belirtec': 'ep-belirtec', ...(govde ? { 'content-type': 'application/json', 'x-denk-istek': `ep-istek-${String(++n).padStart(6, '0')}` } : {}) } }, res => {
      let t = ''; res.on('data', c => (t += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: t ? JSON.parse(t) : null }));
    });
    r.on('error', red); if (govde) r.write(JSON.stringify(govde)); r.end();
  });
  try {
    assert.equal((await iste('/api/belge/eposta')).v.baglanti, null);
    const b = (await iste('/api/belge/eposta/baglanti', { sunucu: '127.0.0.1', port: s.port, kullanici: 'belge@denk.test', sifre: 'GIZLI-ZOHO-77' })).v;
    assert.equal(b.basarili, true, b.mesaj);
    assert.match(b.mesaj, /1 okunmamış/);
    assert.equal(kasa.get('eposta-belge-denk-test'), 'GIZLI-ZOHO-77');
    assert.ok(!JSON.stringify((await iste('/api/belge/eposta')).v).includes('GIZLI-ZOHO-77'), 'şifre ekrana dönmez');
    const c = (await iste('/api/belge/eposta/cek', {})).v;
    assert.deepEqual([c.eposta, c.belge], [1, 1]);
  } finally { m.sunucu.close(); depo.kapat(); s.kapat(); }
});
