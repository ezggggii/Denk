import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { posTanimla, posHesabaGecis } from '../src/banka/krediKarti.ts';
import { belgeEkle, belgeDuzelt, belgeOnayla } from '../src/belge/kuyruk.ts';
import { metindenOku } from '../src/belge/okuyucu.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';

// Z raporunda nakit/kart ayrımı (hizmet: belge.yukle): kartlı satış kasaya değil POS alacağına (108.xx) yazılır.
const IBAN = 'TR330006100519786457841326';
const Z_METNI = `LEZZET DURAĞI GIDA LTD. ŞTİ.
TARİH: 29.11.2026 SAAT 23:10
Z RAPORU  Z NO: 0042
KDV %10 *100,00
KDV %20 *100,00
TOPKDV *200,00
TOPLAM *1.700,00
NAKİT *500,00
KREDİ KARTI *1.200,00
İADE ADET 0`;

test('okuyucu Z raporunda nakit ve kart toplamını ayırır', () => {
  const o = metindenOku(Z_METNI);
  assert.equal(o.tur, 'z-raporu');
  assert.equal(o.toplam, 170_000n);
  assert.deepEqual(o.zOdeme, { nakit: 50_000n, kart: 120_000n });
});

test('Z raporu onayı: 1.200 kart POS alacağına, 500 nakit kasaya; banka geçişinde 108 kapanır', () => {
  const { depo, defter } = ortam();
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN }, mert, simdi);
  const b = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'z.jpg' }, simdi);
  const okunan = { tur: 'z-raporu' as const, no: 'Z-0042', tarih: '2026-11-29', kdvGruplari: [{ oran: 10n, matrah: 100_000n, kdv: 10_000n }, { oran: 20n, matrah: 50_000n, kdv: 10_000n }], toplam: 170_000n, guven: 90, zOdeme: { nakit: 50_000n, kart: 120_000n } };
  const z = belgeDuzelt(depo, b.id, okunan, mert);
  // POS yokken kartlı satış onaylanmaz (kasaya yazılıp kasa şişmesin)
  assert.throws(() => belgeOnayla(depo, defter, z.id, {}, mert, simdi), hata('ALAN'));
  const pos = posTanimla(depo, { ad: 'Banka POS', bankaHesabi: banka.kod, komisyonYuzde: '2', blokeGun: 1 }, mert);
  const r = belgeOnayla(depo, defter, z.id, {}, mert, simdi);
  // Borç: 108 1.200 + 100 500 = 1.700; alacak: 600 1.000 + 391.10 100 + 600 500 + 391.20 100 = 1.700
  assert.deepEqual(r.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [
    [pos.hesap, 120_000n, 0n], ['100', 50_000n, 0n], ['600', 0n, 100_000n], ['391.10', 0n, 10_000n], ['600', 0n, 50_000n], ['391.20', 0n, 10_000n]]);
  // Banka ertesi gün 1.200 − %2 (24) = 1.176 yatırır; POS alacağı sıfırlanır
  posHesabaGecis(depo, defter, { posKodu: pos.kod, tarih: '2026-11-30', brut: 120_000n }, mert);
  const t = bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31');
  assert.equal(t.dengede, true);
});

test('Z raporu: elle seçilen tahsil hesabı tamamını alır; nakit + kart toplamı tutmazsa uyarı', () => {
  const { depo, defter } = ortam();
  const b = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'z.jpg' }, simdi);
  const z = belgeDuzelt(depo, b.id, { tur: 'z-raporu', no: 'Z-7', tarih: '2026-11-29', kdvGruplari: [{ oran: 20n, matrah: 100_000n, kdv: 20_000n }], toplam: 120_000n, guven: 90, zOdeme: { nakit: 20_000n, kart: 90_000n } }, mert);
  const r = belgeOnayla(depo, defter, z.id, { karsiHesap: '100' }, mert, simdi);
  assert.deepEqual(r.fis.satirlar[0]!.hesap, '100');
  assert.equal(r.fis.satirlar[0]!.borc, 120_000n);
  // Tutmayan dağılım: POS varken 900 karta, kalan 300 kasaya; 200 + 900 ≠ 1.200 uyarısı
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'TL', iban: IBAN }, mert, simdi);
  posTanimla(depo, { ad: 'POS', bankaHesabi: banka.kod, komisyonYuzde: '2', blokeGun: 1 }, mert);
  const b2 = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'z2.jpg' }, simdi);
  const z2 = belgeDuzelt(depo, b2.id, { tur: 'z-raporu', no: 'Z-8', tarih: '2026-11-29', kdvGruplari: [{ oran: 20n, matrah: 100_000n, kdv: 20_000n }], toplam: 120_000n, guven: 90, zOdeme: { nakit: 20_000n, kart: 90_000n } }, mert);
  const r2 = belgeOnayla(depo, defter, z2.id, {}, mert, simdi);
  assert.deepEqual(r2.fis.satirlar.slice(0, 2).map(s => [s.hesap.slice(0, 3), s.borc]), [['108', 90_000n], ['100', 30_000n]]);
  assert.ok(r2.uyarilar.some(u => /toplamı/.test(u)));
});
