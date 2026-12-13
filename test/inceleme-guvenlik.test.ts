import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteDepo, sifresizMi } from '../src/depo/sqlite.ts';
import { Defter } from '../src/cekirdek/defter.ts';
import { anahtarCoz, anahtarDosyasiOku, anahtarDosyasiYolu } from '../src/guvenlik/anahtar.ts';
import { GuvenliVeritabani, type AnahtarKasasi } from '../src/guvenlik/veritabani.ts';
import { yedekAl, yedekDogrula, maskele, maskeyiAc } from '../src/guvenlik/guvenlik.ts';
import { girisYap, kullaniciEkle, ikiAdimliBaslat, ikiAdimliAc, totpKodu } from '../src/guvenlik/kullanicilar.ts';
import { mert, hata } from './yardim/ortam.ts';

const klasor = () => mkdtempSync(join(tmpdir(), 'denk-inceleme-'));
const fisYaz = (d: SqliteDepo) => new Defter(d, () => new Date('2026-11-30T09:00:00Z')).kaydet({ tarih: '2026-11-30', aciklama: 'Kasa açılışı', satirlar: [{ hesap: '100', borc: 100n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 100n }] }, mert);
class Kasa implements AnahtarKasasi { a?: Buffer; calisir = true; async kaydet(x: Buffer) { if (!this.calisir) return false; this.a = x; return true; } }
const kasasiz = () => { const k = new Kasa(); k.calisir = false; return k; };

