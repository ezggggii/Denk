import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { SqliteDepo, sifresizMi, veritabaniSifrele } from '../src/depo/sqlite.ts';
import { Defter } from '../src/cekirdek/defter.ts';
import { anahtarSar, anahtarCoz, kurtarmaAnahtariUret, kurtarmaNormalle, veriAnahtariUret, anahtarDosyasiYolu, anahtarDosyasiOku } from '../src/guvenlik/anahtar.ts';
import { GuvenliVeritabani, type AnahtarKasasi } from '../src/guvenlik/veritabani.ts';
import { yedekAl, yedekDogrula } from '../src/guvenlik/guvenlik.ts';
import { motorBaslat } from '../src/arayuz/motor.ts';
import { mert, hata } from './yardim/ortam.ts';

const klasor = () => mkdtempSync(join(tmpdir(), 'nizam-sifre-'));
const fisYaz = (d: SqliteDepo) => new Defter(d, () => new Date('2026-11-30T09:00:00Z')).kaydet({ tarih: '2026-11-30', aciklama: 'Kasa açılışı', satirlar: [{ hesap: '100', borc: 123_456n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 123_456n }] }, mert);
class Kasa implements AnahtarKasasi { a?: Buffer; calisir = true; async kaydet(x: Buffer) { if (!this.calisir) return false; this.a = x; return true; } }

