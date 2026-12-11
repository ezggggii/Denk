import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Defter, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { anahtarSar, kurtarmaAnahtariUret, veriAnahtariUret } from '../src/guvenlik/anahtar.ts';
import { BellekBulut } from '../src/bulut/depo.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutIstemci } from '../src/bulut/istemci.ts';
import { davetKoduAyir, Esitleyici, ONAY_KARTI } from '../src/bulut/esitleme.ts';
import { ayarOku } from '../src/bulut/gunluk.ts';
import { anahtarSarAcik, davetEtiketi, zarfla, zincirEtiketi, zinciriDogrula } from '../src/bulut/sifre.ts';

/**
 * Sunucu kötü niyetli olsa bile (ya da ele geçirilse bile) firma anahtarını değiştiremez: kendi bildiği bir anahtarı
 * cihazlara bırakırsa cihazlar onu kullanmaz, veriyi o anahtarla şifrelemez.
 */
const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const saat = () => new Date('2026-12-07T09:00:00Z');
const VKN = '1234567890';

async function ortam() {
  const depo = new BellekBulut();
  const s = bulutServisi(depo, { saat }).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  return { depo, istemci: () => new BulutIstemci({ adres }), kapat: () => new Promise<void>(r => s.close(() => r())) };
}
const fis = (d: SqliteDepo, tutar: bigint) =>
  new Defter(d, saat).kaydet({ tarih: '2026-11-03', aciklama: 'Satış', satirlar: [{ hesap: '100.01', borc: tutar, alacak: 0n }, { hesap: '600', borc: 0n, alacak: tutar }] }, mert);

test('anahtar zinciri: ileri ve geri doğrulanır; çapasız ya da etiketi tutmayan anahtar kabul edilmez', () => {
  const f = 'firma-1', k1 = randomBytes(32), k2 = randomBytes(32), k3 = randomBytes(32), sahte = randomBytes(32);
  const ad = new Map([
    [1, { anahtar: k1 }],
    [2, { anahtar: k2, zincir: zincirEtiketi(k1, f, 2, k2) }],
    [3, { anahtar: k3, zincir: zincirEtiketi(k2, f, 3, k3) }],
  ]);
  assert.deepEqual([...zinciriDogrula(f, ad, no => no === 1).keys()].sort(), [1, 2, 3]);
  assert.deepEqual([...zinciriDogrula(f, ad, no => no === 3).keys()].sort(), [1, 2, 3], 'geriye doğru');
  assert.equal(zinciriDogrula(f, ad, () => false).size, 0);
  // Sunucu 4. anahtarı uydurur: 3'ü bilmediği için etiket tutmaz
  ad.set(4, { anahtar: sahte, zincir: zincirEtiketi(randomBytes(32), f, 4, sahte) });
  assert.equal(zinciriDogrula(f, ad, no => no === 1).has(4), false);
  // Başka firmanın etiketi bu firmada geçmez
  assert.equal(zinciriDogrula('firma-2', ad, no => no === 1).size, 1);
});

test('davet kodu: 16 karakter + 12 karakterlik etiket; eksik kod reddedilir, elle yazım düzeltilir', () => {
  const e = davetEtiketi(randomBytes(32), 'f', 'abcDEF-_12345678');
  assert.match(e, /^[0-9A-HJKMNP-TV-Z]{12}$/);
  assert.deepEqual(davetKoduAyir(`abcDEF-_12345678 ${e}`), { sunucuKodu: 'abcDEF-_12345678', etiket: e });
  assert.deepEqual(davetKoduAyir(`abcDEF-_12345678${e.toLowerCase()}`).etiket, e);
  assert.throws(() => davetKoduAyir('abcDEF-_12345678'), /Davet kodu eksik/);
});

