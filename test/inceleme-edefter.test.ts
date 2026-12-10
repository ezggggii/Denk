import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';
import { onKontrol, xbrlGlUret, edefterGonder, beratDogrula, type YazilimKimligi, type EDefterGonderici } from '../src/edefter/edefter.ts';
import { imzaDogrula, xadesImzala } from '../src/edefter/imza.ts';
import { testMuhru, gibOrnegi } from './yardim/muhur.ts';

const yaz: YazilimKimligi = { ureticiNo: '1234567890', uretici: 'Denk', uygulama: 'Denk e-Defter', surum: '1.0' };
const FIRMA = { binaNo: '1', postaKodu: '34710', telefon: '02160000000', eposta: 'info@lezzet.test', nace: '56.10.01', musavir: { ad: 'SMMM Deneme', sozlesme: 'SMMM sözleşmesi, 2026-01-01' } };
const kayit = (tarih: string) => ({ tarih, aciklama: 'Kayıt', satirlar: [{ hesap: '102', borc: 100_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 100_000n }] });
const gonderici: EDefterGonderici = { async yukle(p) { return { gibBeratlari: p.beratlar.map(b => ({ dosyaAdi: `GIB-${b.dosyaAdi}`, xml: b.xml })), zaman: '2026-12-15T10:00:00Z' }; } };
const onay = { onayli: true, yazilim: yaz };
// Test sertifikası 2026-12-09'dan geçerli, konu serialNumber=1234567890
const gecerliZaman = new Date('2026-12-10T09:00:00Z');

test('önceki ay açıkken e-Defter oluşturulmaz (madde numaraları kayabilir)', () => {
  const { depo, defter } = ortam(FIRMA);
  defter.kaydet(kayit('2026-09-10'), mert);
  defter.kaydet(kayit('2026-10-10'), mert);
  defter.donemKilitle('2026-10', mm, 'Ekim kapandı');
  const k = onKontrol(depo, '2026-10');
  assert.equal(k.gecti, false);
  assert.ok(k.hatalar.some(h => h.includes('2026-09')), k.hatalar.join('; '));
  defter.donemKilitle('2026-09', mm, 'Eylül kapandı');
  assert.equal(onKontrol(depo, '2026-10').gecti, true);
  // Kaydı olan ilk aydan önceki boş aylar engel değil; arada kalan boş ay açıksa engel
  const o2 = ortam(FIRMA);
  o2.defter.kaydet(kayit('2026-08-10'), mert);
  o2.defter.kaydet(kayit('2026-10-10'), mert);
  o2.defter.donemKilitle('2026-08', mm, 'x');
  o2.defter.donemKilitle('2026-10', mm, 'x');
  const k2 = onKontrol(o2.depo, '2026-10');
  assert.ok(k2.hatalar.some(h => h.includes('2026-09')), k2.hatalar.join('; '));
});

async function hazir(firma = {}) {
  const o = ortam({ ...FIRMA, ...firma });
  o.defter.kaydet(kayit('2026-10-10'), mert);
  o.defter.donemKilitle('2026-10', mm, 'Ekim kapandı');
  return o;
}

test('başka firmanın mühür sertifikasıyla e-Defter gönderilmez', async () => {
  const { depo } = await hazir({ vergiNo: '9876543217' });
  await assert.rejects(edefterGonder(depo, '2026-10', testMuhru(), gonderici, mm, gecerliZaman, onay), hata('MUHUR'));
});

test('imza zamanında geçerli olmayan sertifikayla e-Defter gönderilmez', async () => {
  const { depo } = await hazir();
  await assert.rejects(edefterGonder(depo, '2026-10', testMuhru(), gonderici, mm, new Date('2026-11-30T09:00:00Z'), onay), hata('MUHUR'));
  const r = await edefterGonder(depo, '2026-10', testMuhru(), gonderici, mm, gecerliZaman, onay);
  assert.equal(r.durum, 'berat-alindi');
});

test('bozuk imza yapısı TypeError değil hata listesi döndürür', async () => {
  const gib = gibOrnegi('1234567808-201804-YB-000000.xml');
  for (const sil of [/<ds:CanonicalizationMethod[^>]*\/>/, /<ds:SignatureMethod[^>]*\/>/, /<ds:DigestMethod[^>]*\/>/]) {
    const bozuk = gib.replace(sil, '');
    assert.notEqual(bozuk, gib);
    const r = imzaDogrula(bozuk);
    assert.equal(r.gecerli, false);
    assert.ok(r.hatalar.length);
    assert.ok(beratDogrula(bozuk).length);
  }
  const bilgisiz = gib.replace(/<ds:SignedInfo[\s\S]*?<\/ds:SignedInfo>/, '');
  assert.ok(beratDogrula(bilgisiz).length);
  // Kendi imzaladığımız defterde de
  const { depo } = await hazir();
  const y = xbrlGlUret(depo, '2026-10', 'Y', gecerliZaman, yaz);
  const iy = await xadesImzala(y.xml, testMuhru(), gecerliZaman);
  assert.equal(imzaDogrula(iy.replace(/<ds:CanonicalizationMethod[^>]*\/>/, '')).gecerli, false);
});