test('şifreli veritabanı: diskte düz metin yok, yanlış ya da eksik anahtarla açılmaz', () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db'), a = veriAnahtariUret();
    const d = new SqliteDepo(yol, { anahtar: a });
    fisYaz(d); d.kartYaz('cari', 'C1', { unvan: 'Ayşe Yılmaz', tckn: '10000000146' }); d.kapat();
    const ham = readFileSync(yol);
    assert.ok(!ham.includes('SQLite format 3') && !ham.includes('Ayşe') && !ham.includes('10000000146') && !ham.includes('Kasa açılışı'));
    assert.equal(sifresizMi(yol), false);
    assert.throws(() => new SqliteDepo(yol), /şifreli; anahtar gerekli/);
    assert.throws(() => new SqliteDepo(yol, { anahtar: veriAnahtariUret() }), /anahtarı uymuyor/);
    const d2 = new SqliteDepo(yol, { anahtar: a });
    assert.equal(d2.fisler()[0]!.satirlar[0]!.borc, 123_456n);
    assert.equal(new Defter(d2).dogrula(), null, 'yevmiye zinciri sağlam');
    d2.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('kurtarma anahtarı: 24 karakter, elle yazım hataları tolere edilir, yanlış kod reddedilir', () => {
  const kod = kurtarmaAnahtariUret();
  assert.match(kod, /^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
  const a = veriAnahtariUret(), d = anahtarSar(a, kod);
  assert.ok(!JSON.stringify(d).includes(a.toString('hex')) && !JSON.stringify(d).includes(a.toString('base64')));
  assert.deepEqual(anahtarCoz(d, kod.toLowerCase().replace(/-/g, ' ')), a);
  assert.equal(kurtarmaNormalle('o1il-' + 'A'.repeat(20)), '0111' + 'A'.repeat(20));
  assert.throws(() => anahtarCoz(d, kurtarmaAnahtariUret()), hata('KURTARMA'));
  assert.throws(() => kurtarmaNormalle('kısa'), hata('KURTARMA'));
});

test('yeni kurulum: şifreli oluşur, anahtar kasaya gider, kod yalnız sahibe bir kez, sonraki açılış kasa anahtarıyla', async () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db'), kasa = new Kasa();
    const v = await GuvenliVeritabani.ac(yol, undefined, kasa);
    assert.ok(kasa.a && existsSync(anahtarDosyasiYolu(yol)));
    assert.deepEqual(v.durum(), { kilitli: false, sifreli: true, kurtarmaOnayBekliyor: true, sifrelemeBekliyor: false, kasaYok: false });
    assert.throws(() => v.kurtarmaKodu({ id: 'x', ad: 'Ali', rol: 'calisan' }), hata('YETKI'));
    const kod = v.kurtarmaKodu(mert)!;
    v.kurtarmaOnayla(mert);
    assert.equal(v.kurtarmaKodu(mert), undefined, 'kod bir kez gösterilir');
    fisYaz(v.depo!); v.kapat();
    const v2 = await GuvenliVeritabani.ac(yol, kasa.a, kasa);
    assert.equal(v2.durum().kurtarmaOnayBekliyor, false);
    assert.equal(v2.depo!.fisler().length, 1); v2.kapat();
    // Kasa silindi (yeni bilgisayar): kilitli açılır, kurtarma koduyla açılır, anahtar kasaya geri yazılır
    const kasa2 = new Kasa();
    const v3 = await GuvenliVeritabani.ac(yol, undefined, kasa2);
    assert.equal(v3.durum().kilitli, true);
    await assert.rejects(v3.kilitAc(kurtarmaAnahtariUret()), hata('KURTARMA'));
    await v3.kilitAc(kod);
    assert.deepEqual(kasa2.a, kasa.a);
    assert.equal(v3.depo!.fisler().length, 1);
    // Sahip kodu yeniler: eskisi geçersiz
    const yeni = v3.kurtarmaYenile(mert);
    assert.throws(() => anahtarCoz(anahtarDosyasiOku(anahtarDosyasiYolu(yol))!, kod), hata('KURTARMA'));
    assert.deepEqual(anahtarCoz(anahtarDosyasiOku(anahtarDosyasiYolu(yol))!, yeni), kasa.a);
    v3.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('eski şifresiz dosya: kasa varsa hemen, yoksa kurtarma kodu onaylanınca şifrelenir; veri ve zincir korunur', async () => {
  const k = klasor();
  try {
    for (const kasaCalisir of [true, false]) {
      const yol = join(k, `eski-${kasaCalisir}.db`);
      const eski = new SqliteDepo(yol); fisYaz(eski); eski.kapat();
      assert.equal(sifresizMi(yol), true);
      const kasa = new Kasa(); kasa.calisir = kasaCalisir;
      const v = await GuvenliVeritabani.ac(yol, undefined, kasa);
      assert.equal(v.durum().sifrelemeBekliyor, !kasaCalisir);
      assert.equal(sifresizMi(yol), !kasaCalisir);
      v.kurtarmaOnayla(mert);
      assert.equal(sifresizMi(yol), false);
      assert.equal(v.depo!.fisler()[0]!.satirlar[0]!.borc, 123_456n);
      assert.equal(new Defter(v.depo!).dogrula(), null);
      assert.ok(v.depo!.denetimKayitlari().some(d => d.islem === 'eski şifresiz veritabanı şifrelendi'));
      v.kapat();
    }
    assert.throws(() => veritabaniSifrele(join(k, 'eski-true.db'), veriAnahtariUret()), /şifresiz/);
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('yedek: şifreli veritabanının yedeği de şifreli, anahtar dosyasıyla birlikte; kurtarma koduyla başka yerde açılır', async () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db'), kasa = new Kasa();
    const v = await GuvenliVeritabani.ac(yol, undefined, kasa);
    const kod = v.kurtarmaKodu(mert)!; v.kurtarmaOnayla(mert); fisYaz(v.depo!);
    const y = yedekAl(v.depo!, join(k, 'yedek.db'));
    assert.equal(y.sifreli, true);
    assert.ok(!readFileSync(join(k, 'yedek.db')).includes('Kasa açılışı'));
    assert.ok(existsSync(anahtarDosyasiYolu(join(k, 'yedek.db'))), 'anahtar dosyası yedeğin yanında');
    assert.throws(() => yedekDogrula(join(k, 'yedek.db'), y.ozet), /anahtar gerekli/);
    const d = yedekDogrula(join(k, 'yedek.db'), y.ozet, undefined, kod);
    assert.equal(d.fisler().length, 1); d.kapat(); v.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('motor: kilitli veritabanında veri okunmaz, kurtarma koduyla açılır; kurtarma kodunu yalnız giriş yapmış sahip görür', async () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db');
    const ilk = await GuvenliVeritabani.ac(yol, undefined, new Kasa());
    const kod = ilk.kurtarmaKodu(mert)!; ilk.kapat();
    const vt = await GuvenliVeritabani.ac(yol, undefined, new Kasa());
    const m = await motorBaslat(vt, { belirtec: 'b', bugun: () => '2026-11-30' });
    const iste = (p: string, g?: object, oturum?: string): Promise<{ kod: number; v: any }> => new Promise((ok, red) => {
      const r = request({ host: '127.0.0.1', port: m.port, path: `/api${p}`, method: g ? 'POST' : 'GET', headers: { 'x-nizam-belirtec': 'b', ...(oturum ? { 'x-nizam-oturum': oturum } : {}) } }, res => { let s = ''; res.on('data', c => (s += c)); res.on('end', () => ok({ kod: res.statusCode!, v: JSON.parse(s) })); });
      r.on('error', red); if (g) r.write(JSON.stringify(g)); r.end();
    });
    try {
      assert.equal((await iste('/oturum')).v.kilitli, true);
      assert.equal((await iste('/ana-sayfa')).kod, 423);
      assert.equal((await iste('/kilit-ac', { kurtarma: kurtarmaAnahtariUret() })).kod, 401);
      assert.equal((await iste('/kilit-ac', { kurtarma: kod })).kod, 200);
      const o = await iste('/oturum');
      assert.equal(o.v.kilitli, undefined); assert.equal(o.v.guvenlik.kurtarmaOnayBekliyor, true);
      const s = (await iste('/kurulum', { ad: 'Mert', parola: 'Lezzet-Duragi-2026' })).v.oturum;
      assert.equal((await iste('/kurtarma-anahtari')).kod, 401);
      assert.equal((await iste('/kurtarma-anahtari', undefined, s)).v.kod, null, 'eski kod bellekte değil');
      const y = await iste('/kurtarma-anahtari/yenile', { parola: 'Lezzet-Duragi-2026' }, s);
      assert.match(y.v.kod, /^[0-9A-Z]{4}-/);
      assert.equal((await iste('/kurtarma-anahtari/yenile', { parola: 'yanlis-parola-1' }, s)).kod, 401);
    } finally { m.sunucu.close(); vt.kapat(); }
  } finally { rmSync(k, { recursive: true, force: true }); }
});
