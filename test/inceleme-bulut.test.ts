import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { Defter, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { anahtarSar, kurtarmaAnahtariUret, veriAnahtariUret } from '../src/guvenlik/anahtar.ts';
import { BellekBulut } from '../src/bulut/depo.ts';
import { bulutServisi, type ServisAyarlari } from '../src/bulut/servis.ts';
import { BulutIstemci } from '../src/bulut/istemci.ts';
import { Esitleyici } from '../src/bulut/esitleme.ts';
import { ayarOku, gunlukKurulu } from '../src/bulut/gunluk.ts';
import { anahtarCiftiUret } from '../src/bulut/sifre.ts';
import { BulutYoneticisi, type SirKasasi } from '../src/bulut/yonetici.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const selin: Kullanici = { id: 'u2', ad: 'Selin Kaya', rol: 'mali-musavir' };
const saat = () => new Date('2026-12-07T09:00:00Z');
const VKN = '1234567890';

async function ortam(ayar: ServisAyarlari = {}) {
  const s = bulutServisi(new BellekBulut(), { saat, ...ayar }).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  // Seçilen istekleri bir kez düşüren fetch: ağ kopması benzetimi
  const bozulacak: { yontem: string; yol: RegExp }[] = [];
  const f: typeof fetch = async (u, i) => {
    const n = bozulacak.findIndex(b => b.yontem === (i?.method ?? 'GET') && b.yol.test(new URL(String(u)).pathname));
    if (n >= 0) { bozulacak.splice(n, 1); throw new Error('bağlantı koptu'); }
    return fetch(u, i);
  };
  return {
    adres, bozulacak, f, istemci: () => new BulutIstemci({ adres, fetch: f }),
    kapat: () => new Promise<void>(r => s.close(() => r())),
  };
}
const kasa = (): SirKasasi & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, async oku(ad) { return m.get(ad); }, async yaz(ad, d) { m.set(ad, d); return true; } };
};

async function katil(o: Awaited<ReturnType<typeof ortam>>, ea: Esitleyici) {
  const b = new SqliteDepo(':memory:');
  const { esitleyici: eb } = await Esitleyici.davetleKatil(b, o.istemci(), (await ea.davetOlustur('musavir')).kod, 'Selin ofis');
  await ea.anahtarVer(eb.cihazId, eb.parmakIzi);
  return { b, eb };
}

test('bulut: "eşitleme açıldı" denetim kaydı katılan cihaza bir kez gelir', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü');
    await ea.esitle();
    const { b, eb } = await katil(o, ea);
    assert.equal((await eb.esitle()).durum, 'hazir');
    assert.equal(b.denetimKayitlari().filter(k => k.islem === 'bulut eşitlemesi açıldı').length, 1);
    assert.equal(a.denetimKayitlari().filter(k => k.islem === 'bulut eşitlemesi açıldı').length, 1);
  } finally { await o.kapat(); }
});

test('bulut: iki cihaz aynı ayı kilitlerse eşitleme durmaz', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü');
    const { b, eb } = await katil(o, ea);
    await eb.esitle();
    new Defter(a, saat).donemKilitle('2026-10', selin, 'Ekim kapandı');
    new Defter(b, saat).donemKilitle('2026-10', selin, 'Ekim kapandı');
    await ea.esitle();
    assert.equal((await eb.esitle()).durum, 'hazir');
    assert.equal((await ea.esitle()).durum, 'hazir');
    assert.equal(eb.durum().durum, 'hazir');
    assert.deepEqual([...a.kilitliDonemler()], ['2026-10']);
    assert.deepEqual([...b.kilitliDonemler()], ['2026-10']);
  } finally { await o.kapat(); }
});

test('bulut: anlık görüntü gönderilemezse açma geri alınır; yeniden denenince açılır, sırlar kasada', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:'); denemeVerisiKur(a);
    const k = kasa();
    o.bozulacak.push({ yontem: 'PUT', yol: /^\/v1\/goruntu$/ });
    const y = new BulutYoneticisi(() => a, k, { fetch: o.f });
    await assert.rejects(y.ac(o.adres, 'Dükkân', mert), /Buluta ulaşılamadı/);
    assert.equal(gunlukKurulu(a.db), false, 'yarım kalan açma iz bırakmaz');
    assert.ok(!a.denetimKayitlari().some(x => x.islem === 'bulut eşitlemesi açıldı'));
    const d = await y.ac(o.adres, 'Dükkân', mert);
    assert.equal(d.bagli, true); assert.equal(d.durum, 'hazir');
    const sir = JSON.parse(k.m.get('bulut-cihaz')!);
    assert.equal(typeof sir.jeton, 'string');
    // Kasadaki sır veritabanındaki cihaza ait: program yeniden açılınca bağlanır
    y.durdur();
    const y2 = new BulutYoneticisi(() => a, k);
    await y2.baslat();
    assert.equal(y2.durum().bagli, true);
    assert.equal((await y2.esitle()).durum, 'hazir');
    y2.durdur();
  } finally { await o.kapat(); }
});

test('bulut: sırlar yerel yazımdan önce kasaya yazılır', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    let yazildi: unknown;
    const { sirlar } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert', undefined, async s => {
      assert.equal(gunlukKurulu(a.db), false, 'yerel yazımdan önce');
      yazildi = s;
    });
    assert.equal(yazildi, sirlar);
  } finally { await o.kapat(); }
});

