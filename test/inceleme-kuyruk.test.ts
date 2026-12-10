import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { ebelgeHazirla } from '../src/ebelge/entegrator.ts';
import { belgeEkle, belgeOnayla, belgeSil, copuGeriAl, copuTemizle, otomatikOnayAyarla, otomatikOnayla, yapilandirilmisOku } from '../src/belge/kuyruk.ts';
import { metindenOku } from '../src/belge/okuyucu.ts';

function saticiXml() {
  const satici = ortam({ vergiNo: '9876543217', unvan: 'Toptancı A.Ş.' } as any);
  const alici = cariAc(satici.depo, { tur: 'musteri', unvan: 'Lezzet Durağı', vergiNo: '1234567890', eFatura: true }, mert, simdi);
  const sf = satisFaturasiKes(satici.depo, satici.defter, { cariKodu: alici.kod, tarih: '2026-11-02', kalemler: [{ aciklama: 'Kahve', miktar: '3', birim: 'KGM', birimFiyat: 50_000n, kdvOrani: 10n }] }, mert, simdi).fatura;
  return ebelgeHazirla(satici.depo, sf.no, mert, simdi).xml;
}

test('tevkifatlı belge kuyruktan onaylanmaz (alış faturası olarak girilmeli)', () => {
  const { depo, defter } = ortam();
  const b = belgeEkle(depo, { kanal: 'yukleme', dosyaAdi: 't.pdf', okunan: {
    tur: 'alis-faturasi', vkn: '9876543217', no: 'TOP2026000000001', tarih: '2026-11-02',
    kdvGruplari: [{ oran: 20n, matrah: 100_000n, kdv: 20_000n }], toplam: 110_000n, tevkifat: 10_000n, guven: 100,
  } }, simdi);
  assert.equal(b.durum, 'okundu');
  assert.throws(() => belgeOnayla(depo, defter, b.id, {}, mert, simdi), hata('TEVKIFAT'));
  assert.equal(defter.fisler().length, 0);
});

test('dövizli ve iade e-Fatura (XML) kuyruktan onaylanmaz', () => {
  const xml = saticiXml();
  const usd = xml.replace(/(<cbc:DocumentCurrencyCode[^>]*>)TRY</, '$1USD<');
  assert.notEqual(usd, xml);
  const iade = xml.replace(/(<cbc:InvoiceTypeCode[^>]*>)SATIS</, '$1IADE<');
  assert.notEqual(iade, xml);
  for (const [x, kod] of [[usd, 'DOVIZ'], [iade, 'IADE']] as const) {
    const { depo, defter } = ortam();
    const b = belgeEkle(depo, { kanal: 'e-fatura', dosyaAdi: 'e.xml', icerik: x }, simdi);
    assert.equal(b.durum, 'okundu', 'okunabilir kalır');
    assert.ok(b.uyarilar.length > 0, 'uyarı gösterilir');
    assert.throws(() => belgeOnayla(depo, defter, b.id, { giderHesabi: '153' }, mert, simdi), hata(kod));
  }
  // Normal TL fatura etkilenmez
  const { depo, defter } = ortam();
  const b = belgeEkle(depo, { kanal: 'e-fatura', dosyaAdi: 'e.xml', icerik: xml }, simdi);
  assert.equal(belgeOnayla(depo, defter, b.id, { giderHesabi: '153' }, mert, simdi).belge.durum, 'onaylandi');
});

test('karekod: döviz ve iade işaretlenir; kdvmatrah(X) alanları kullanılır', () => {
  const temel = { vkntckn: '9876543217', no: 'TOP2026000000099', tarih: '2026-11-10' };
  const usd = yapilandirilmisOku(JSON.stringify({ ...temel, parabirimi: 'USD', malhizmettoplam: '100.00', 'hesaplanankdv(20)': '20.00', odenecek: '120.00' }))!;
  assert.equal(usd.paraBirimi, 'USD');
  const iade = yapilandirilmisOku(JSON.stringify({ ...temel, tip: 'IADE', malhizmettoplam: '100.00', 'hesaplanankdv(20)': '20.00', odenecek: '120.00' }))!;
  assert.equal(iade.faturaTipi, 'IADE');
  const tl = yapilandirilmisOku(JSON.stringify({ ...temel, parabirimi: 'TRY', tip: 'SATIS', malhizmettoplam: '100.00', 'hesaplanankdv(20)': '20.00', odenecek: '120.00' }))!;
  assert.equal(tl.paraBirimi, undefined); assert.equal(tl.faturaTipi, undefined);
  // KDV 0,03 (%20) → geriye hesap 0,15 verir; karekodun kendi matrahı 0,17
  const q = yapilandirilmisOku(JSON.stringify({ ...temel, malhizmettoplam: '100.17', 'kdvmatrah(20)': '0.17', 'hesaplanankdv(20)': '0.03', 'kdvmatrah(10)': '100.00', 'hesaplanankdv(10)': '10.00', odenecek: '110.20' }))!;
  assert.deepEqual(q.kdvGruplari.map(g => [g.oran, g.matrah, g.kdv]).sort((a, b) => Number(a[0]! - b[0]!)), [[10n, 10_000n, 1000n], [20n, 17n, 3n]]);
  const { depo, defter } = ortam();
  const b = belgeEkle(depo, { kanal: 'qr', dosyaAdi: 'qr', icerik: JSON.stringify({ ...temel, parabirimi: 'EUR', malhizmettoplam: '100.00', 'hesaplanankdv(20)': '20.00', odenecek: '120.00' }) }, simdi);
  assert.throws(() => belgeOnayla(depo, defter, b.id, {}, mert, simdi), hata('DOVIZ'));
});

