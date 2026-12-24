import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { anahtarSar, kurtarmaAnahtariUret, veriAnahtariUret } from '../src/guvenlik/anahtar.ts';
import { BellekBulut, type BulutDeposu } from '../src/bulut/depo.ts';
import { PostgresBulut } from '../src/bulut/postgres.ts';
import { bulutServisi } from '../src/bulut/servis.ts';
import { BulutIstemci, BulutHatasi } from '../src/bulut/istemci.ts';
import { Esitleyici } from '../src/bulut/esitleme.ts';
import { bekleyenler, goruntuAl, goruntuYukle, gunlukKur } from '../src/bulut/gunluk.ts';
import { anahtarAcAcik, anahtarCiftiUret, anahtarSarAcik, coz, parmakIziAcik, sifrele } from '../src/bulut/sifre.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const selin: Kullanici = { id: 'u2', ad: 'Selin Kaya', rol: 'mali-musavir' };
const saat = () => new Date('2026-12-07T09:00:00Z');
const fis = (aciklama: string, tutar: bigint, tarih = '2026-11-03') => ({
  tarih, aciklama, satirlar: [{ hesap: '100.01', borc: tutar, alacak: 0n }, { hesap: '600', borc: 0n, alacak: tutar }],
});
const VKN = '1234567890';

test('şifre: paket açılır; anahtar, ek veri ya da bayt değişirse açılmaz', () => {
  const k = veriAnahtariUret();
  const p = sifrele(k, Buffer.from('defter'), 'firma|cihaz|1|2');
  assert.equal(coz(k, p, 'firma|cihaz|1|2').toString(), 'defter');
  assert.throws(() => coz(k, p, 'firma|cihaz|1|3'), DefterHatasi);
  assert.throws(() => coz(veriAnahtariUret(), p, 'firma|cihaz|1|2'), DefterHatasi);
  const bozuk = Buffer.from(p); bozuk[bozuk.length - 1]! ^= 1;
  assert.throws(() => coz(k, bozuk, 'firma|cihaz|1|2'), DefterHatasi);
});

test('şifre: firma anahtarı cihazın açık anahtarıyla sarılır, yalnız o cihaz açar', () => {
  const a = anahtarCiftiUret(), b = anahtarCiftiUret(), k = veriAnahtariUret();
  const s = anahtarSarAcik(k, a.acik);
  assert.deepEqual(anahtarAcAcik(s, a), k);
  assert.throws(() => anahtarAcAcik(s, b));
  assert.match(parmakIziAcik(a.acik), /^[0-9A-F]{4}( [0-9A-F]{4}){4}$/);
  assert.notEqual(parmakIziAcik(a.acik), parmakIziAcik(b.acik));
});

test('günlük: her değişiklik aynı işlemde kaydolur; yerel kartlar buluta gitmez; görüntü boş veritabanına aynen yüklenir', () => {
  const a = new SqliteDepo(':memory:');
  gunlukKur(a.db);
  const d = new Defter(a, saat);
  d.kaydet(fis('Peşin satış', 9007199254740993n), mert);
  d.tersKayit(1, '2026-11-04', 'Yanlış tutar', mert);
  d.donemKilitle('2026-10', selin, 'Ekim kapandı');
  a.kartYaz('cari', 'C1', { ad: 'Lezzet', bakiye: 5n });
  a.kartYaz('kullanici', 'u1', { parolaOzeti: 'gizli' });
  a.seriSonraki('DNF'); a.seriSonraki('DNF');
  const l = bekleyenler(a.db, 0).map(x => `${x.degisiklik.t}:${x.degisiklik.o}`);
  assert.ok(l.includes('fis:guncelle') && l.includes('kilitli_donem:ekle') && l.includes('seri:guncelle'));
  assert.ok(!bekleyenler(a.db, 0).some(x => x.degisiklik.t === 'kart' && x.degisiklik.v.tur === 'kullanici'), 'parola özeti buluta gitmez');
  const satir = bekleyenler(a.db, 0).find(x => x.degisiklik.t === 'fis_satir')!;
  assert.equal(satir.degisiklik.v.borc, '9007199254740993', 'kuruş metin olarak taşınır, hassasiyet kaybolmaz');

  const b = new SqliteDepo(':memory:');
  gunlukKur(b.db);
  goruntuYukle(b.db, goruntuAl(a.db));
  assert.deepEqual(b.fisler(), a.fisler());
  assert.equal(new Defter(b, saat).dogrula(), null, 'yevmiye zinciri kopyada da sağlam');
  assert.equal(b.seriSon('DNF'), 2);
  assert.deepEqual(b.kart('cari', 'C1'), { ad: 'Lezzet', bakiye: 5n });
  assert.equal(b.kart('kullanici', 'u1'), undefined);
  assert.equal(bekleyenler(b.db, 0).length, 0, 'yüklenen görüntü geri gönderilmez');
  assert.throws(() => goruntuYukle(b.db, goruntuAl(a.db)), /boş bir veritabanına/);
});