test('bulut: kurtarma sırasında görüntü alınamazsa geri alınır; yeniden denenince kurtarılır', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: VKN, unvan: 'Lezzet' });
    new Defter(a, saat).kaydet({ tarih: '2026-11-03', aciklama: 'Satış', satirlar: [{ hesap: '100.01', borc: 500n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 500n }] }, mert);
    const veriAnahtari = veriAnahtariUret(), kod = kurtarmaAnahtariUret();
    await Esitleyici.firmaAc(a, o.istemci(), 'Eski', { vkn: VKN, anahtarDosyasi: anahtarSar(veriAnahtari, kod), veriAnahtari });

    const r = new SqliteDepo(':memory:');
    o.bozulacak.push({ yontem: 'GET', yol: /^\/v1\/goruntu$/ });
    await assert.rejects(Esitleyici.kurtar(r, o.istemci(), VKN, kod, 'Yeni'), /Buluta ulaşılamadı/);
    assert.equal(gunlukKurulu(r.db), false);
    const { esitleyici: er } = await Esitleyici.kurtar(r, o.istemci(), VKN, kod, 'Yeni');
    assert.equal(er.durum().durum, 'hazir');
    assert.deepEqual(r.fisler(), a.fisler());

    // Görüntü yüklendikten sonraki eşitleme hatası kurtarmayı bozmaz: sonra tekrar denenir
    const r2 = new SqliteDepo(':memory:');
    o.bozulacak.push({ yontem: 'GET', yol: /^\/v1\/paket$/ });
    const { esitleyici: er2 } = await Esitleyici.kurtar(r2, o.istemci(), VKN, kod, 'Üçüncü');
    assert.deepEqual(r2.fisler(), a.fisler());
    assert.equal((await er2.esitle()).durum, 'hazir');
  } finally { await o.kapat(); }
});

test('bulut: cihaz kaldırılırken yeni anahtar dağıtılamazsa yeniden deneme anahtarı yeniler', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü');
    const { eb } = await katil(o, ea);
    o.bozulacak.push({ yontem: 'PUT', yol: /^\/v1\/anahtar$/ });
    await assert.rejects(ea.cihazKaldir(eb.cihazId), /Buluta ulaşılamadı/);
    assert.equal(ayarOku(a.db, 'anahtar_no'), '1');
    await ea.cihazKaldir(eb.cihazId);
    assert.equal(ayarOku(a.db, 'anahtar_no'), '2');
    assert.ok(a.denetimKayitlari().some(k => k.islem === 'bulut erişimi kaldırıldı'));
    // Hiç olmayan cihaz yine hata verir
    await assert.rejects(ea.cihazKaldir('00000000-0000-0000-0000-000000000000'), /bulunamadı/);
  } finally { await o.kapat(); }
});

async function kurtarmaAra(adres: string, xff?: string) {
  const r = await fetch(`${adres}/v1/kurtarma/ara`, { method: 'POST', headers: { 'content-type': 'application/json', ...(xff ? { 'x-forwarded-for': xff } : {}) }, body: '{}' });
  return r.status;
}

test('servis: güvenilir vekil açıkken sınır istemci adresine göre; kapalıyken (varsayılan) başlık yok sayılır', async () => {
  const acik = await ortam({ dakikadaSinir: 2, guvenilirVekil: true });
  const kapali = await ortam({ dakikadaSinir: 2 });
  try {
    for (let i = 1; i <= 5; i++) assert.equal(await kurtarmaAra(acik.adres, `10.0.0.${i}`), 400);
    assert.equal(await kurtarmaAra(acik.adres, '10.0.0.9'), 400);
    assert.equal(await kurtarmaAra(acik.adres, '10.0.0.9'), 400);
    assert.equal(await kurtarmaAra(acik.adres, '10.0.0.9'), 429);
    // İstemcinin uydurduğu önceki adresler sayılmaz: yük dengeleyicinin eklediği son adres esas
    assert.equal(await kurtarmaAra(acik.adres, '1.1.1.1, 10.0.0.9'), 429);
    const s = [];
    for (let i = 1; i <= 3; i++) s.push(await kurtarmaAra(kapali.adres, `10.0.0.${i}`));
    assert.deepEqual(s, [400, 400, 429]);
  } finally { await acik.kapat(); await kapali.kapat(); }
});

test('servis: anahtar numarası 1..2147483647 dışında 400', async () => {
  const o = await ortam();
  try {
    const i = o.istemci();
    const g = await i.firmaOlustur({ ad: 'X', acikAnahtar: anahtarCiftiUret().acik });
    const koy = (anahtarNo: number) => fetch(`${o.adres}/v1/anahtar`, { method: 'PUT', headers: { authorization: `Bearer ${g.jeton}`, 'content-type': 'application/json' }, body: JSON.stringify({ alici: 'kurtarma', anahtarNo, veri: 'AA==' }) }).then(r => r.status);
    assert.equal(await koy(0), 400);
    assert.equal(await koy(2 ** 31), 400);
    assert.equal(await koy(1), 200);
    assert.equal(await koy(2 ** 31 - 1), 200);
    const paket = (anahtarNo: number) => fetch(`${o.adres}/v1/paket`, { method: 'POST', headers: { authorization: `Bearer ${g.jeton}`, 'content-type': 'application/json' }, body: JSON.stringify({ sonGorulen: 0, ilkSira: 1, sonSira: 1, anahtarNo, veri: 'AA==' }) }).then(r => r.status);
    assert.equal(await paket(0), 400);
    assert.equal(await paket(2 ** 40), 400);
  } finally { await o.kapat(); }
});
