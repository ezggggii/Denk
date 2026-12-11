import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { zipAc } from '../src/genel/xlsx.ts';
import { iso88599Oku } from '../src/vergi/ebeyanname.ts';

// Vergi & Beyanname > e-Beyanname dosyası (hizmet: vergi.beyanname): motor paketi base64 ZIP olarak verir.
const depo = new SqliteDepo(':memory:');
denemeVerisiKur(depo);
const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-11-30', saat: () => new Date('2026-11-30T09:00:00Z'), belirtec: 'eb-belirtec' });
after(() => { m.sunucu.close(); depo.kapat(); });
const iste = (yol: string): Promise<{ kod: number; v: any }> => new Promise((ok, red) => {
  const r = request({ host: '127.0.0.1', port: m.port, path: yol, headers: { 'x-denk-belirtec': 'eb-belirtec' } }, res => {
    let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode ?? 0, v: s ? JSON.parse(s) : null }));
  });
  r.on('error', red); r.end();
});

test('motor: KDV1 paketi iner, içindeki XML ISO-8859-9 ve kredi kartı tutarı yazılır; dönem zorunlu', async () => {
  const r = await iste('/api/vergi/ebeyanname?donem=2026-11&krediKarti=123450');
  assert.equal(r.kod, 200, JSON.stringify(r.v));
  assert.equal(r.v.paketAdi, 'KDV1_1234567890_202611.zip');
  const dosyalar = zipAc(Buffer.from(r.v.paket, 'base64'));
  const xml = iso88599Oku(dosyalar.get('KDV1_1234567890_202611.xml')!);
  assert.match(xml, /kodVer="KDV1_45"/);
  assert.match(xml, /<vdKodu>034272<\/vdKodu>/);
  assert.match(xml, /<krediKarti>1234.50<\/krediKarti>/);
  assert.equal((await iste('/api/vergi/ebeyanname')).kod, 400);
});

test('motor: geçici vergi paketi (deneme firması, kurum) iner; yıl ve dönem denetlenir', async () => {
  const r = await iste('/api/vergi/ebeyanname?tur=gecici&yil=2026&ceyrek=3');
  assert.equal(r.kod, 200, JSON.stringify(r.v));
  assert.equal(r.v.paketAdi, 'KGECICI_1234567890_202609.zip');
  const xml = iso88599Oku(zipAc(Buffer.from(r.v.paket, 'base64')).get('KGECICI_1234567890_202609.xml')!);
  assert.match(xml, /kodVer="KGECICI_39"/);
  assert.match(xml, /<donem><tip>3aylik<\/tip><yil>2026<\/yil><ay>9<\/ay><\/donem>/);
  assert.match(xml, /<tdhpAktifSatiri><kod>1122<\/kod>/);
  assert.equal((await iste('/api/vergi/ebeyanname?tur=gecici&yil=2026&ceyrek=4')).kod, 400);
  assert.equal((await iste('/api/vergi/ebeyanname?tur=yillik&yil=2026&ceyrek=1')).kod, 400);
});
