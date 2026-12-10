import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { cariAc, cariOku } from '../src/kartlar/cari.ts';
import { firmaKaydet, firmaOku } from '../src/kartlar/firma.ts';
import { vergiKimligi } from '../src/kartlar/kimlik.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { TestEntegratoru, ebelgeHazirla } from '../src/ebelge/entegrator.ts';
import { geceIsiCalistir, geceDurumu, sonrakiGeceSaati, sonrakiCalisma, GeceZamanlayici, type GeceDurumu } from '../src/ebelge/gece.ts';
import { kuyruk } from '../src/belge/kuyruk.ts';
import { cariEtiketSecici, postaKutulari, postaKutusuSec, entegratorKur } from '../src/ebelge/entegratorler.ts';
import { NesEntegratoru } from '../src/ebelge/nes.ts';
import { NilveraEntegratoru } from '../src/ebelge/nilvera.ts';

const t = (s: string) => new Date(s);

test('gece saati Türkiye saatiyle (UTC+3) hesaplanır; kaçırılan gece, hata sonrası tekrar', () => {
  // 01:00 TR → aynı gece 02:30 TR (23:30Z)
  assert.equal(sonrakiGeceSaati(t('2026-12-09T22:00:00Z')).toISOString(), '2026-12-09T23:30:00.000Z');
  // 03:00 TR → ertesi gece
  assert.equal(sonrakiGeceSaati(t('2026-12-10T00:00:00Z')).toISOString(), '2026-12-10T23:30:00.000Z');
  assert.equal(sonrakiGeceSaati(t('2026-12-10T00:00:00Z'), { saat: 6, dakika: 0 }).toISOString(), '2026-12-10T03:00:00.000Z');
  const simdi2 = t('2026-12-10T08:00:00Z');
  // Hiç çalışmadı ya da dün gece kaçırıldı: açılıştan 2 dk sonra
  assert.equal(sonrakiCalisma(simdi2, { ardisikHata: 0 }).toISOString(), '2026-12-10T08:02:00.000Z');
  assert.equal(sonrakiCalisma(simdi2, { ardisikHata: 0, sonBasari: '2026-12-08T23:30:00Z' }).toISOString(), '2026-12-10T08:02:00.000Z');
  // Bu gece çalıştı: sıradaki gece
  assert.equal(sonrakiCalisma(simdi2, { ardisikHata: 0, sonBasari: '2026-12-09T23:30:05Z' }).toISOString(), '2026-12-10T23:30:00.000Z');
  // Hata: 30 dk, 1 sa, 2 sa, 4 sa sonra; gece saatini geçmez
  const h = (n: number): GeceDurumu => ({ ardisikHata: n, sonDeneme: '2026-12-10T07:50:00Z', sonBasari: '2026-12-09T23:30:05Z' });
  assert.equal(sonrakiCalisma(simdi2, h(1)).toISOString(), '2026-12-10T08:20:00.000Z');
  assert.equal(sonrakiCalisma(simdi2, h(3)).toISOString(), '2026-12-10T09:50:00.000Z');
  assert.equal(sonrakiCalisma(simdi2, h(9)).toISOString(), '2026-12-10T11:50:00.000Z');
  assert.equal(sonrakiCalisma(t('2026-12-10T22:00:00Z'), { ...h(9), sonDeneme: '2026-12-10T21:00:00Z' }).toISOString(), '2026-12-10T23:30:00.000Z');
});

function gelenFatura(no: number) {
  const satici = ortam({ vergiNo: '9876543217', unvan: 'Toptancı A.Ş.' } as any);
  const alici = cariAc(satici.depo, { tur: 'musteri', unvan: 'Lezzet Durağı', vergiNo: '1234567890', eFatura: true }, mert, simdi);
  let f;
  for (let i = 0; i < no; i++) f = satisFaturasiKes(satici.depo, satici.defter, { cariKodu: alici.kod, tarih: '2026-11-02', kalemler: [{ aciklama: 'Kahve', miktar: '3', birim: 'KGM', birimFiyat: 50_000n, kdvOrani: 10n }] }, mert, simdi).fatura;
  return ebelgeHazirla(satici.depo, f!.no, mert, simdi).xml;
}