async function ortam(depo: BulutDeposu) {
  const s = bulutServisi(depo, { saat }).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  return { adres, istemci: () => new BulutIstemci({ adres }), kapat: () => new Promise<void>(r => s.close(() => r())) };
}

function senaryo(ad: string, depoKur: () => Promise<BulutDeposu | undefined>) {
  ornek(['ayar.bulut'], `bulut (${ad}): sahip açar, müşavir davetle katılır, parmak iziyle anahtar alır, iki yönlü eşitlenir`, async t => {
    const depo = await depoKur();
    if (!depo) { t.skip('PostgreSQL yok (DENK_PG_TEST)'); return; }
    const o = await ortam(depo);
    try {
      // İşletme sahibi: mevcut veriyle eşitlemeyi açar
      const a = new SqliteDepo(':memory:');
      const da = new Defter(a, saat);
      da.kaydet(fis('Açılış öncesi satış', 100000n), mert);
      a.kartYaz('firma', 'firma', { vergiNo: VKN, unvan: 'Lezzet Durağı' });
      const veriAnahtari = veriAnahtariUret(), kod = kurtarmaAnahtariUret();
      const { esitleyici: ea } = await Esitleyici.firmaAc(a, o.istemci(), 'Mert dizüstü', { vkn: VKN, anahtarDosyasi: anahtarSar(veriAnahtari, kod), veriAnahtari });
      da.kaydet(fis('Açılış sonrası satış', 250000n), mert);
      assert.deepEqual((await ea.esitle()).gonderilen, 1);

      // Müşavir: davet kodu ile katılır; anahtar gelene kadar veri göremez
      const davet = await ea.davetOlustur('musavir');
      const b = new SqliteDepo(':memory:');
      const { esitleyici: eb } = await Esitleyici.davetleKatil(b, o.istemci(), davet.kod, 'Selin ofis');
      assert.equal((await eb.esitle()).durum, 'anahtar-bekleniyor');
      await assert.rejects(Esitleyici.davetleKatil(new SqliteDepo(':memory:'), o.istemci(), davet.kod, 'Tekrar'), /kullanılmış/);
      await assert.rejects(eb.davetOlustur('cihaz'), (e: DefterHatasi) => e.kod === 'YETKI');

      // Sahip parmak izini karşılaştırır: yanlışsa anahtar verilmez
      await assert.rejects(ea.anahtarVer(eb.cihazId, '0000 0000 0000 0000 0000'), /Parmak izi uymuyor/);
      await ea.anahtarVer(eb.cihazId, eb.parmakIzi.toLowerCase());
      const s = await eb.esitle();
      assert.equal(s.durum, 'hazir');
      assert.deepEqual(b.fisler(), a.fisler(), 'müşavirde defter birebir aynı');
      assert.equal(new Defter(b, saat).dogrula(), null);

      // Müşavir kayıt girer, sahip alır
      new Defter(b, saat).kaydet(fis('Müşavir düzeltme fişi', 5000n, '2026-11-30'), selin);
      b.kartYaz('cari', 'C9', { ad: 'Tedarikçi' });
      await eb.esitle();
      assert.equal((await ea.esitle()).alinan, 1);
      assert.deepEqual(a.fisler(), b.fisler());
      assert.deepEqual(a.kart('cari', 'C9'), { ad: 'Tedarikçi' });

      // Aynı anda iki yazar: ikincisi önce alır, sonra gönderir; sıra iki tarafta aynı
      a.kartYaz('cari', 'C1', { ad: 'Sahipten' });
      b.kartYaz('cari', 'C2', { ad: 'Müşavirden' });
      await ea.esitle();
      const sb = await eb.esitle();
      assert.ok(sb.alinan >= 1 && sb.gonderilen === 1);
      assert.deepEqual(b.kart('cari', 'C1'), { ad: 'Sahipten' });
      await ea.esitle();
      assert.deepEqual(a.kartlar('cari'), b.kartlar('cari'));

      // Çakışma: ikisi de çevrimdışıyken aynı yevmiye numarasını kullanır; sessiz birleştirme yok, eşitleme durur
      da.kaydet(fis('Sahip çevrimdışı', 100n, '2026-12-01'), mert);
      new Defter(b, saat).kaydet(fis('Müşavir çevrimdışı', 200n, '2026-12-01'), selin);
      await ea.esitle();
      await assert.rejects(eb.esitle(), (e: DefterHatasi) => e.kod === 'CAKISMA');
      assert.equal(eb.durum().durum, 'cakisma');
      await assert.rejects(eb.esitle(), /Eşitleme durdu/);
      assert.ok(b.denetimKayitlari().some(k => k.islem === 'bulut eşitleme çakışması'));

      // Erişimi kaldırılan cihaz bağlanamaz; yeni anahtara geçilir, yeni cihaz yeni anahtarla açar
      await ea.cihazKaldir(eb.cihazId);
      await assert.rejects(eb.istemci.ben(), (e: BulutHatasi) => e.durum === 401);
      a.kartYaz('cari', 'C3', { ad: 'Kaldırmadan sonra' });
      await ea.esitle();

      // Anlık görüntü: yeni cihaz eski paketleri değil görüntüyü ve sonrasını alır
      await ea.goruntuGonder();
      const davet2 = await ea.davetOlustur('cihaz');
      const c = new SqliteDepo(':memory:');
      const { esitleyici: ec } = await Esitleyici.davetleKatil(c, o.istemci(), davet2.kod, 'Mert masaüstü');
      await ea.anahtarVer(ec.cihazId, ec.parmakIzi);
      await ec.esitle();
      await ea.esitle(); // onay kaydı buluta gider (kurtarmada yeni bilgisayar kimin onaylı olduğunu buradan bilir)
      assert.deepEqual(c.fisler(), a.fisler());
      assert.deepEqual(c.kart('cari', 'C3'), { ad: 'Kaldırmadan sonra' });

      // Kurtarma: bilgisayar kayboldu; vergi no + kurtarma anahtarıyla her şey geri gelir
      await assert.rejects(Esitleyici.kurtar(new SqliteDepo(':memory:'), o.istemci(), VKN, kurtarmaAnahtariUret(), 'Yanlış kod'), /uymuyor/);
      const r = new SqliteDepo(':memory:');
      const { esitleyici: er } = await Esitleyici.kurtar(r, o.istemci(), VKN, kod, 'Yeni bilgisayar');
      assert.deepEqual(r.fisler(), a.fisler());
      assert.equal(new Defter(r, saat).dogrula(), null);
      assert.deepEqual(r.kartlar('cari'), a.kartlar('cari'));
      // Kurtarılan bilgisayar yazar; kaybolan eski bilgisayarın erişimi kaldırılmıştır, onaylı ikinci bilgisayar alır
      r.kartYaz('cari', 'C4', { ad: 'Kurtarmadan sonra' });
      await er.esitle();
      await assert.rejects(ea.esitle(), /erişimi yok ya da kaldırılmış/);
      await ec.esitle();
      assert.deepEqual(c.kart('cari', 'C4'), { ad: 'Kurtarmadan sonra' });
    } finally { await o.kapat(); await depo.kapat?.(); }
  });

  ornek(['ayar.bulut'], `bulut (${ad}): sunucu paket tekrarını ve sırasızlığı reddeder`, async t => {
    const depo = await depoKur();
    if (!depo) { t.skip('PostgreSQL yok (DENK_PG_TEST)'); return; }
    try {
      const g = await depo.firmaOlustur({ ad: 'A', acikAnahtar: anahtarCiftiUret().acik }, saat());
      const p = { ilkSira: 1, sonSira: 3, anahtarNo: 1, veri: Buffer.from('x') };
      assert.equal((await depo.paketEkle(g.firmaId, g.cihazId, 0, p, saat())).durum, 'tamam');
      assert.deepEqual(await depo.paketEkle(g.firmaId, g.cihazId, 0, p, saat()), { durum: 'tekrar', sonCihazSira: 3 });
      const kod = await depo.davetOlustur(g.firmaId, 'musavir', new Date('2026-12-08T00:00:00Z'));
      const m = (await depo.davetKullan(kod, { ad: 'M', acikAnahtar: anahtarCiftiUret().acik }, saat()))!;
      assert.deepEqual(await depo.paketEkle(g.firmaId, m.cihazId, 0, { ...p, ilkSira: 1, sonSira: 1 }, saat()), { durum: 'geride' });
      assert.equal(await depo.davetKullan(kod, { ad: 'M2', acikAnahtar: anahtarCiftiUret().acik }, saat()), undefined);
      const eski = await depo.davetOlustur(g.firmaId, 'cihaz', new Date('2026-12-01T00:00:00Z'));
      assert.equal(await depo.davetKullan(eski, { ad: 'M3', acikAnahtar: anahtarCiftiUret().acik }, saat()), undefined, 'süresi dolan davet');
      assert.deepEqual(await depo.kimlik(g.jeton), { firmaId: g.firmaId, cihazId: g.cihazId, rol: 'sahip' });
      assert.ok(await depo.cihazIptal(g.firmaId, m.cihazId, saat()));
      assert.equal(await depo.kimlik(m.jeton), undefined);
    } finally { await depo.kapat?.(); }
  });
}

