import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { BellekBulut } from '../src/bulut/depo.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutYoneticisi, type SirKasasi } from '../src/bulut/yonetici.ts';
import { MukellefDosyalari } from '../src/musavir/ofis.ts';
import { vekaletVer } from '../src/ebelge/vekalet.ts';

// Gerçek ofis kipi: mükellef defteri müşavirin bilgisayarına bulut daveti ile gelir; müşavir tablodan deftere geçer,
// yazdığı kayıt mükellefe döner; dosya şifreli ve anahtarı kasada; e-Belge mükellef defterinde kapalıdır.
// Masaüstü kabuğunun kasa kuralıyla aynı: ad yalnız harf, rakam, tire ve en çok 64 karakter (masaustu/src-tauri/src/main.rs).
const KABUK_ADI = /^[A-Za-z0-9-]{1,64}$/;
const kasa = (): SirKasasi & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, async oku(ad) { return KABUK_ADI.test(ad) ? m.get(ad) : undefined; }, async yaz(ad, d) { if (!KABUK_ADI.test(ad)) return false; m.set(ad, d); return true; } };
};
const sahip = { id: 's', ad: 'Sahip', rol: 'sahip' as const };
const bekle = (ms: number) => new Promise(r => setTimeout(r, ms));

test('ofis + bulut: davetle bağlama, onay, deftere geçiş, müşavirin kaydı mükellefe döner, yeniden açılış', async () => {
  const s = bulutServisi(new BellekBulut()).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const bulutAdresi = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const klasor = mkdtempSync(join(tmpdir(), 'denk-ofis-'));

  // Mükellef: kendi programında bulutu açar ve müşavir daveti oluşturur.
  const mukellef = new SqliteDepo(':memory:'); denemeVerisiKur(mukellef);
  const ym = new BulutYoneticisi(() => mukellef, kasa(), { gecikmeMs: 10, aralikMs: 60_000 });
  await ym.ac(bulutAdresi, 'Dükkân', sahip);

  // Ofis: kendi veritabanı + mükellef klasörü. Girişli çalışır (ilk kurulumdaki sahip = ofisin mali müşaviri).
  const ofisDepo = new SqliteDepo(':memory:');
  const ko = kasa();
  const ofis = new MukellefDosyalari({ klasor, ofisDepo: () => ofisDepo, kasa: ko, bulut: { gecikmeMs: 10, aralikMs: 60_000 } });
  const gorulenAnahtarlar: (string | undefined)[] = [];
  const m = await motorBaslat(ofisDepo, { bugun: () => '2026-11-30', belirtec: 'ofis-belirtec', ofis, bulutAdresi, sirKasasi: ko,
    entegrator: async (_d, k) => { gorulenAnahtarlar.push(await (k ?? ko).oku('entegrator-nes-test')); return undefined; } });
  let oturum = '';
  const api = async (yol: string, govde?: unknown) => {
    const h: Record<string, string> = { 'x-denk-belirtec': 'ofis-belirtec', ...(oturum ? { 'x-denk-oturum': oturum } : {}) };
    const r = await fetch(`http://127.0.0.1:${m.port}/api${yol}`, govde === undefined ? { headers: h }
      : { method: 'POST', headers: { ...h, 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
    const v = await r.json() as any;
    if (!r.ok) throw Object.assign(new Error(v.hata), { kod: r.status });
    return v;
  };
  try {
    oturum = (await api('/kurulum', { ad: 'Müşavir', parola: 'çok-gizli-parola-1' })).oturum;
    assert.equal((await api('/kullanicilar')).length, 1, 'ofis kullanıcıları ofis sahibi olarak yönetilir');

    // Yanlış kod: yarım kayıt kalmaz (ne mükellef satırı ne dosya).
    await assert.rejects(api('/ofis/davet', { vkn: '1234567890', unvan: 'Lezzet Durağı', kod: 'YANLIS-KOD', cihazAdi: 'Ofis' }));
    assert.equal((await api('/ofis?yil=2026')).mukellefler.length, 0);
    assert.deepEqual(readdirSync(klasor), []);

    const davet = await ym.davetOlustur('musavir', sahip);
    const k = await api('/ofis/davet', { vkn: '1234567890', unvan: 'Lezzet Durağı', kod: davet.kod, cihazAdi: 'Ofis' });
    assert.equal(k.durum, 'anahtar-bekleniyor');
    let o = await api('/ofis?yil=2026');
    assert.equal(o.davet, true);
    assert.equal(o.defterler['1234567890'].durum, 'anahtar-bekleniyor');
    assert.ok(ko.m.has('mukellef-1234567890-dosya'), 'dosya anahtarı kasada');
    assert.ok(ko.m.has('mukellef-1234567890-bulut-cihaz'), 'cihaz sırları mükellefe özel adla kasada');
    // Defter henüz gelmedi: geçiş reddedilir.
    await assert.rejects(api('/ofis/gec', { vkn: '1234567890' }), /henüz gelmedi/);

    // Mükellef müşavirin bilgisayarını parmak iziyle onaylar.
    const c = (await ym.cihazlar()).find(x => x.rol === 'musavir')!;
    await ym.anahtarVer(c.id, k.parmakIzi, sahip);
    assert.equal((await api('/ofis/esitle', { vkn: '1234567890' })).durum, 'hazir');
    o = await api('/ofis?yil=2026');
    assert.ok(o.mukellefler[0].aylar.some((a: any) => a.fisSayisi > 0), 'dönem tablosu gelen defterden dolar');

    // Deftere geç: ana sayfa ve cariler mükellefin, ofis kullanıcıları yine ofisin.
    assert.equal((await api('/ofis/gec', { vkn: '1234567890' })).mukellef.vkn, '1234567890');
    const ana = await api('/ana-sayfa');
    assert.equal(ana.mukellef.vkn, '1234567890');
    assert.match(ana.firma.unvan, /Lezzet/);
    assert.equal((await api('/kullanicilar')).length, 1);
    assert.equal((await api('/ofis?yil=2026')).aktif, '1234567890');
    // e-Belge: mükellef izin vermeden müşavir bağlantı kuramaz; ofisin kendi anahtarı mükellef defterinde görünmez.
    ko.m.set('entegrator-nes-test', 'OFIS-ANAHTARI');
    let b = await api('/ebelge/baglanti');
    assert.equal(b.musavirAdina, true); assert.equal(b.vekalet, null);
    await assert.rejects(api('/ebelge/baglanti', { saglayici: 'nes', ortam: 'test', anahtar: 'MUKELLEF-ANAHTARI' }), (e: any) => e.kod === 403);
    await assert.rejects(api('/ebelge/vekalet', { acik: true }), (e: any) => e.kod === 403, 'izni müşavir kendine veremez');
    await assert.rejects(api('/ebelge/gece'), (e: any) => e.kod === 403, 'gece çekimi mükellefin bilgisayarında');
    await assert.rejects(api('/cari/posta-kutulari?kod=C00001'), /entegratör bağlantısı yok/);
    assert.deepEqual(gorulenAnahtarlar, [], 'izin yokken entegratör hiç kurulmaz');

    // Mükellef kendi programında izin verir; izin bulutla gelir.
    vekaletVer(mukellef, true, sahip);
    await ym.esitle(); await api('/ofis/esitle', { vkn: '1234567890' });
    b = await api('/ebelge/baglanti');
    assert.equal(b.vekalet.acik, true); assert.equal(b.baglanti, null);
    await api('/ebelge/baglanti', { saglayici: 'nes', ortam: 'test', anahtar: 'MUKELLEF-ANAHTARI' });
    assert.equal(ko.m.get('mukellef-1234567890-entegrator-nes-test'), 'MUKELLEF-ANAHTARI', 'mükellefin anahtarı mükellefe özel adla');
    assert.equal(ko.m.get('entegrator-nes-test'), 'OFIS-ANAHTARI', 'ofisin anahtarı değişmez');
    assert.equal((await api('/ebelge/baglanti')).baglanti.anahtarVar, true);
    await api('/cari/posta-kutulari?kod=C00001').catch(() => {});
    assert.deepEqual(gorulenAnahtarlar, ['MUKELLEF-ANAHTARI'], 'entegratör mükellefin anahtarıyla kurulur, ofisinkiyle değil');
    assert.equal(mukellef.kart('baglanti', 'entegrator'), undefined, 'müşavirin bağlantı ayarı mükellefe gitmez (cihaza özel)');

    // Mükellef izni geri alır: müşavir artık gönderemez.
    vekaletVer(mukellef, false, sahip);
    await ym.esitle(); await api('/ofis/esitle', { vkn: '1234567890' });
    await assert.rejects(api('/ebelge/baglanti', { saglayici: 'nes', ortam: 'test' }), (e: any) => e.kod === 403);
    await api('/cari/posta-kutulari?kod=C00001').catch(() => {});
    assert.equal(gorulenAnahtarlar.length, 1);

    // Müşavirin yazdığı kayıt mükellefe döner.
    await api('/cari', { unvan: 'Müşavirden Gelen Ltd.', tur: 'tedarikci' });
    await bekle(300);
    await ym.esitle();
    assert.ok(mukellef.kartlar<any>('cari').some(x => x.unvan === 'Müşavirden Gelen Ltd.'));
    // Mükellefin kaydı müşavire gelir.
    await ym.esitle();

    // Ofise dön.
    assert.equal((await api('/ofis/gec', { vkn: null })).mukellef, null);
    assert.equal((await api('/ana-sayfa')).mukellef, null);
    assert.equal((await api('/ana-sayfa')).firma, null, 'ofis veritabanında firma yok');

    // Dosya diskte şifreli: düz SQLite başlığı yok, cari adı okunmaz.
    const dosya = join(klasor, '1234567890.denk');
    ofis.kapat();
    const ham = readFileSync(dosya);
    assert.ok(!ham.subarray(0, 16).toString('latin1').startsWith('SQLite format 3'));
    assert.ok(!ham.includes(Buffer.from('Müşavirden Gelen')));

    // Program yeniden açılır: kasadaki anahtarla defter açılır.
    const ofis2 = new MukellefDosyalari({ klasor, ofisDepo: () => ofisDepo, kasa: ko, bulut: { gecikmeMs: 10, aralikMs: 60_000 } });
    await ofis2.baslat();
    assert.ok(ofis2.ac(ofisDepo.kartlar<any>('ofis-mukellef')[0]).kartlar<any>('cari').some(x => x.unvan === 'Müşavirden Gelen Ltd.'));
    assert.equal(ofis2.durumlar({ id: 's', ad: 'M', rol: 'mali-musavir' })['1234567890'].durum, 'hazir');
    ofis2.kapat();

    // Kasa kaybolursa: satırda anlaşılır hata, ofis çalışır.
    const ofis3 = new MukellefDosyalari({ klasor, ofisDepo: () => ofisDepo, kasa: kasa() });
    await ofis3.baslat();
    assert.match(ofis3.durumlar({ id: 's', ad: 'M', rol: 'mali-musavir' })['1234567890'].hata!, /yeni davet/);
    // Yeni davetle yeniden bağlanabilir: açılamayan eski dosya silinmez, kenara alınır. Aynı anda ikinci bağlama reddedilir.
    const mm = { id: 's', ad: 'M', rol: 'mali-musavir' as const };
    const d2 = await ym.davetOlustur('musavir', sahip);
    const g = { vkn: '1234567890', adres: bulutAdresi, kod: d2.kod, cihazAdi: 'Ofis 2' };
    const [b1, b2] = await Promise.allSettled([ofis3.davetleBagla(g, mm), ofis3.davetleBagla(g, mm)]);
    assert.equal(b1.status, 'fulfilled');
    assert.equal(b2.status, 'rejected'); assert.match((b2 as PromiseRejectedResult).reason.message, /zaten kuruluyor/);
    assert.ok(readdirSync(klasor).some(f => f.startsWith('1234567890.denk.eski-')), 'eski dosya saklandı');
    assert.ok(readdirSync(klasor).includes('1234567890.denk'));
    ofis3.kapat();
  } finally {
    m.sunucu.close(); ym.durdur(); ofis.kapat();
    await new Promise<void>(r => s.close(() => r())); s.closeAllConnections();
    rmSync(klasor, { recursive: true, force: true });
  }
});

test('ofis: çalışan yalnız atanan mükellefin defterine geçer; bırakılan mükellefte eşitleme durur, dosya kalır', async () => {
  const klasor = mkdtempSync(join(tmpdir(), 'denk-ofis-'));
  const ofisDepo = new SqliteDepo(':memory:');
  const ofis = new MukellefDosyalari({ klasor, ofisDepo: () => ofisDepo, kasa: kasa(), sifresiz: true });
  const mm = { id: 'mm', ad: 'MM', rol: 'mali-musavir' as const };
  // Bulutsuz deneme: dosya elle hazırlanır (dosyaya deneme defteri yazılır), sonra ofis açılır.
  const { mukellefEkle } = await import('../src/musavir/panel.ts');
  mukellefEkle(ofisDepo, { vkn: '1234567890', unvan: 'Lezzet', dosya: '1234567890.denk' }, mm);
  mukellefEkle(ofisDepo, { vkn: '4567890128', unvan: 'Anadolu', dosya: '../../disari.denk' }, mm);
  const d = new SqliteDepo(join(klasor, '1234567890.denk')); denemeVerisiKur(d); d.kapat();
  await ofis.baslat();
  const cal = await motorBaslat(ofisDepo, { kullanici: { id: 'stajyer', ad: 'Stajyer', rol: 'calisan' }, bugun: () => '2026-11-30', belirtec: 'cal-belirtec', ofis });
  const yon = await motorBaslat(ofisDepo, { kullanici: mm, bugun: () => '2026-11-30', belirtec: 'mm-belirtec', ofis });
  const iste = async (port: number, b: string, yol: string, govde?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${port}/api${yol}`, govde === undefined ? { headers: { 'x-denk-belirtec': b } }
      : { method: 'POST', headers: { 'x-denk-belirtec': b, 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
    return { kod: r.status, v: await r.json() as any };
  };
  try {
    assert.equal((await iste(cal.port, 'cal-belirtec', '/ofis/gec', { vkn: '1234567890' })).kod, 403);
    // Dosya adı klasör dışına çıkamaz: "../../disari.denk" klasör içinde "disari.denk" olarak aranır.
    const o = (await iste(yon.port, 'mm-belirtec', '/ofis?yil=2026')).v;
    assert.equal(o.defterler['4567890128'].dosya, false);
    assert.match(o.mukellefler.find((r: any) => r.vkn === '4567890128').hata, /Defter bu bilgisayarda yok/);
    assert.ok(!existsSync(join(klasor, '..', 'disari.denk')));
    assert.equal((await iste(yon.port, 'mm-belirtec', '/ofis/gec', { vkn: '1234567890' })).kod, 200);
    assert.match((await iste(yon.port, 'mm-belirtec', '/ana-sayfa')).v.firma.unvan, /Lezzet/);
    // Bırakınca: oturum ofise döner, defter kapanır, dosya silinmez.
    assert.equal((await iste(yon.port, 'mm-belirtec', '/ofis/pasifle', { vkn: '1234567890', not: 'Sözleşme bitti' })).kod, 200);
    assert.equal((await iste(yon.port, 'mm-belirtec', '/ana-sayfa')).v.mukellef, null);
    assert.ok(existsSync(join(klasor, '1234567890.denk')));
    assert.equal((await iste(yon.port, 'mm-belirtec', '/ofis/gec', { vkn: '1234567890' })).kod, 403);
  } finally {
    cal.sunucu.close(); yon.sunucu.close(); ofis.kapat();
    rmSync(klasor, { recursive: true, force: true });
  }
});

test('masaüstü: ofis kipi ilk kurulumda seçilir; işletme kurulumunda ofis ekranı kapalı kalır', async () => {
  const klasor = mkdtempSync(join(tmpdir(), 'denk-ofis-'));
  const kur = async (kip?: string) => {
    const d = new SqliteDepo(':memory:');
    const ofis = new MukellefDosyalari({ klasor, ofisDepo: () => d, kasa: kasa() });
    const m = await motorBaslat(d, { bugun: () => '2026-11-30', belirtec: 'kip-b', ofis, ofisKipineBagli: true });
    let oturum = '';
    const api = async (yol: string, govde?: unknown) => {
      const h: Record<string, string> = { 'x-denk-belirtec': 'kip-b', ...(oturum ? { 'x-denk-oturum': oturum } : {}) };
      const r = await fetch(`http://127.0.0.1:${m.port}/api${yol}`, govde === undefined ? { headers: h } : { method: 'POST', headers: { ...h, 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
      return r.json() as Promise<any>;
    };
    assert.equal((await api('/oturum')).ofisSecilebilir, true);
    oturum = (await api('/kurulum', { ad: 'Kurucu', parola: 'çok-gizli-parola-1', ...(kip ? { kip } : {}) })).oturum;
    return { d, m, api };
  };
  const o = await kur('ofis'), i = await kur();
  try {
    assert.equal((await o.api('/ofis?yil=2026')).kullanilabilir, true);
    assert.equal((await o.api('/ana-sayfa')).ofis, true);
    assert.equal((await i.api('/ofis?yil=2026')).kullanilabilir, false);
    assert.equal((await i.api('/ana-sayfa')).ofis, false);
    const { isletmeKipiYaz } = await import('../src/musavir/panel.ts');
    assert.throws(() => isletmeKipiYaz(i.d, 'ofis', { id: 'x', ad: 'X', rol: 'sahip' }), /sonradan değişmez/);
    assert.deepEqual(readdirSync(klasor), [], 'mükellef bağlanmadan klasörde dosya oluşmaz');
  } finally { o.m.sunucu.close(); i.m.sunucu.close(); rmSync(klasor, { recursive: true, force: true }); }
});