test('bulut: sunucu müşavire kendi anahtarını bırakırsa kullanılmaz; eşitleme gerçek anahtarla sürer', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: VKN, unvan: 'Lezzet' });
    fis(a, 500n);
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü');
    const b = new SqliteDepo(':memory:');
    const { esitleyici: eb } = await Esitleyici.davetleKatil(b, o.istemci(), (await ea.davetOlustur('musavir')).kod, 'Selin ofis');
    await ea.anahtarVer(eb.cihazId, eb.parmakIzi);
    assert.equal((await eb.esitle()).durum, 'hazir');

    // Saldırı: sunucu müşavirin açık anahtarıyla 2. anahtarı (kendi bildiği) bırakır — zincirsiz ve uydurma zincirle
    const sahte = randomBytes(32), musavirAcik = (await o.depo.cihazlar(ea.firmaId)).find(c => c.id === eb.cihazId)!.acikAnahtar;
    await o.depo.anahtarBirak(ea.firmaId, eb.cihazId, { anahtarNo: 2, veri: zarfla({ sarili: anahtarSarAcik(sahte, musavirAcik) }) });
    await o.depo.anahtarBirak(ea.firmaId, eb.cihazId, { anahtarNo: 3, veri: zarfla({ sarili: anahtarSarAcik(sahte, musavirAcik), zincir: zincirEtiketi(sahte, ea.firmaId, 3, sahte) }) });
    fis(b, 70n);
    await eb.esitle();
    assert.equal(ayarOku(b.db, 'anahtar_no'), '1', 'müşavir gerçek anahtarda kalır');
    assert.equal(b.denetimKayitlari().filter(k => k.islem === 'bulut anahtarı reddedildi').length, 2);
    await eb.esitle();
    assert.equal(b.denetimKayitlari().filter(k => k.islem === 'bulut anahtarı reddedildi').length, 2, 'aynı ret bir kez yazılır');
    // Sahip müşavirin paketini açabiliyor: paket sahte anahtarla şifrelenmedi
    await ea.esitle();
    assert.deepEqual(a.fisler(), b.fisler());

    // Gerçek anahtar yenilemesi (bir cihaz kaldırılınca) zincirle doğrulanır ve kabul edilir
    const c = new SqliteDepo(':memory:');
    const { esitleyici: ec } = await Esitleyici.davetleKatil(c, o.istemci(), (await ea.davetOlustur('cihaz')).kod, 'İkinci');
    await ea.anahtarVer(ec.cihazId, ec.parmakIzi);
    await ea.cihazKaldir(ec.cihazId);
    await eb.esitle();
    assert.equal(ayarOku(b.db, 'anahtar_no'), '2');
    fis(b, 30n);
    await eb.esitle(); await ea.esitle();
    assert.deepEqual(a.fisler(), b.fisler());
  } finally { await o.kapat(); }
});

test('bulut: yeni katılan cihaza sunucu uydurma anahtar verirse davet etiketi tutmaz; sahip onaylayınca gerçek anahtar gelir', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    fis(a, 500n);
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü');
    const b = new SqliteDepo(':memory:');
    const { esitleyici: eb } = await Esitleyici.davetleKatil(b, o.istemci(), (await ea.davetOlustur('musavir')).kod, 'Selin ofis');
    const acik = (await o.depo.cihazlar(ea.firmaId)).find(c => c.id === eb.cihazId)!.acikAnahtar;
    await o.depo.anahtarBirak(ea.firmaId, eb.cihazId, { anahtarNo: 1, veri: zarfla({ sarili: anahtarSarAcik(randomBytes(32), acik) }) });
    assert.equal((await eb.esitle()).durum, 'anahtar-bekleniyor');
    assert.equal(b.fisler().length, 0);
    assert.ok(b.denetimKayitlari().some(k => k.islem === 'bulut anahtarı reddedildi'));

    await ea.anahtarVer(eb.cihazId, eb.parmakIzi);
    assert.equal((await eb.esitle()).durum, 'hazir');
    assert.deepEqual(b.fisler(), a.fisler());
    assert.equal(ayarOku(b.db, 'davet_capa'), undefined, 'çapa işi bitince silinir');

    // Etiketi değiştirilmiş kodla katılan cihaz gerçek anahtarı da kabul etmez (kod başka firmanın ya da yanlış yazılmış)
    const d = await ea.davetOlustur('cihaz');
    const c = new SqliteDepo(':memory:');
    const { esitleyici: ec } = await Esitleyici.davetleKatil(c, o.istemci(), `${d.kod.slice(0, 16)} 000000000000`, 'Yanlış');
    await ea.anahtarVer(ec.cihazId, ec.parmakIzi);
    assert.equal((await ec.esitle()).durum, 'anahtar-bekleniyor');
  } finally { await o.kapat(); }
});