senaryo('bellek', async () => new BellekBulut());
senaryo('PostgreSQL', async () => {
  const url = process.env.DENK_PG_TEST;
  if (!url) return undefined;
  const pg = new PostgresBulut(url);
  await pg.havuz.query('DROP TABLE IF EXISTS bulut_wa_zarf, bulut_wa_gelen, bulut_wa_numara, bulut_kurtarma, bulut_goruntu, bulut_paket, bulut_anahtar, bulut_davet, bulut_cihaz, bulut_firma, bulut_sema CASCADE');
  await pg.kur();
  await pg.kur(); // tekrar kurulum zarar vermez
  return pg;
});

test('PostgreSQL: bulut paketi değiştirilemez ve silinemez', async t => {
  const url = process.env.DENK_PG_TEST;
  if (!url) { t.skip('PostgreSQL yok (DENK_PG_TEST)'); return; }
  const pg = new PostgresBulut(url);
  try {
    await pg.kur();
    const g = await pg.firmaOlustur({ ad: 'A', acikAnahtar: anahtarCiftiUret().acik }, saat());
    await pg.paketEkle(g.firmaId, g.cihazId, 0, { ilkSira: 1, sonSira: 1, anahtarNo: 1, veri: Buffer.from('x') }, saat());
    await assert.rejects(pg.havuz.query('DELETE FROM bulut_paket WHERE firma_id = $1', [g.firmaId]), /değiştirilemez/);
    await assert.rejects(pg.havuz.query("UPDATE bulut_paket SET veri = '\\x00' WHERE firma_id = $1", [g.firmaId]), /değiştirilemez/);
  } finally { await pg.kapat(); }
});

