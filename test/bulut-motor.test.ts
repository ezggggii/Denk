import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { BellekBulut } from '../src/bulut/depo.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutYoneticisi, type SirKasasi } from '../src/bulut/yonetici.ts';

const kasa = (yazilabilir = true): SirKasasi & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, async oku(ad) { return m.get(ad); }, async yaz(ad, d) { if (!yazilabilir) return false; m.set(ad, d); return true; } };
};
const sahip = { id: 's', ad: 'Sahip', rol: 'sahip' as const };
const bekle = (ms: number) => new Promise(r => setTimeout(r, ms));

async function motor(depo: SqliteDepo, yonetici: BulutYoneticisi, bulutAdresi?: string) {
  const m = await motorBaslat(depo, { kullanici: sahip, bugun: () => '2026-11-30', belirtec: 'belirtec-bulut', bulut: yonetici, ...(bulutAdresi ? { bulutAdresi } : {}) });
  const adres = `http://127.0.0.1:${m.port}/api`;
  const api = async (yol: string, govde?: unknown) => {
    const r = await fetch(`${adres}${yol}`, govde === undefined ? { headers: { 'x-nizam-belirtec': 'belirtec-bulut' } }
      : { method: 'POST', headers: { 'x-nizam-belirtec': 'belirtec-bulut', 'content-type': 'application/json', 'x-nizam-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
    const v = await r.json() as any;
    if (!r.ok) throw Object.assign(new Error(v.hata), { kod: r.status });
    return v;
  };
  return { api, kapat: () => m.sunucu.close() };
}

test('motor + bulut: sahip açar, müşavir katılır, onaylanır; yeni kayıt kendiliğinden karşıya geçer', async () => {
  const s = bulutServisi(new BellekBulut()).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const bulutAdresi = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const a = new SqliteDepo(':memory:'); denemeVerisiKur(a);
  const b = new SqliteDepo(':memory:');
  const ka = kasa(), kb = kasa();
  const ya = new BulutYoneticisi(() => a, ka, { gecikmeMs: 10, aralikMs: 60_000 });
  const yb = new BulutYoneticisi(() => b, kb, { gecikmeMs: 10, aralikMs: 60_000 });
  const ma = await motor(a, ya, bulutAdresi), mb = await motor(b, yb);
  try {
    assert.deepEqual(await ma.api('/bulut'), { bagli: false, durum: 'kapali', bekleyen: 0, varsayilanAdres: bulutAdresi, kullanilabilir: true });
    const d = await ma.api('/bulut/ac', { cihazAdi: 'Dükkân' });
    assert.equal(d.durum, 'hazir');
    assert.ok(ka.m.has('bulut-cihaz'), 'cihaz sırları kasada');
    assert.ok(!JSON.stringify(a.db.prepare('SELECT * FROM esitleme_ayar').all()).includes(JSON.parse(ka.m.get('bulut-cihaz')!).jeton), 'jeton veritabanına yazılmaz');

    const davet = await ma.api('/bulut/davet', { rol: 'musavir' });
    await assert.rejects(mb.api('/bulut/katil', { kod: davet.kod, cihazAdi: 'Müşavir' }), /adresi eksik/);
    const k = await mb.api('/bulut/katil', { adres: bulutAdresi, kod: davet.kod, cihazAdi: 'Müşavir' });
    assert.equal(k.durum, 'anahtar-bekleniyor');

    const cihazlar = await ma.api('/bulut/cihazlar');
    const mus = cihazlar.find((c: any) => c.rol === 'musavir');
    assert.equal(mus.onayli, false);
    await assert.rejects(ma.api('/bulut/anahtar-ver', { cihazId: mus.id, parmakIzi: 'AAAA BBBB CCCC DDDD EEEE' }), /Parmak izi uymuyor/);
    await ma.api('/bulut/anahtar-ver', { cihazId: mus.id, parmakIzi: k.parmakIzi });
    assert.equal((await mb.api('/bulut/esitle', {})).durum, 'hazir');
    assert.deepEqual(b.fisler(), a.fisler());

    // Motorda yazılan kayıt kendiliğinden buluta gider
    await ma.api('/cari', { unvan: 'Buluttan Gelen Ltd.', tur: 'musteri', vergiNo: '1234567890' });
    await bekle(200);
    await mb.api('/bulut/esitle', {});
    assert.ok((await mb.api('/cariler')).some((c: any) => c.unvan === 'Buluttan Gelen Ltd.'));

    // Bulut kapanırsa iş durmaz; durum "bağlantı yok" olur
    await new Promise<void>(r => s.close(() => r()));
    s.closeAllConnections();
    const yok = await mb.api('/bulut/esitle', {});
    assert.equal(yok.durum, 'baglanti-yok');
    assert.match(yok.mesaj, /güvende/);
  } finally { ma.kapat(); mb.kapat(); ya.durdur(); yb.durdur(); s.close(); }
});

test('bulut yöneticisi: kasaya yazılamıyorsa bulut açılmaz; yetkisiz kişi açamaz; açılışta kasadaki sırla yeniden bağlanır', async () => {
  const s = bulutServisi(new BellekBulut()).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  try {
    const a = new SqliteDepo(':memory:'); denemeVerisiKur(a);
    await assert.rejects(new BulutYoneticisi(() => a, kasa(false)).ac(adres, 'X', sahip), /kasasına yazılamıyor/);
    await assert.rejects(new BulutYoneticisi(() => a, kasa()).ac(adres, 'X', { id: 'c', ad: 'Çalışan', rol: 'calisan' } as never), /işletme sahibi/);
    const k = kasa();
    const y1 = new BulutYoneticisi(() => a, k);
    await y1.ac(adres, 'Dükkân', sahip);
    y1.durdur();
    const y2 = new BulutYoneticisi(() => a, k);
    await y2.baslat();
    assert.equal(y2.durum().bagli, true);
    y2.durdur();
    const y3 = new BulutYoneticisi(() => a, kasa());
    await y3.baslat();
    assert.match(y3.durum().mesaj ?? '', /kasada bulunamadı/);
  } finally { s.close(); }
});
