import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Defter, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo, BellekKartDepo } from '../src/depo/sqlite.ts';
import { nakitHesapAc, nakitHareketiKaydet, nakitBakiyesi } from '../src/kartlar/nakit.ts';
import { birimeBol, bulteniOku, KurServisi, KurHatasi, arsivAdresi, bugunAdresi, sonrakiYayin, istanbulTarihi, type Getirici } from '../src/kur/tcmb.ts';

// Test verisi TCMB'nin XML biçimindedir; rakamlar gerçek kur değildir.
const ORNEK = readFileSync(new URL('./veri/tcmb-ornek.xml', import.meta.url), 'utf8');
const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const hata = (kod: string) => (e: unknown) => e instanceof KurHatasi && e.kod === kod;
const pazartesi = () => new Date('2026-11-30T10:00:00Z'); // 13:00 TSİ, bugünün bülteni henüz yok

/** Sahte TCMB: yalnız verilen adresler var, gerisi 404. İstekleri sayar. */
function sahte(sayfalar: Record<string, string>): Getirici & { istekler: string[] } {
  const istekler: string[] = [];
  const f = (async (adres: string) => { istekler.push(adres); return adres in sayfalar ? { durum: 200, metin: sayfalar[adres]! } : { durum: 404, metin: '' }; }) as Getirici & { istekler: string[] };
  f.istekler = istekler;
  return f;
}

test('kur: 100 birimlik kur ondalık kaydırılarak 1 birime çevrilir, yuvarlama yok', () => {
  assert.equal(birimeBol('22.5090', 100), '0.225090');
  assert.equal(birimeBol('34.5678', 1), '34.5678');
  assert.equal(birimeBol('1', 1000), '0.001');
  assert.equal(birimeBol('12', 10), '1.2');
  assert.throws(() => birimeBol('1,5', 1));
  assert.throws(() => birimeBol('1', 3));
});

test('kur: TCMB bülteni okunur; yayımlanmayan kur boş kalır', () => {
  const b = bulteniOku(ORNEK, 'test', 'z');
  assert.equal(b.tarih, '2026-11-27');
  assert.equal(b.bultenNo, '2026/230');
  assert.equal(b.kurlar.USD!.dovizAlis, '34.5678');
  assert.equal(b.kurlar.EUR!.efektifSatis, '36.6218');
  assert.equal(b.kurlar.JPY!.dovizAlis, '0.225090');
  assert.equal(b.kurlar.XDR!.dovizSatis, undefined);
  assert.equal(b.kurlar.XDR!.ad, 'ÖZEL ÇEKME HAKKI (SDR)');
  assert.throws(() => bulteniOku('<html>bakım</html>', 'x', 'z'), /Tarih_Date/);
  assert.equal(arsivAdresi('2026-11-27'), 'https://www.tcmb.gov.tr/kurlar/202611/27112026.xml');
});

test('kur: işlem kuru önceki son bültenden; tatil atlanır, bülten saklanır, ikinci kez indirilmez', async () => {
  const depo = new BellekKartDepo();
  const get = sahte({ [arsivAdresi('2026-11-27')]: ORNEK });
  const s = new KurServisi(depo, get, pazartesi);
  const k = await s.islemKuru('USD', '2026-11-30');
  assert.deepEqual(k, { birim: 'USD', kur: '34.5678', tur: 'doviz-alis', bultenTarihi: '2026-11-27', bultenNo: '2026/230' });
  assert.equal(get.istekler.length, 3, 'pazar, cumartesi, cuma');
  assert.equal((await s.islemKuru('EUR', '2026-11-30', 'doviz-satis')).kur, '36.5670');
  assert.equal(get.istekler.length, 3, 'saklı bülten ve tatil işareti kullanıldı');
  assert.equal(s.islemKuruSakli('USD', '2026-11-28').kur, '34.5678', 'internetsiz de çalışır');
  await assert.rejects(s.islemKuru('XDR', '2026-11-30', 'doviz-satis'), hata('KUR_YOK'));
  await assert.rejects(s.islemKuru('ABC', '2026-11-30'), hata('BIRIM_YOK'));
});

test('kur: doğru kur henüz yayımlanmadıysa eski kura düşülmez', async () => {
  const s = new KurServisi(new BellekKartDepo(), sahte({ [arsivAdresi('2026-11-27')]: ORNEK }), pazartesi);
  await assert.rejects(s.islemKuru('USD', '2026-12-01'), hata('HENUZ_YOK'));
  await assert.rejects(s.islemKuru('USD', '2026-12-10'), hata('HENUZ_YOK'));
  assert.throws(() => new KurServisi(new BellekKartDepo()).islemKuruSakli('USD', '2026-11-30'), hata('BULTEN_YOK'));
});

test('kur: canlı kur; bağlantı yoksa saklı en yeni bülten, o da yoksa açık hata', async () => {
  const depo = new BellekKartDepo();
  const canli = await new KurServisi(depo, sahte({ [bugunAdresi()]: ORNEK }), pazartesi).guncel();
  assert.equal(canli.canli, true);
  assert.equal(canli.bulten.kurlar.USD!.dovizSatis, '34.6301');
  const kopuk: Getirici = async () => { throw new Error('ağ yok'); };
  const yedek = await new KurServisi(depo, kopuk, pazartesi).guncel();
  assert.deepEqual([yedek.canli, yedek.bulten.tarih], [false, '2026-11-27']);
  await assert.rejects(new KurServisi(new BellekKartDepo(), kopuk, pazartesi).guncel(), hata('BAGLANTI'));
});