test('gece işi: gelen e-Faturalar çekilip onay kuyruğuna düşer, ikinci gece tekrar düşmez, son çekimden sonrası istenir', async () => {
  const { depo } = ortam();
  const ent = new TestEntegratoru();
  const istenen: (string | undefined)[] = [];
  const asil = ent.gelenler.bind(ent);
  ent.gelenler = async (sonra?: string) => { istenen.push(sonra); return asil(sonra); };
  ent.gelen.push({ ettn: 'e1', xml: gelenFatura(1), geldi: '2026-12-09T10:00:00Z' });
  const s1 = await geceIsiCalistir(depo, ent, t('2026-12-09T23:30:00Z'), () => t('2026-12-09T23:30:09Z'));
  assert.equal(s1.gelen, 1); assert.equal(s1.hata, undefined);
  assert.equal(istenen[0], undefined, 'ilk çalışmada bağlayıcının geriye bakma süresi');
  const k = kuyruk(depo);
  assert.equal(k.length, 1); assert.equal(k[0]!.kanal, 'e-fatura'); assert.equal(k[0]!.durum, 'okundu'); assert.equal(k[0]!.gonderen, 'Toptancı A.Ş.');
  assert.equal(geceDurumu(depo).sonBasari, '2026-12-09T23:30:00.000Z');

  ent.gelen.push({ ettn: 'e2', xml: gelenFatura(2), geldi: '2026-12-10T09:00:00Z' });
  const s2 = await geceIsiCalistir(depo, ent, t('2026-12-10T23:30:00Z'));
  assert.equal(s2.gelen, 1);
  assert.equal(istenen[1], '2026-12-09T21:30:00.000Z', 'son başarılı çekimden 2 saat geri');
  assert.equal(kuyruk(depo).length, 2);
  assert.ok(depo.denetimKayitlari().some((d: { islem: string; ayrinti?: string }) => d.islem === 'gece e-belge' && /1 gelen fatura/.test(d.ayrinti ?? '')));
});

test('gece işi: bağlantı hatası kaydedilir, sayaç artar; başarı sıfırlar; bağlantı yoksa sessizce atlanır', async () => {
  const { depo } = ortam();
  const ent = new TestEntegratoru();
  ent.ariza = 'cevapsiz';
  const asil = ent.gelenler.bind(ent);
  ent.gelenler = async (sonra?: string) => { if (ent.ariza) throw new Error('Entegratör cevap vermedi'); return asil(sonra); };
  const s = await geceIsiCalistir(depo, ent, t('2026-12-09T23:30:00Z'));
  assert.match(s.hata!, /cevap vermedi/);
  assert.equal(geceDurumu(depo).ardisikHata, 1); assert.equal(geceDurumu(depo).sonBasari, undefined);
  await geceIsiCalistir(depo, ent, t('2026-12-10T00:00:00Z'));
  assert.equal(geceDurumu(depo).ardisikHata, 2);
  ent.ariza = undefined;
  await geceIsiCalistir(depo, ent, t('2026-12-10T02:00:00Z'));
  assert.equal(geceDurumu(depo).ardisikHata, 0);

  // Zamanlayıcı: bağlantı yoksa elle çalıştırma açık hata verir, kayıt yazılmaz
  const o = ortam();
  const z = new GeceZamanlayici({ depo: () => o.depo, entegrator: () => undefined, saat: () => t('2026-12-10T08:00:00Z') });
  await assert.rejects(z.simdiCalistir(), hata('BAGLANTI'));
  assert.equal(geceDurumu(o.depo).sonDeneme, undefined);
  z.durdur();
  // Bağlantı kurulamıyorsa (anahtar yok) hata durum kartına yazılır
  const z2 = new GeceZamanlayici({ depo: () => o.depo, entegrator: () => { throw new Error('API anahtarı yok'); }, saat: () => t('2026-12-10T08:00:00Z') });
  const s2 = await z2.simdiCalistir();
  assert.match(s2.hata!, /API anahtarı yok/);
  assert.equal(z2.durum().ardisikHata, 1); assert.equal(z2.durum().sonraki, '2026-12-10T08:30:00.000Z');
  z2.durdur();
});

