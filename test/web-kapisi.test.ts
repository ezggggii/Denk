import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ornek } from './yardim/ornek.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { denemeVerisiKur } from '../src/genel/deneme.ts';
import { BellekBulut } from '../src/bulut/depo.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutYoneticisi, type SirKasasi } from '../src/bulut/yonetici.ts';
import { BulutCalisani, DosyaKasasi, calisanServisi, kodDuzelt } from '../src/bulut/calisan.ts';
import { BulutCalisaniBaglantisi } from '../src/bulut/calisanBaglanti.ts';
import { BULUT_BOLGESI } from '../src/cekirdek/defter.ts';
import { hesaplar } from '../src/guvenlik/kullanicilar.ts';
import { firmaOku } from '../src/kartlar/firma.ts';
import { webKapisi, webdeKapali, WEBDE_KAPALI } from '../src/web/kapi.ts';
import { WEB_YURURLUK } from '../src/web/yururluk.ts';
import { hizmet } from '../src/bilgi/index.ts';

// Kullanıcı kararı (2026-12-11, R3): mobil ve web uygulamanın altyapısı şimdi; motor masaüstüyle ortak, arayüz ayrıca
// konuşulacak; kullanıcı "yürürlüğe geçir" diyene kadar hiçbir gerçek firmaya açılmaz.

