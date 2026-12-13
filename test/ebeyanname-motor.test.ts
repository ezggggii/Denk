import { test, after } from 'node:test';
import { ornek } from './yardim/ornek.ts';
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

ornek(['vergi.beyanname'], 'motor: KDV1 paketi iner, içindeki XML ISO-8859-9 ve kredi kartı tutarı yazılır; dönem zorunlu', async () => {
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

test('motor: muhtasar ve prim hizmet paketi ile SGK işe giriş bildirgesi', async () => {
  const { firmaKaydet, firmaOku } = await import('../src/kartlar/firma.ts');
  const { personelEkle, personelGuncelle, bordroKaydet } = await import('../src/bordro/bordro.ts');
  const { Defter } = await import('../src/cekirdek/defter.ts');
  const sahip = { id: 's', ad: 'Sahip', rol: 'sahip' as const }, mm = { id: 'm', ad: 'SMMM', rol: 'mali-musavir' as const };
  const { kimlikTuru: _k, ...f } = firmaOku(depo)!;
  firmaKaydet(depo, { ...f, sgkSicil: '25123010101234560340155000' }, sahip);
  const p = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000382', giris: '2026-11-03', brut: 3_303_000n }, sahip);
  personelGuncelle(depo, p.kod, { meslekKodu: '5223.08' }, sahip);
  // Ay içinde başlamadan önce: SGK bildirgesi motor yolundan iner, son gün bir gün önce
  const g = await iste(`/api/bordro/sgk-bildirge?tur=giris&kod=${p.kod}`);
  assert.equal(g.kod, 200, JSON.stringify(g.v));
  assert.match(g.v.xml, /<SGK4AISEGIRIS><ISYERI ISYERISICIL="251230101012345603401"/);
  assert.deepEqual(g.v.sonGun, [{ kod: p.kod, sonGun: '2026-11-02' }]);
  assert.equal((await iste(`/api/bordro/sgk-bildirge?tur=yanlis&kod=${p.kod}`)).kod, 400);
  bordroKaydet(depo, new Defter(depo, () => new Date('2026-11-30T09:00:00Z')), '2026-11', mm);
  const r = await iste('/api/vergi/ebeyanname?tur=muhsgk&donem=2026-11');
  assert.equal(r.kod, 200, JSON.stringify(r.v));
  assert.equal(r.v.paketAdi, 'MUHSGK_1234567890_202611.zip');
  const xml = iso88599Oku(zipAc(Buffer.from(r.v.paket, 'base64')).get('MUHSGK_1234567890_202611.xml')!);
  assert.match(xml, /kodVer="MUHSGK_22"/);
  // 3-30 Kasım: 28 gün; 33.030 × 28/30 = 30.828,00 (asgari ücretli, vergi yok)
  assert.match(xml, /<gun>28<\/gun><hakEdilenUcret>30828.00<\/hakEdilenUcret><iseGirisGun>03<\/iseGirisGun><iseGirisAy>11<\/iseGirisAy>/);
});