test('bulut: kurtarma kaydına sunucunun bıraktığı anahtar kullanılmaz; gerçek anahtarlar çapa ve zincirle gelir', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: VKN, unvan: 'Lezzet' });
    fis(a, 500n);
    const veriAnahtari = veriAnahtariUret(), kod = kurtarmaAnahtariUret();
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Eski', { vkn: VKN, anahtarDosyasi: anahtarSar(veriAnahtari, kod), veriAnahtari });
    // Anahtar 2 kurtarma kaydına yalnız zincirle (çapasız) gider: kurtarmada zincirle doğrulanmalı
    const c = new SqliteDepo(':memory:');
    const { esitleyici: ec } = await Esitleyici.davetleKatil(c, o.istemci(), (await ea.davetOlustur('cihaz')).kod, 'İkinci');
    await ea.anahtarVer(ec.cihazId, ec.parmakIzi);
    await ea.cihazKaldir(ec.cihazId);
    fis(a, 20n);
    await ea.esitle();
    await ea.goruntuGonder();
    // Saldırı: sunucu kurtarma alıcısına 3. anahtar uydurur
    const kurtarmaAcik = ayarOku(a.db, 'kurtarma_acik')!;
    await o.depo.anahtarBirak(ea.firmaId, 'kurtarma', { anahtarNo: 3, veri: zarfla({ sarili: anahtarSarAcik(randomBytes(32), kurtarmaAcik) }) });

    const r = new SqliteDepo(':memory:');
    const { esitleyici: er } = await Esitleyici.kurtar(r, o.istemci(), VKN, kod, 'Yeni');
    assert.equal(er.durum().durum, 'hazir');
    assert.equal(ayarOku(r.db, 'anahtar_no'), '3', 'kurtarmadan sonra yeni anahtar (sunucunun uydurduğu 3 yerine gerçek 3)');
    assert.deepEqual(r.fisler(), a.fisler());

    // Kurtarma kaydındaki bütün anahtarlar uydurmaysa kurtarma başlamaz
    const o2 = await ortam();
    try {
      const a2 = new SqliteDepo(':memory:');
      a2.kartYaz('firma', 'firma', { vergiNo: VKN, unvan: 'Lezzet' });
      const { esitleyici: ea2 } = await Esitleyici.firmaAc(a2, o2.istemci(), 'Eski', { vkn: VKN, anahtarDosyasi: anahtarSar(veriAnahtari, kod), veriAnahtari });
      await o2.depo.anahtarBirak(ea2.firmaId, 'kurtarma', { anahtarNo: 1, veri: zarfla({ sarili: anahtarSarAcik(randomBytes(32), ayarOku(a2.db, 'kurtarma_acik')!) }) });
      await assert.rejects(Esitleyici.kurtar(new SqliteDepo(':memory:'), o2.istemci(), VKN, kod, 'Yeni'), /kurtarma kaydı doğrulanamadı/);
    } finally { await o2.kapat(); }
  } finally { await o.kapat(); }
});

test('bulut: kurtarmadan sonra eski sahip cihazı kaldırılır, yeni anahtara geçilir; onaylı müşavir sürer, müşavirin yazdığı onay sayılmaz', async () => {
  const o = await ortam();
  try {
    const a = new SqliteDepo(':memory:');
    a.kartYaz('firma', 'firma', { vergiNo: VKN, unvan: 'Lezzet' });
    fis(a, 500n);
    const veriAnahtari = veriAnahtariUret(), kod = kurtarmaAnahtariUret();
    const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Eski', { vkn: VKN, anahtarDosyasi: anahtarSar(veriAnahtari, kod), veriAnahtari });
    const b = new SqliteDepo(':memory:');
    const { esitleyici: eb } = await Esitleyici.davetleKatil(b, o.istemci(), (await ea.davetOlustur('musavir')).kod, 'Selin ofis');
    await ea.anahtarVer(eb.cihazId, eb.parmakIzi);
    await ea.esitle();
    await eb.esitle();

    // Müşavir kendi seçtiği bir cihazı "onaylı" yazmaya çalışır: sahip bunu uygulamaz
    const sahteCihaz = '00000000-0000-4000-8000-000000000000';
    b.kartYaz(ONAY_KARTI, sahteCihaz, { parmakIzi: 'AAAA AAAA AAAA AAAA AAAA', ad: 'Sahte', rol: 'cihaz', zaman: '2026-12-07' });
    await eb.esitle(); await ea.esitle();
    assert.equal(a.kart(ONAY_KARTI, sahteCihaz), undefined);
    assert.ok(a.denetimKayitlari().some(k => k.islem === 'bulut onay kaydı yok sayıldı'));

    const r = new SqliteDepo(':memory:');
    const { esitleyici: er } = await Esitleyici.kurtar(r, o.istemci(), VKN, kod, 'Yeni');
    assert.equal(ayarOku(r.db, 'sahip_devri'), undefined, 'devir tamamlandı');
    assert.ok(r.denetimKayitlari().some(k => k.islem === 'kurtarma: eski sahip cihazı kaldırıldı' && k.ayrinti.includes('Eski')));
    const cihazlar = await o.depo.cihazlar(er.firmaId);
    assert.ok(cihazlar.find(c => c.ad === 'Eski')!.iptal, 'eski sahip cihazının erişimi kaldırıldı');
    await assert.rejects(ea.esitle(), /erişimi yok ya da kaldırılmış/);

    // Müşavir onay kaydı sayesinde yeni anahtarı alır; yazdığı kayıt kurtarılan bilgisayara gelir
    fis(b, 40n);
    await eb.esitle();
    assert.equal(ayarOku(b.db, 'anahtar_no'), '2');
    await er.esitle();
    assert.deepEqual(r.fisler(), b.fisler());
  } finally { await o.kapat(); }
});