test('kur: sonraki yayım hafta içi 15:30 Türkiye saati', () => {
  assert.equal(sonrakiYayin(pazartesi()).toISOString(), '2026-11-30T12:30:00.000Z');
  assert.equal(sonrakiYayin(new Date('2026-11-27T13:00:00Z')).toISOString(), '2026-11-30T12:30:00.000Z', 'cuma yayımdan sonra → pazartesi');
  assert.equal(istanbulTarihi(new Date('2026-11-30T22:30:00Z')), '2026-12-01');
});

test('kur: dövizli banka hareketi TCMB kuruyla yazılır, kaynağı fişte saklanır', async () => {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, pazartesi);
  const kur = new KurServisi(depo, sahte({ [arsivAdresi('2026-11-27')]: ORNEK }), pazartesi);
  const usd = nakitHesapAc(depo, { tur: 'banka', ad: 'Vadesiz USD', paraBirimi: 'USD', iban: 'TR230001000000000000005678' }, mert);
  const doviz = await kur.dovizBilgisi('USD', 100000n, '2026-11-30'); // 1.000,00 USD
  nakitHareketiKaydet(depo, defter, { hesapKodu: usd.kod, tarih: '2026-11-30', yon: 'giris', karsiHesap: '120', tutar: 3456780n, doviz, aciklama: 'İhracat tahsilatı' }, mert);
  const satir = defter.fisler()[0]!.satirlar[0]!;
  assert.equal(satir.doviz?.kaynak, 'TCMB 2026/230 (2026-11-27) doviz-alis');
  assert.deepEqual(nakitBakiyesi(defter.fisler(), usd), { tl: 3456780n, doviz: 100000n });
  assert.equal(defter.dogrula(), null);
});

// Gerçek TCMB bülteni (30.11.2026, 2026/225), canlı bağlantıdan alındı. Değerler TCMB'nin yayımladığı kurlardır.
const GERCEK = readFileSync(new URL('./veri/tcmb-2026-11-30.xml', import.meta.url), 'utf8');

test('kur: gerçek TCMB bülteni eksiksiz okunur (22 döviz, 100 birimlik JPY, boş XDR alanları)', () => {
  const b = bulteniOku(GERCEK, 'test', 'z');
  assert.equal(b.tarih, '2026-11-30');
  assert.equal(b.bultenNo, '2026/225');
  assert.equal(Object.keys(b.kurlar).length, (GERCEK.match(/<Currency\b/g) ?? []).length);
  assert.equal(Object.keys(b.kurlar).length, 22);
  assert.deepEqual(b.kurlar.USD, { kod: 'USD', ad: 'ABD DOLARI', birim: 1, dovizAlis: '50.7195', dovizSatis: '50.8109', efektifAlis: '50.6840', efektifSatis: '50.8871' });
  assert.equal(b.kurlar.EUR!.dovizAlis, '55.3346');
  assert.equal(b.kurlar.JPY!.birim, 100);
  assert.equal(b.kurlar.JPY!.dovizAlis, '0.316863');
  assert.equal(b.kurlar.JPY!.efektifSatis, '0.320173');
  assert.equal(b.kurlar.XDR!.dovizAlis, '68.0820');
  assert.equal(b.kurlar.XDR!.ad, 'ÖZEL ÇEKME HAKKI (SDR)');
  assert.equal(b.kurlar.XDR!.dovizSatis, undefined);
  assert.equal(b.kurlar.XDR!.efektifAlis, undefined);
  for (const d of Object.values(b.kurlar)) assert.match(d.dovizAlis!, /^\d+\.\d+$/);
});

test('kur: ana sayfa özeti son bülteni ve önceki bültene göre değişimi verir (elle hesap)', async () => {
  const { kurOzeti, bulteniSakla, ondalikFark } = await import('../src/kur/tcmb.ts');
  assert.equal(ondalikFark('34.5678', '34.5'), '0.0678');
  assert.equal(ondalikFark('34.5', '34.5678'), '-0.0678');
  assert.equal(ondalikFark('0.225090', '0.2251'), '-0.000010');
  const d = new BellekKartDepo();
  assert.equal(kurOzeti(d), null);
  const b = (tarih: string, usd: string, eur: string) => ({ tarih, bultenNo: tarih, kaynak: 't', alinmaZamani: 'z', kurlar: { USD: { kod: 'USD', ad: 'ABD DOLARI', birim: 1, dovizAlis: usd, dovizSatis: usd }, EUR: { kod: 'EUR', ad: 'EURO', birim: 1, dovizAlis: eur, dovizSatis: eur } } });
  bulteniSakla(d, b('2026-11-30', '40.1000', '45.9000'));
  assert.deepEqual(kurOzeti(d)!.kurlar[0], { kod: 'USD', ad: 'ABD DOLARI', alis: '40.1000', satis: '40.1000' }); // tek bülten: değişim yok
  bulteniSakla(d, b('2026-11-27', '40.0000', '46.0000'));
  const o = kurOzeti(d)!;
  assert.equal(o.tarih, '2026-11-30');
  assert.equal(o.oncekiTarih, '2026-11-27');
  // 0,1 / 40 = %0,25 ; −0,1 / 46 = −%0,2174 → −0,22
  assert.deepEqual(o.kurlar.map(k => [k.fark, k.yuzde]), [['0.1000', '0.25'], ['-0.1000', '-0.22']]);
});