test('posta kutusu: birden çok adayda seçim istenir, cari kartta saklanır, bağlayıcı onu kullanır', async () => {
  const { depo } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const istekler: string[] = [];
  const fetch: typeof globalThis.fetch = async (u, init) => {
    const y = new URL(String(u)); istekler.push(`${init?.method ?? 'GET'} ${y.pathname}${y.search}`);
    if (y.pathname.startsWith('/einvoice/v1/users/')) return new Response(JSON.stringify({ aliases: [
      { alias: 'urn:mail:defaultpk@yildiz.com', creationTime: '2025-01-01' }, { alias: 'urn:mail:subepk@yildiz.com', creationTime: '2026-01-01' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const nes = new NesEntegratoru({ anahtar: 'x', fetch, etiketSec: cariEtiketSecici(depo) });
  let p = await postaKutulari(depo, nes, c.kod);
  assert.equal(p.secimGerekli, true); assert.deepEqual(p.adaylar.length, 2); assert.equal(p.kullanilacak, 'urn:mail:defaultpk@yildiz.com', 'seçim yokken tahmin');
  assert.throws(() => postaKutusuSec(depo, c.kod, 'subepk', mert), hata('CARI'));
  postaKutusuSec(depo, c.kod, 'urn:mail:subepk@yildiz.com', mert);
  assert.equal(cariOku(depo, c.kod)!.ebelgeEtiketi, 'urn:mail:subepk@yildiz.com');
  p = await postaKutulari(depo, nes, c.kod);
  assert.equal(p.secimGerekli, false); assert.equal(p.kullanilacak, 'urn:mail:subepk@yildiz.com');
  assert.equal((await nes.kayitliKullanici('9876543217')).etiket, 'urn:mail:subepk@yildiz.com');
  // Nilvera da aynı seçimi kullanır
  const nil = new NilveraEntegratoru({ anahtar: 'x', etiketSec: cariEtiketSecici(depo), fetch: async () => new Response(JSON.stringify([{ Name: 'urn:mail:defaultpk@yildiz.com', Type: 'PK' }, { Name: 'urn:mail:subepk@yildiz.com', Type: 'PK' }]), { status: 200, headers: { 'content-type': 'application/json' } }) });
  const k = await nil.kayitliKullanici('9876543217');
  assert.equal(k.etiket, 'urn:mail:subepk@yildiz.com'); assert.equal(k.adaylar!.length, 2);
});

test('gece işi: okunamayan gelen fatura kaybolmaz; indirilemeyen belge diğerlerini ve sonraki adımları durdurmaz, sonra yeniden istenir', async () => {
  const { depo } = ortam();
  const ent = new TestEntegratoru();
  const istenen: (string | undefined)[] = [];
  const asil = ent.gelenler.bind(ent);
  ent.gelenler = async (sonra?: string) => { istenen.push(sonra); return asil(sonra); };
  ent.gelen.push({ ettn: 'iyi', xml: gelenFatura(1), geldi: '2026-12-09T10:00:00Z' });
  ent.gelen.push({ ettn: 'bozuk', xml: '<Invoice>yarım', geldi: '2026-12-09T11:00:00Z' });
  ent.gelen.push({ ettn: 'inmedi', xml: '', geldi: '2026-12-09T12:00:00Z', hata: 'HTTP 500' });
  const s1 = await geceIsiCalistir(depo, ent, t('2026-12-09T23:30:00Z'));
  assert.equal(s1.hata, undefined); assert.equal(s1.gelen, 1);
  assert.deepEqual(s1.hataliGelen.map(h => h.ettn).sort(), ['bozuk', 'inmedi']);
  // Okunamayan belge kuyrukta "okunamadı" olarak durur, XML'i saklıdır
  const k = kuyruk(depo);
  assert.equal(k.length, 2); assert.ok(k.some(b => b.durum === 'okunamadi' && b.dosyaAdi === 'bozuk.xml'));
  assert.equal(depo.kart<{ xml: string }>('ebelge-gelen', 'bozuk')!.xml, '<Invoice>yarım');
  assert.equal(depo.kart('ebelge-gelen', 'inmedi'), undefined);
  // Pencere ilerlemez: ertesi gece indirilemeyen belge yeniden istenir ve gelir
  ent.gelen[2] = { ettn: 'inmedi', xml: gelenFatura(2), geldi: '2026-12-09T12:00:00Z' };
  const s2 = await geceIsiCalistir(depo, ent, t('2026-12-10T23:30:00Z'));
  assert.ok(istenen[1]! < '2026-12-09T12:00:00Z', `pencere: ${istenen[1]}`);
  assert.equal(s2.gelen, 1); assert.equal(kuyruk(depo).length, 3, 'iyi ve bozuk ikinci kez düşmez');
  assert.equal(geceDurumu(depo).cekimBasi, undefined, 'her şey inince pencere olağana döner');
  // Liste alınamazsa hata raporlanır, diğer adımlar yine çalışır
  ent.gelenler = async () => { throw new Error('liste alınamadı'); };
  const s3 = await geceIsiCalistir(depo, ent, t('2026-12-11T23:30:00Z'));
  assert.match(s3.hata!, /Gelen faturalar: liste alınamadı/);
});

test('posta kutusu: e-Fatura ve e-İrsaliye seçimleri birbirine karışmaz', () => {
  const { depo } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Ay Ltd.', vergiNo: '9876543217' }, mert, simdi);
  postaKutusuSec(depo, c.kod, 'urn:mail:faturapk@ay.com', mert);
  const sec = cariEtiketSecici(depo);
  const adaylar = [{ etiket: 'urn:mail:faturapk@ay.com' }, { etiket: 'urn:mail:irsaliyepk@ay.com' }];
  assert.equal(sec('9876543217', adaylar, 'fatura'), 'urn:mail:faturapk@ay.com');
  assert.equal(sec('9876543217', adaylar, 'irsaliye'), undefined, 'fatura seçimi irsaliyeye taşınmaz');
});

test('deneme firması: GİB test VKN kabul edilir, gerçek firmada reddedilir; deneme firması canlı entegratöre bağlanamaz', () => {
  assert.equal(vergiKimligi('1234567801'), null);
  assert.equal(vergiKimligi('1234567801', { testVkn: true }), 'vkn');
  assert.equal(vergiKimligi('1234567899', { testVkn: true }), null, 'yalnız 01-10');
  assert.throws(() => ortam({ vergiNo: '1234567801' }), hata('FIRMA'));
  const { depo } = ortam({ vergiNo: '1234567801', testFirmasi: true } as any);
  assert.equal(firmaOku(depo)!.kimlikTuru, 'vkn');
  const c = cariAc(depo, { tur: 'musteri', unvan: 'TEST KURUM İKİ', vergiNo: '1234567802' }, mert, simdi);
  assert.equal(c.kimlikTuru, 'vkn');
  const gercek = ortam();
  assert.throws(() => cariAc(gercek.depo, { tur: 'musteri', unvan: 'X', vergiNo: '1234567802' }, mert, simdi), hata('CARI'));
  const b = { tur: 'entegrator' as const, acik: true, ayarlar: { saglayici: 'nes', ortam: 'canli' } };
  assert.throws(() => entegratorKur(b, () => 'x', { testFirmasi: true }), hata('BAGLANTI'));
  assert.ok(entegratorKur({ ...b, ayarlar: { saglayici: 'nes', ortam: 'test' } }, () => 'x', { testFirmasi: true }));
  void firmaKaydet;
});

test('motor: gece durumu, elle çekim, posta kutusu sorgusu ve seçimi', async () => {
  const { motorBaslat } = await import('../src/arayuz/motor.ts');
  const { depo } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const ent = new TestEntegratoru();
  ent.kayitli.add('9876543217');
  ent.gelen.push({ ettn: 'e1', xml: gelenFatura(1), geldi: '2026-12-09T10:00:00Z' });
  const saat = () => t('2026-12-10T08:00:00Z');
  const gece = new GeceZamanlayici({ depo: () => depo, entegrator: () => ent, saat });
  const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, belirtec: 'b-gece', saat, gece, entegrator: async () => ent });
  const api = async (yol: string, govde?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${m.port}/api${yol}`, govde === undefined ? { headers: { 'x-denk-belirtec': 'b-gece' } }
      : { method: 'POST', headers: { 'x-denk-belirtec': 'b-gece', 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
    return { kod: r.status, v: await r.json() as any };
  };
  try {
    let r = await api('/ebelge/gece');
    assert.equal(r.v.sonraki, '2026-12-10T08:02:00.000Z', 'hiç çalışmadı: açılıştan 2 dk sonra');
    r = await api('/ebelge/gece/calistir', {});
    assert.equal(r.kod, 200); assert.equal(r.v.gelen, 1);
    r = await api('/ebelge/gece');
    assert.equal(r.v.sonraki, '2026-12-10T23:30:00.000Z'); assert.equal(r.v.son.gelen, 1);
    r = await api(`/cari/posta-kutulari?kod=${c.kod}`);
    assert.equal(r.v.kayitli, true); assert.equal(r.v.secimGerekli, false);
    r = await api('/cari/posta-kutusu', { kod: c.kod, etiket: 'urn:mail:defaultpk@yildiz.com' });
    assert.equal(r.kod, 200); assert.equal(cariOku(depo, c.kod)!.ebelgeEtiketi, 'urn:mail:defaultpk@yildiz.com');
    r = await api('/cari/posta-kutusu', { kod: c.kod, etiket: 'yanlis' });
    assert.equal(r.kod, 400);
  } finally { gece.durdur(); m.sunucu.close(); }
});
