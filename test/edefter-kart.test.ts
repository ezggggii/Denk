import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { X509Certificate, createSign } from 'node:crypto';
import { imzaDogrula } from '../src/edefter/imza.ts';
import { xadesImzala } from '../src/edefter/imza.ts';
import { kartiDene, kartlariListele, kartMuhuru, type MuhurIstegi, type MuhurKoprusu, type MuhurYaniti } from '../src/edefter/kart.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';

// Mali mühür kartı köprüsü: kabuk (masaustu/muhur, SoftHSM ile ayrıca denenir) burada aynı satır protokolünü konuşan
// sahte kartla taklit edilir. Özel anahtar "kartta" kalır; motor yalnız imza ister ve imzayı sertifikayla doğrular.
const yol = (ad: string) => new URL(`./veri/gib/${ad}`, import.meta.url);
const anahtar = readFileSync(yol('test-muhur-anahtar.pem'), 'utf8');
const sertPem = readFileSync(yol('test-muhur-sertifika.pem'), 'utf8');
const der = new X509Certificate(sertPem).raw.toString('hex');
const PIN = '123456';

function sahteKart(o: { yanlisAnahtar?: string } = {}): MuhurKoprusu & { istekler: MuhurIstegi[] } {
  const istekler: MuhurIstegi[] = [];
  const f = async (i: MuhurIstegi): Promise<MuhurYaniti> => {
    istekler.push(i);
    if (i.islem === 'listele') return { kitaplik: '/usr/lib/libakisp11.so', kartlar: [{ yuva: 3, etiket: 'MALI MUHUR', uretici: 'AKIS', seri: '0001', sertifikalar: [{ kimlik: 'a1', etiket: 'Mühür', der }] }] };
    if (i.pin !== PIN) return { hata: 'PIN kabul edilmedi: CKR_PIN_INCORRECT' };
    if (i.sertifika !== 'a1' || i.yuva !== 3) return { hata: 'Sertifikaya ait özel anahtar kartta bulunamadı' };
    return { imza: createSign('sha256').update(Buffer.from(i.veri, 'hex')).sign(o.yanlisAnahtar ?? anahtar).toString('hex') };
  };
  return Object.assign(f, { istekler });
}

test('kart: listeleme sertifika özetini verir', async () => {
  const l = await kartlariListele(sahteKart(), undefined, new Date('2026-12-10T00:00:00Z'));
  assert.equal(l.kitaplik, '/usr/lib/libakisp11.so');
  assert.equal(l.kartlar[0].yuva, 3);
  const s = l.kartlar[0].sertifikalar[0];
  assert.equal(s.kimlik, 'a1');
  assert.equal(s.vergiNo, '1234567890', 'mühür sertifikasındaki vergi numarası okunur');
  assert.ok(s.sahibi.length > 0);
  assert.match(s.gecerlilikBit, /^\d{4}-/);
  await assert.rejects(kartlariListele(undefined), /yalnız masaüstü/);
});

test('kart: XAdES imzası kartla atılır ve doğrulanır; yanlış PIN ve başka anahtar reddedilir', async () => {
  const k = sahteKart();
  const simdi = new Date('2026-12-10T00:00:00Z');
  const m = await kartMuhuru(k, { yuva: 3, sertifika: 'a1', pin: PIN }, simdi);
  const xml = '<edefter:defter xmlns:edefter="http://www.edefter.gov.tr" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"><a Id="x">deneme</a></edefter:defter>';
  const imzali = await xadesImzala(xml, m, simdi);
  assert.deepEqual(imzaDogrula(imzali).hatalar, []);
  assert.ok(k.istekler.some(i => i.islem === 'imzala'));

  const yanlis = await kartMuhuru(k, { yuva: 3, sertifika: 'a1', pin: '000000' }, simdi);
  await assert.rejects(xadesImzala(xml, yanlis, simdi), /PIN kabul edilmedi/);
  await assert.rejects(kartMuhuru(k, { yuva: 9, sertifika: 'a1', pin: PIN }, simdi), /takılı değil/);
  await assert.rejects(kartMuhuru(k, { yuva: 3, sertifika: 'ff', pin: PIN }, simdi), /bulunamadı/);

  // Kart başka bir anahtarla imzalarsa (sertifika bu karta ait değil) imza kabul edilmez.
  const { generateKeyPairSync } = await import('node:crypto');
  const baska = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  await assert.rejects(kartiDene(sahteKart({ yanlisAnahtar: baska }), { yuva: 3, sertifika: 'a1', pin: PIN }, simdi), /doğrulanamadı/);
  assert.equal((await kartiDene(k, { yuva: 3, sertifika: 'a1', pin: PIN }, simdi)).tamam, true);
});

test('kart: süresi geçmiş sertifikayla mühür kurulmaz', async () => {
  const bit = new X509Certificate(sertPem).validTo;
  await assert.rejects(kartMuhuru(sahteKart(), { yuva: 3, sertifika: 'a1', pin: PIN }, new Date(Date.parse(bit) + 86_400_000)), /süresi geçmiş/);
});

test('motor: kart listesi ve deneme; PIN kayıtlara yazılmaz; yetki', async () => {
  const depo = new SqliteDepo(':memory:');
  const k = sahteKart();
  const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-12-10', saat: () => new Date('2026-12-10T09:00:00Z'), belirtec: 'kart-b', muhur: k });
  const c = await motorBaslat(depo, { kullanici: { id: 'c', ad: 'Çalışan', rol: 'calisan' }, bugun: () => '2026-12-10', belirtec: 'kart-c', muhur: k });
  const yok = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, bugun: () => '2026-12-10', belirtec: 'kart-y' });
  const iste = async (port: number, b: string, y: string, g?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${port}/api${y}`, g === undefined ? { headers: { 'x-denk-belirtec': b } } : { method: 'POST', headers: { 'x-denk-belirtec': b, 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(g) });
    return { kod: r.status, v: await r.json() as any };
  };
  try {
    const l = await iste(m.port, 'kart-b', '/muhur/kartlar');
    assert.equal(l.v.masaustu, true); assert.equal(l.v.kartlar[0].sertifikalar[0].kimlik, 'a1');
    assert.deepEqual((await iste(yok.port, 'kart-y', '/muhur/kartlar')).v, { masaustu: false, kartlar: [] });
    assert.equal((await iste(c.port, 'kart-c', '/muhur/kartlar')).kod, 403);
    assert.equal((await iste(m.port, 'kart-b', '/muhur/dene', { yuva: 3, sertifika: 'a1', pin: '000000' })).kod, 400);
    const d = await iste(m.port, 'kart-b', '/muhur/dene', { yuva: 3, sertifika: 'a1', pin: PIN });
    assert.equal(d.kod, 200); assert.equal(d.v.tamam, true);
    const tablolar = depo.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    const hepsi = tablolar.map(t => JSON.stringify(depo.db.prepare(`SELECT * FROM "${t.name}"`).all())).join('');
    assert.ok(hepsi.includes('mali mühür denendi'), 'deneme denetim izinde');
    assert.ok(!hepsi.includes(PIN), 'PIN hiçbir kayda yazılmaz');
  } finally { for (const x of [m, c, yok]) x.sunucu.close(); depo.kapat(); }
});