test('servis: jetonsuz, yetkisiz ve bozuk istekler reddedilir; kimliksiz uçlar sınırlıdır', async () => {
  const depo = new BellekBulut();
  const s = bulutServisi(depo, { saat, dakikadaSinir: 3, lisansAnahtarlari: new Set(['LISANS-1']) }).sunucu();
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const adres = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  try {
    const i = new BulutIstemci({ adres });
    await assert.rejects(i.ben(), (e: BulutHatasi) => e.durum === 401);
    await assert.rejects(i.firmaOlustur({ ad: 'A', acikAnahtar: anahtarCiftiUret().acik }), (e: BulutHatasi) => e.durum === 403, 'lisanssız firma açılmaz');
    const l = new BulutIstemci({ adres, lisans: 'LISANS-1' });
    const g = await l.firmaOlustur({ ad: 'A', acikAnahtar: anahtarCiftiUret().acik });
    await assert.rejects(l.davetKullan('yanlis-kod-12345', { ad: 'B', acikAnahtar: 'x' }), (e: BulutHatasi) => e.durum === 404 && !e.gecici);
    await assert.rejects(l.davetKullan('yanlis-kod-12345', { ad: 'B', acikAnahtar: 'x' }), (e: BulutHatasi) => e.durum === 429 && e.gecici, 'dakikada 3 deneme');
    const sahip = new BulutIstemci({ adres, jeton: g.jeton });
    const d = await sahip.davetOlustur('musavir');
    assert.match(d.kod, /^[A-Za-z0-9_-]{16}$/);
    const r = await fetch(`${adres}/v1/paket`, { method: 'POST', headers: { authorization: `Bearer ${g.jeton}` }, body: '{bozuk' });
    assert.equal(r.status, 400);
    assert.throws(() => new BulutIstemci({ adres: 'http://ornek.com' }), /https/);
  } finally { await new Promise<void>(r => s.close(() => r())); }
});