test('çöpten geri alınan belge mükerrer kontrolünden geçer; onayda da kontrol edilir', () => {
  const { depo, defter } = ortam();
  const qr = JSON.stringify({ vkntckn: '9876543217', no: 'TOP2026000000099', tarih: '2026-11-10', malhizmettoplam: '100.00', 'hesaplanankdv(10)': '10.00', odenecek: '110.00' });
  const a = belgeEkle(depo, { kanal: 'qr', dosyaAdi: 'a', icerik: qr }, simdi);
  belgeSil(depo, a.id, mert, simdi);
  const b = belgeEkle(depo, { kanal: 'qr', dosyaAdi: 'b', icerik: qr }, simdi);
  assert.equal(b.durum, 'okundu');
  belgeOnayla(depo, defter, b.id, {}, mert, simdi);
  const g = copuGeriAl(depo, a.id);
  assert.equal(g.durum, 'mukerrer');
  assert.equal(g.mukerrerOlan, b.id);
  assert.equal(defter.fisler().length, 1);

  // Perakende fiş: aynı VKN + no, iki "okundu" kayıt eski veriden kalmış olabilir; onaylanmış olan varsa ikincisi onaylanmaz
  const fis = { tur: 'perakende-fis' as const, vkn: '9876543217', no: 'Z1-F1', tarih: '2026-11-10', kdvGruplari: [{ oran: 20n, matrah: 1000n, kdv: 200n }], toplam: 1200n, guven: 100 };
  const f1 = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'f1', okunan: fis }, simdi);
  const f2 = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'f2', okunan: { ...fis, no: 'Z1-F2' } }, simdi);
  depo.kartYaz('kuyruk', f2.id, { ...f2, okunan: fis }); // eski veri benzetimi
  belgeOnayla(depo, defter, f1.id, {}, mert, simdi);
  assert.throws(() => belgeOnayla(depo, defter, f2.id, {}, mert, simdi), hata('MUKERRER'));
});

test('içeriği temizlenmiş belge okunamadı olarak geri gelir; otomatik onay çökmez', () => {
  const { depo, defter } = ortam();
  const qr = JSON.stringify({ vkntckn: '9876543217', no: 'TOP2026000000099', tarih: '2026-11-10', malhizmettoplam: '100.00', 'hesaplanankdv(10)': '10.00', odenecek: '110.00' });
  const a = belgeEkle(depo, { kanal: 'qr', dosyaAdi: 'a', icerik: qr }, simdi);
  belgeSil(depo, a.id, mert, simdi);
  assert.equal(copuTemizle(depo, new Date('2027-01-15T00:00:00Z')), 1);
  const g = copuGeriAl(depo, a.id);
  assert.equal(g.durum, 'okunamadi');
  assert.throws(() => belgeOnayla(depo, defter, a.id, {}, mert, simdi), hata('DURUM'));
  // Eski veri: okundu ama okunan yok
  depo.kartYaz('kuyruk', a.id, { ...g, durum: 'okundu' });
  assert.throws(() => belgeOnayla(depo, defter, a.id, {}, mert, simdi), hata('ALAN'));
  otomatikOnayAyarla(depo, { acik: true, enAzGuven: 90, azamiTutar: 100_000n, turler: ['alis-faturasi'] }, mm, simdi);
  const oo = otomatikOnayla(depo, defter, simdi);
  assert.deepEqual(oo.onaylanan, []);
  assert.equal(oo.atlanan[0]?.id, a.id);
});

test('metindenOku: "HESAPLANAN KDV 18,33" %1 KDV grubu sanılmaz', () => {
  const o = metindenOku('MARKET\nKDV %20 *18,33\nHESAPLANAN KDV 18,33\nTOPLAM *109,98');
  assert.deepEqual(o.kdvGruplari.map(g => [g.oran, g.kdv]), [[20n, 1833n]]);
});