const kok = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const KLASORLER = { arayuzKlasoru: join(kok, 'masaustu', 'arayuz'), webKlasoru: join(kok, 'web') };
const kasa = (): SirKasasi => { const m = new Map<string, string>(); return { async oku(ad) { return m.get(ad) || undefined; }, async yaz(ad, d) { m.set(ad, d); return true; } }; };
const sahip = { id: 's', ad: 'Sahip', rol: 'sahip' as const };
const dinle = async (s: Server) => { await new Promise<void>(r => s.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };

/** Çerezi tutan basit tarayıcı */
function tarayici(adres: string) {
  let cerez = '';
  return async (yol: string, govde?: unknown, ek: Record<string, string> = { 'x-denk-web': '1' }) => {
    const r = await fetch(`${adres}${yol}`, {
      method: govde === undefined ? 'GET' : 'POST',
      headers: { ...ek, ...(cerez ? { cookie: cerez } : {}), ...(govde === undefined ? {} : { 'content-type': 'application/json', 'x-denk-istek': randomBytes(8).toString('hex') }) },
      ...(govde === undefined ? {} : { body: JSON.stringify(govde) }),
    });
    const c = r.headers.get('set-cookie');
    if (c) cerez = c.split(';')[0]!.endsWith('=') ? '' : c.split(';')[0]!;
    const metin = await r.text();
    let v: any; try { v = JSON.parse(metin); } catch { v = metin; }
    return { durum: r.status, v, basliklar: r.headers };
  };
}

test('yürürlük anahtarı: kullanıcı "yürürlüğe geçir" demeden kapalı; katalogda hizmet var', () => {
  assert.equal(WEB_YURURLUK.yururlukte, false, 'Kullanıcı "yürürlüğe geçir" demeden açılmaz (karar 2026-12-11)');
  assert.ok(hizmet('ayar.web-mobil'));
  // Masaüstünde kalan işler gerçekten reddediliyor; olağan işler geçiyor.
  for (const y of ['/kurulum', '/kurtarma-anahtari/yenile', '/bulut/calisan/web/ac', '/kullanici', '/mcp/ac', '/ofis/gec', '/muhur/kartlar', '/ebelge/gece/calistir']) assert.ok(webdeKapali('POST', y), y);
  assert.ok(webdeKapali('POST', '/ebelge/baglanti'));
  assert.equal(webdeKapali('GET', '/ebelge/baglanti'), undefined, 'bağlantı durumu okunabilir');
  for (const y of ['/fatura/satis', '/belge/yukle', '/kasa-banka/virman', '/cari', '/giris', '/cikis']) assert.equal(webdeKapali('POST', y), undefined, y);
  for (const k of WEBDE_KAPALI) assert.ok(k.neden.length > 15);
});

test('kapı yürürlükte değilken: gerçek firmaya istek geçmez, önizleme yalnız deneme verisiyle', async () => {
  const kapali = webKapisi({ firma: async () => { throw new Error('çağrılmamalı'); }, ...KLASORLER, guvenliCerez: false });
  const s1 = kapali.sunucu(); const a1 = await dinle(s1);
  const depo = new SqliteDepo(':memory:'); denemeVerisiKur(depo);
  const onizleme = webKapisi({ firma: async () => { throw new Error('çağrılmamalı'); }, ...KLASORLER, guvenliCerez: false, onizleme: { depo, kullanici: sahip }, bugun: () => '2026-11-30' });
  const s2 = onizleme.sunucu(); const a2 = await dinle(s2);
  try {
    const t = tarayici(a1);
    assert.equal((await t('/saglik')).v.yururlukte, false);
    const sayfa = await t('/');
    assert.equal(sayfa.durum, 200);
    assert.match(sayfa.v, /<meta name="denk-kip" content="web">/, 'ortak arayüz web kipinde');
    assert.match(sayfa.v, /manifest\.webmanifest/, 'telefona kurulabilir');
    assert.match(sayfa.basliklar.get('content-security-policy')!, /script-src 'self';/);
    assert.equal(sayfa.basliklar.get('x-frame-options'), 'DENY');
    assert.equal((await t('/sw.js')).durum, 200);
    assert.equal((await t('/uygulama.js')).durum, 200, 'masaüstüyle aynı arayüz dosyası');
    assert.equal((await t('/../package.json')).durum, 404);
    const r = await t('/api/ana-sayfa');
    assert.equal(r.durum, 503); assert.equal(r.v.kod, 'YURURLUK');
    assert.equal((await t('/web/firma', { kod: 'ABCDE-12345' })).durum, 503);

    const o = tarayici(a2);
    const ana = await o('/api/ana-sayfa');
    assert.equal(ana.durum, 200);
    assert.match(ana.v.firma.unvan, /DENEME/);
    assert.equal((await o('/web/durum')).v.onizleme, true);
    assert.equal((await o('/api/bulut/ac', {})).v.kod, 'MASAUSTU');
    assert.equal((await o('/web/firma', { kod: 'ABCDE-12345' })).durum, 503, 'önizlemede gerçek firma açılmaz');
  } finally {
    kapali.kapat(); onizleme.kapat();
    await new Promise(r => s1.close(r)); await new Promise(r => s2.close(r));
  }
});

ornek(['ayar.web-mobil'], 'web ve mobil: sahip açar, hesap mühürlü gider, firma kodu + parola ile girilir, webde yazılan fiş bulut bölgesinde ve masaüstüne gelir, kapatınca oturum düşer', async () => {
  const servis = bulutServisi(new BellekBulut()).sunucu();
  const bulutAdresi = await dinle(servis);
  const depo = new SqliteDepo(':memory:'); denemeVerisiKur(depo);
  const ks = kasa();
  const yonetici = new BulutYoneticisi(() => depo, ks, { gecikmeMs: 10, aralikMs: 60_000 });
  await yonetici.ac(bulutAdresi, 'Dükkân', sahip);

  const an = new Date('2026-11-30T13:00:00Z');
  const klasor = mkdtempSync(join(tmpdir(), 'denk-web-'));
  const calisan = new BulutCalisani({
    klasor, kasa: new DosyaKasasi(join(klasor, 'kasa.bin'), randomBytes(32)), bulutAdresleri: [bulutAdresi], saat: () => an,
    getir: async () => ({ durum: 404, metin: '' }), gorevAraligiMs: 3_600_000, esitlemeAraligiMs: 3_600_000, webYururlukte: true,
  });
  const calisanSunucu = calisanServisi(calisan).sunucu();
  const calisanAdresi = await dinle(calisanSunucu);
  const kapaliBaglanti = new BulutCalisaniBaglantisi({ depo: () => depo, bulut: yonetici, kasa: ks, adres: calisanAdresi });
  const baglanti = new BulutCalisaniBaglantisi({ depo: () => depo, bulut: yonetici, kasa: ks, adres: calisanAdresi, webYururlukte: true });
  const kapi = webKapisi({ firma: k => calisan.webFirmasi(k), ...KLASORLER, yururlukte: true, guvenliCerez: false, saat: () => an, bugun: () => '2026-11-30', dakikadaSinir: 6 });
  const kapiSunucu = kapi.sunucu();
  const kapiAdresi = await dinle(kapiSunucu);
  try {
    // Web, bulut çalışanının kopyasıyla çalışır: önce o açık olmalı.
    await assert.rejects(baglanti.webAc(sahip), /kapalıyken de çalışsın/);
    await baglanti.ac(sahip);
    await yonetici.esitle();
    const [yer] = JSON.parse((await (calisan as any).s.kasa.oku('firmalar'))).map((k: { yer: string }) => k.yer);
    await calisan.esitle(yer);

    // Yürürlükte değilken masaüstü açtırmaz; yalnız sahip açar.
    await assert.rejects(kapaliBaglanti.webAc(sahip), /henüz kullanıma açılmadı/);
    await assert.rejects(baglanti.webAc({ ...sahip, rol: 'mali-musavir' }), /işletme sahibi/);
    const acik = await baglanti.webAc(sahip);
    assert.match(acik.kod!, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    assert.ok(depo.denetimKayitlari().some((d: { islem: string }) => d.islem === 'web ve mobil erişim açıldı'));
    assert.equal((await baglanti.webAc(sahip)).kod, acik.kod, 'yeniden açınca aynı kod');

    // Hesaplar: ilk hesap işletme sahibi; parola mühürlü gider.
    await assert.rejects(baglanti.webHesap({ islem: 'ekle', ad: 'Kasiyer', rol: 'calisan', parola: 'sayim-parolasi-26' }, sahip), /İlk kullanıcı işletme sahibi/);
    await baglanti.webHesap({ islem: 'ekle', ad: 'Ayşe', rol: 'sahip', parola: 'guclu-parola-2026' }, sahip);
    const kasiyer = await baglanti.webHesap({ islem: 'ekle', ad: 'Kasiyer', rol: 'salt-okunur', parola: 'sayim-parolasi-26' }, sahip);
    await assert.rejects(baglanti.webHesap({ islem: 'ekle', ad: 'Kısa', rol: 'calisan', parola: 'kisa' }, sahip), /en az 10/);
    const durum = await baglanti.webDurum(sahip);
    assert.deepEqual(durum.hesaplar.map(h => h.ad), ['Ayşe', 'Kasiyer']);
    assert.equal(durum.yururlukte, true);
    assert.ok(!JSON.stringify(durum).includes('guclu-parola'), 'parola ve özeti dönmez');
    await assert.rejects(calisan.webHesap(yer, Buffer.from('{"islem":"ekle"}').toString('base64')), /mühürlenmemiş/);

    // Tarayıcı / telefon
    const t = tarayici(kapiAdresi);
    assert.equal((await t('/api/ana-sayfa', undefined, {})).durum, 403, 'x-denk-web başlığı olmadan (başka site) reddedilir');
    assert.equal((await t('/api/ana-sayfa')).v.kod, 'FIRMA');
    assert.equal((await t('/web/firma', { kod: 'ZZZZZ-ZZZZZ' })).durum, 404);
    const f = await t('/web/firma', { kod: acik.kod!.toLowerCase().replace('-', ' ') });
    assert.equal(f.durum, 200, 'küçük harf ve boşlukla da girilir');
    assert.equal(f.v.firma.unvan, firmaOku(depo)!.unvan);
    assert.match(f.basliklar.get('set-cookie')!, /HttpOnly; SameSite=Strict/);
    assert.equal((await t('/api/ana-sayfa')).v.kod, 'GIRIS', 'firma kodu yetmez; parola gerekir');
    assert.notEqual((await t('/api/giris', { ad: 'Ayşe', parola: 'yanlis-parola-00' })).durum, 200);
    const g = await t('/api/giris', { ad: 'Ayşe', parola: 'guclu-parola-2026' });
    assert.equal(g.durum, 200);
    assert.equal(g.v.oturum, 'web', 'motorun oturum anahtarı tarayıcıya verilmez');
    const ana = await t('/api/ana-sayfa');
    assert.equal(ana.durum, 200);
    assert.equal(ana.v.firma.unvan, firmaOku(depo)!.unvan, 'masaüstüyle aynı defter, aynı motor');
    assert.equal((await t('/api/bulut/cihazlar')).v.kod, 'MASAUSTU');
    assert.equal((await t('/api/kullanici', { ad: 'x', rol: 'sahip', parola: 'xxxxxxxxxxxxx' })).v.kod, 'MASAUSTU');

    // Webde yazılan fiş: bulut bölgesinde numaralanır, masaüstüne eşitlemeyle gelir.
    const v = await t('/api/kasa-banka/virman', { cikisHesabi: 'B01', girisHesabi: 'K01', tarih: '2026-11-30', tutar: '150000', aciklama: 'Webden virman' });
    assert.equal(v.durum, 200, JSON.stringify(v.v));
    assert.ok(v.v.yevmiyeNo > BULUT_BOLGESI);
    await calisan.esitle(yer);
    await yonetici.esitle();
    assert.ok(depo.fisler().some(x => x.aciklama === 'Webden virman' && x.yevmiyeNo === v.v.yevmiyeNo), 'masaüstünde');
    assert.equal(hesaplar(depo).some(h => h.ad === 'Ayşe'), false, 'web hesapları masaüstüne eşitlenmez');

    // Rol: salt okunur hesap okur ama yazamaz (kural motorda; web ayrı kural yazmaz).
    const k2 = tarayici(kapiAdresi);
    await k2('/web/firma', { kod: acik.kod });
    assert.equal((await k2('/api/giris', { ad: 'Kasiyer', parola: 'sayim-parolasi-26' })).durum, 200);
    assert.equal((await k2('/api/cariler')).durum, 200);
    const yaz = await k2('/api/kasa-banka/virman', { cikisHesabi: 'B01', girisHesabi: 'K01', tarih: '2026-11-30', tutar: '100', aciklama: 'x' });
    assert.notEqual(yaz.durum, 200);
    await baglanti.webHesap({ islem: 'guncelle', id: kasiyer.id, aktif: false }, sahip);

    // Kapatınca firma kodu geçersiz, açık oturum düşer.
    await baglanti.webKapat(sahip);
    assert.equal((await t('/api/ana-sayfa')).v.kod, 'FIRMA');
    assert.equal((await t('/web/firma', { kod: acik.kod })).durum, 404);
    // Hız sınırı: firma kodu denemeleri dakikada sınırlı.
    let son = 0;
    for (let i = 0; i < 6; i++) son = (await t('/web/firma', { kod: 'AAAAA-BBBBB' })).durum;
    assert.equal(son, 429);
    assert.equal(kodDuzelt('abcde 12345'), 'ABCDE-12345');
  } finally {
    kapi.kapat(); calisan.kapat(); yonetici.durdur();
    await new Promise(r => kapiSunucu.close(r)); await new Promise(r => calisanSunucu.close(r)); await new Promise(r => servis.close(r));
  }
});
