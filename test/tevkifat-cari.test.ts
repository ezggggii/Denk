import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { cariAc, cariGuncelle, cariOku } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';

// Cariye bağlı varsayılan kısmi tevkifat (hizmet: fatura.tevkifat). Tutarlar elle hesaplandı; 2026 fatura sınırı 12.000 TL (VUK GT 588).
const kalem = (birimFiyat: bigint, ek: Record<string, unknown> = {}) => ({ aciklama: 'Ofis temizliği', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...ek });

ornek(['fatura.tevkifat', 'tevkifat', 'TEVKIFAT_ORANLARI', 'KDVK-9'], 'varsayılan temizlik (9/10) kaleme kendiliğinden gelir: 20.000 TL + %20 KDV 4.000 → tevkifat 3.600, ödenecek 20.400', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Plaza Yönetimi A.Ş.', vergiNo: '9876543217', tevkifatIsTuru: 'temizlik' }, mert, simdi);
  const r = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(2_000_000n)] }, mert, simdi);
  // KDV = 20.000 × %20 = 4.000,00; tevkifat = 4.000 × 9/10 = 3.600,00; ödenecek = 20.000 + 4.000 − 3.600 = 20.400,00
  assert.equal(r.fatura.kalemler[0]!.tevkifatIsTuru, 'temizlik');
  assert.deepEqual([r.fatura.toplam.kdv, r.fatura.toplam.tevkifat, r.fatura.toplam.odenecek], [400_000n, 360_000n, 2_040_000n]);
  assert.ok(r.uyarilar.some(u => /varsayılan tevkifatı uygulandı/.test(u)));
});

test('kalemde değiştirilebilir ve kaldırılabilir; KDV %0 kaleme gelmez', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Plaza Yönetimi A.Ş.', vergiNo: '9876543217', tevkifatIsTuru: 'temizlik' }, mert, simdi);
  // Yemek (5/10): 20.000 + 4.000 KDV → tevkifat 2.000, ödenecek 22.000
  const y = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(2_000_000n, { aciklama: 'Yemek', tevkifatIsTuru: 'yemek' })] }, mert, simdi);
  assert.deepEqual([y.fatura.toplam.tevkifat, y.fatura.toplam.odenecek], [200_000n, 2_200_000n]);
  // Boş seçim: tevkifat yok → ödenecek 24.000
  const b = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(2_000_000n, { tevkifatIsTuru: '' })] }, mert, simdi);
  assert.deepEqual([b.fatura.toplam.tevkifat, b.fatura.toplam.odenecek], [0n, 2_400_000n]);
  assert.equal(b.fatura.kalemler[0]!.tevkifatIsTuru, undefined);
  // İki kalem: %20'li temizlik (20.000) ve istisnalı %0 kalem (1.000): yalnız ilkine; tevkifat 3.600, ödenecek 20.000+4.000−3.600+1.000 = 21.400
  const k = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(2_000_000n), kalem(100_000n, { aciklama: 'İhraç kayıtlı', kdvOrani: 0n, istisnaKodu: '301' })] }, mert, simdi);
  assert.deepEqual(k.fatura.kalemler.map(x => x.tevkifatIsTuru), ['temizlik', undefined]);
  assert.deepEqual([k.fatura.toplam.tevkifat, k.fatura.toplam.odenecek], [360_000n, 2_140_000n]);
});

ornek(['fatura.tevkifat', 'VUK_TUTARLARI', 'fatura-siniri'], 'fatura sınırı altı kuralı aynen geçerli: KDV dahil 12.000 TL ve altında tevkifat yok', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Plaza Yönetimi A.Ş.', vergiNo: '9876543217', tevkifatIsTuru: 'temizlik' }, mert, simdi);
  // 10.000 + 2.000 KDV = 12.000,00 → sınırı aşmıyor (eşit), tevkifat 0, ödenecek 12.000
  const r = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(1_000_000n)] }, mert, simdi);
  assert.deepEqual([r.fatura.toplam.tevkifat, r.fatura.toplam.odenecek], [0n, 1_200_000n]);
  assert.ok(r.uyarilar.some(u => /sınırını aşmadığı için tevkifat uygulanmadı/.test(u)));
  // 10.000,01 + 2.000,00 KDV (10.000,01 × %20 = 2.000,002 → 2.000,00) = 12.000,01 → aşıyor: tevkifat 2.000,00 × 9/10 = 1.800,00
  const u = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(1_000_001n)] }, mert, simdi);
  assert.equal(u.fatura.toplam.tevkifat, 180_000n);
});

test('cari kartı: tabloda olmayan iş türü reddedilir, boşla kaldırılır; yapım ve vergi numarasız alıcı uyarısı', () => {
  const { depo, defter } = ortam();
  assert.throws(() => cariAc(depo, { tur: 'musteri', unvan: 'X', tevkifatIsTuru: 'uydurma' }, mert, simdi), hata('CARI'));
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Belediye İnşaat', tevkifatIsTuru: 'yapim' }, mert, simdi);
  // Yapım 4/10: 50.000 + 10.000 KDV → tevkifat 4.000, ödenecek 56.000
  const r = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(5_000_000n, { aciklama: 'Kaldırım yapımı' })] }, mert, simdi);
  assert.deepEqual([r.fatura.toplam.tevkifat, r.fatura.toplam.odenecek], [400_000n, 5_600_000n]);
  assert.ok(r.uyarilar.some(u => /5 milyon/.test(u)));
  assert.ok(r.uyarilar.some(u => /vergi numarası yok/.test(u)));
  cariGuncelle(depo, c.kod, { belirlenmisAlici: true }, mert, simdi);
  const r2 = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(5_000_000n, { aciklama: 'Kaldırım yapımı 2' })] }, mert, simdi);
  assert.ok(!r2.uyarilar.some(u => /5 milyon/.test(u)), 'belirlenmiş alıcıda yapım uyarısı yok');
  cariGuncelle(depo, c.kod, { tevkifatIsTuru: '' }, mert, simdi);
  assert.equal(cariOku(depo, c.kod)!.tevkifatIsTuru, undefined);
  const r3 = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', kalemler: [kalem(5_000_000n, { aciklama: 'Kaldırım yapımı 3' })] }, mert, simdi);
  assert.equal(r3.fatura.toplam.tevkifat, 0n);
});