test('kasa yok: yenilenen kod onaylanmadan kapanırsa onaylı eski kod geçerli kalır', async () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db');
    const v = await GuvenliVeritabani.ac(yol, undefined, kasasiz());
    const kod = v.kurtarmaKodu(mert)!; v.kurtarmaOnayla(mert); fisYaz(v.depo!);
    assert.equal(sifresizMi(yol), false);
    const yeni = v.kurtarmaYenile(mert);
    assert.ok(yeni !== kod);
    v.kapat(); // yeni kod görülmeden kapandı
    const v2 = await GuvenliVeritabani.ac(yol, undefined, kasasiz());
    assert.equal(v2.durum().kilitli, true);
    assert.ok(!existsSync(`${anahtarDosyasiYolu(yol)}.bekleyen`), 'onaylanmamış artık silinir');
    await assert.rejects(v2.kilitAc(yeni), hata('KURTARMA'));
    await v2.kilitAc(kod);
    assert.equal(v2.depo!.fisler().length, 1);
    // Yeniden yenileyip onaylayınca yeni kod geçerli, eski geçersiz
    const yeni2 = v2.kurtarmaYenile(mert);
    v2.kurtarmaOnayla(mert);
    const d = anahtarDosyasiOku(anahtarDosyasiYolu(yol))!;
    assert.throws(() => anahtarCoz(d, kod), hata('KURTARMA'));
    anahtarCoz(d, yeni2);
    v2.kapat();
    const v3 = await GuvenliVeritabani.ac(yol, undefined, kasasiz());
    await v3.kilitAc(yeni2);
    assert.equal(v3.depo!.fisler().length, 1); v3.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('kasa var: kod yenileme hemen geçerli (eski davranış korunur)', async () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db'), kasa = new Kasa();
    const v = await GuvenliVeritabani.ac(yol, undefined, kasa);
    const kod = v.kurtarmaKodu(mert)!; v.kurtarmaOnayla(mert);
    const yeni = v.kurtarmaYenile(mert);
    const d = anahtarDosyasiOku(anahtarDosyasiYolu(yol))!;
    assert.throws(() => anahtarCoz(d, kod), hata('KURTARMA'));
    assert.deepEqual(anahtarCoz(d, yeni), kasa.a);
    v.kurtarmaOnayla(mert); v.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('kasa yok, yeni kurulum: kod onaylanana kadar şifresiz; onaylanmadan kapanırsa kilitlenmez', async () => {
  const k = klasor();
  try {
    const yol = join(k, 'n.db');
    const v = await GuvenliVeritabani.ac(yol, undefined, kasasiz());
    assert.deepEqual(v.durum(), { kilitli: false, sifreli: false, kurtarmaOnayBekliyor: true, sifrelemeBekliyor: true, kasaYok: true });
    fisYaz(v.depo!); v.kapat(); // kod görülmeden kapandı
    const v2 = await GuvenliVeritabani.ac(yol, undefined, kasasiz());
    assert.equal(v2.durum().kilitli, false);
    assert.equal(v2.depo!.fisler().length, 1);
    const kod = v2.kurtarmaKodu(mert)!;
    v2.kurtarmaOnayla(mert);
    assert.equal(sifresizMi(yol), false);
    v2.kapat();
    const v3 = await GuvenliVeritabani.ac(yol, undefined, kasasiz());
    await v3.kilitAc(kod);
    assert.equal(new Defter(v3.depo!).dogrula(), null);
    assert.equal(v3.depo!.fisler().length, 1); v3.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('yedek: kısa parola kopya almadan reddedilir; geçici açık dosyalar kalmaz', () => {
  const k = klasor();
  try {
    const depo = new SqliteDepo(join(k, 'ana.db')); fisYaz(depo);
    const yol = join(k, 'y.nzm');
    assert.throws(() => yedekAl(depo, yol, 'kisa'), hata('PAROLA'));
    assert.deepEqual(readdirSync(k).filter(f => f.startsWith('y.nzm')), [], 'açık kopya kalmaz');
    assert.doesNotThrow(() => { yedekAl(depo, join(k, 'y2.nzm'), 'yeterince-uzun-parola'); }, 'yeniden denenebilir');
    const y = yedekAl(depo, yol, 'yeterince-uzun-parola');
    assert.ok(!existsSync(`${yol}.acik`));
    assert.throws(() => yedekDogrula(yol, y.ozet, 'yanlis-parola-123'), hata('PAROLA'));
    const d = yedekDogrula(yol, y.ozet, 'yeterince-uzun-parola');
    assert.equal(d.fisler().length, 1);
    d.kapat();
    assert.ok(!existsSync(`${yol}.dogrulama`), 'çözülmüş kopya kapanınca silinir');
    depo.kapat();
  } finally { rmSync(k, { recursive: true, force: true }); }
});

test('TOTP: aynı kod aynı zaman adımında ikinci kez kabul edilmez', () => {
  const depo = new SqliteDepo(':memory:');
  const z = new Date('2026-12-06T10:00:00Z');
  const s = kullaniciEkle(depo, { ad: 'Mert', rol: 'sahip', parola: 'Lezzet-Duragi-2026' }, null, z);
  const { gizli } = ikiAdimliBaslat('Denk', 'Mert');
  ikiAdimliAc(depo, s.id, gizli, totpKodu(gizli, z), z);
  const kod = totpKodu(gizli, z);
  assert.equal(girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', z, kod).id, s.id);
  assert.throws(() => girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', new Date(z.getTime() + 5_000), kod), hata('GIRIS'));
  // Daha eski adımın kodu da reddedilir
  const sonra = new Date(z.getTime() + 30_000);
  assert.equal(girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', sonra, totpKodu(gizli, sonra)).id, s.id);
  assert.throws(() => girisYap(depo, 'Mert', 'Lezzet-Duragi-2026', sonra, kod), hata('GIRIS'));
});

test('maskeleme: tireli ve parantezli telefon; tutar, tarih ve IBAN bozulmaz', () => {
  const metin = 'tel 0532-123-45-67 ve (532) 123 45 67, +90 532 123 45 67, 0(532)1234567; tutar 1.532.123,45 TL tarih 2026-05-12 IBAN TR33 0006 1005 1978 6457 8413 26 no 12345678901';
  const m = maskele(metin);
  assert.ok(!/532.?123/.test(m.metin.replace(/1\.532\.123,45/, '')), m.metin);
  assert.equal([...m.harita.keys()].filter(x => x.startsWith('[TELEFON')).length, 4);
  assert.ok(m.metin.includes('1.532.123,45') && m.metin.includes('2026-05-12') && m.metin.includes('12345678901'));
  assert.ok(m.metin.includes('[IBAN-1]'));
  assert.equal(maskeyiAc(m.metin, m.harita), metin);
});
