import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet, type FaturaKalemi } from '../src/belge/fatura.ts';
import { kdvBeyani } from '../src/vergi/kdv.ts';
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';
import { kdvOraniGecerliMi } from '../src/cekirdek/kurallar.ts';

const kalem = (birimFiyat: bigint, d: Partial<FaturaKalemi> = {}): FaturaKalemi => ({ aciklama: 'Kalem', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...d });
function kur() {
  const o = ortam();
  const musteri = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const tedarikci = cariAc(o.depo, { tur: 'tedarikci', unvan: 'Yapı A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  return { ...o, musteri, tedarikci };
}

ornek(['KDV_ORANLARI', 'KDVK-28', 'kdv-oranlari', 'kdv-gut-degisiklik', 'fatura.satis', 'UBL-TR'], 'satış faturası: iskontolu ve ondalık miktarlı kalemde satır bazında KDV ve yuvarlama', () => {
  const { depo, defter, musteri } = kur();
  const r = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-03-05', kalemler: [
    // 3 × 333,33 = 999,99; %10 iskonto 99,999 → 100,00; matrah 899,99; KDV %20 = 179,998 → 180,00
    kalem(33_333n, { miktar: '3', iskonto: '10' }),
    // 1,5 kg × 120,50 = 180,75; KDV %1 = 1,8075 → 1,81
    kalem(12_050n, { miktar: '1.5', birim: 'KGM', kdvOrani: 1n }),
  ] }, mert, simdi);
  assert.deepEqual(r.fatura.kalemler.map(k => [k.matrah, k.kdv]), [[89_999n, 18_000n], [18_075n, 181n]]);
  // Toplam matrah 1.080,74; KDV 181,81; ödenecek 1.262,55
  assert.deepEqual([r.fatura.toplam.matrah, r.fatura.toplam.kdv, r.fatura.toplam.odenecek], [108_074n, 18_181n, 126_255n]);
  const b = kdvBeyani(depo, '2026-03');
  assert.deepEqual(b.hesaplanan.map(x => [x.oran, x.matrah, x.kdv]), [[1n, 18_075n, 181n], [20n, 89_999n, 18_000n]]);
  // %18 ve %8, 10.07.2023'ten beri geçerli değil; %20, 10.07.2023 öncesinde geçerli değil (o dönemde %1, %8, %18)
  assert.equal(kdvOraniGecerliMi('2026-03-05', 18n), false);
  assert.equal(kdvOraniGecerliMi('2026-03-05', 10n), true);
  assert.equal(kdvOraniGecerliMi('2023-07-09', 20n), false);
  assert.equal(kdvOraniGecerliMi('2023-07-09', 18n), true);
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-03-06', kalemler: [kalem(1000n, { kdvOrani: 8n })] }, mert, simdi), hata('KDV_ORANI'));
});

ornek(['TEVKIFAT_ORANLARI', 'KDVK-9', 'KDV-GUT', 'tevkifat', 'fatura.tevkifat', 'VUK_TUTARLARI', 'fatura-siniri'], 'satışta kısmi tevkifat: temizlik 9/10, KDV dahil 12.000 TL sınırı (sınır dahil uygulanmaz)', () => {
  const { depo, defter, musteri } = kur();
  // Temizlik 20.000 + KDV 4.000 = 24.000 > 12.000 → tevkifat 4.000 × 9/10 = 3.600; alıcı 20.400 öder; satıcı 400 KDV beyan eder
  const r = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-04-02', kalemler: [kalem(2_000_000n, { tevkifatIsTuru: 'temizlik' })] }, mert, simdi);
  assert.deepEqual([r.fatura.toplam.kdv, r.fatura.toplam.tevkifat, r.fatura.toplam.odenecek], [400_000n, 360_000n, 2_040_000n]);
  assert.equal(r.fis.satirlar.find(s => s.hesap === '391.20')!.alacak, 40_000n);
  // 10.000 + 2.000 = 12.000, sınırı aşmıyor → tevkifat yok
  const s = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-04-03', kalemler: [kalem(1_000_000n, { tevkifatIsTuru: 'temizlik' })] }, mert, simdi);
  assert.equal(s.fatura.toplam.tevkifat, 0n);
  assert.ok(s.uyarilar.some(u => u.includes('tevkifat uygulanmadı')));
  // 10.000,01 + 2.000,00 = 12.000,01 → aşıyor; yapım işi 4/10: 2.000 × 4/10 = 800
  const y = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-04-04', kalemler: [kalem(1_000_001n, { tevkifatIsTuru: 'yapim' })] }, mert, simdi);
  assert.equal(y.fatura.toplam.tevkifat, 80_000n);
  const b = kdvBeyani(depo, '2026-04');
  assert.deepEqual(b.tevkifatli.map(t => [t.isTuru, t.pay, t.matrah, t.kdv, t.tevkifat]).sort(), [['temizlik', 9, 2_000_000n, 400_000n, 360_000n], ['yapim', 4, 1_000_001n, 200_000n, 80_000n]]);
});

ornek(['TEVKIFAT_ORANLARI', 'KDVK-9', 'tevkifat', 'fatura.alis', 'vergi.kdv', 'KDVK-29-34'], 'alışta tevkifat: 191 tam KDV, tevkif edilen 360 (2 No.lu KDV), satıcıya KDV dahil eksik ödeme', () => {
  const { depo, defter, tedarikci } = kur();
  // Yapım işi 50.000 + KDV 10.000; tevkifat 4/10 = 4.000; satıcıya 56.000
  const r = alisFaturasiKaydet(depo, defter, { no: 'YP-1', cariKodu: tedarikci.kod, tarih: '2026-05-10', kalemler: [kalem(5_000_000n, { hesap: '770', tevkifatIsTuru: 'yapim' })] }, mert, simdi);
  assert.equal(r.fis.satirlar.find(s => s.hesap === '191.20')!.borc, 1_000_000n);
  assert.equal(r.fis.satirlar.find(s => s.hesap === '360')!.alacak, 400_000n);
  assert.equal(r.fatura.toplam.odenecek, 5_600_000n);
  const b = kdvBeyani(depo, '2026-05');
  assert.equal(b.indirilecekToplam, 1_000_000n);
  assert.equal(b.ikiNoluKdv, 400_000n);
  // 2 No.lu KDV 4.000 ödenir, indirilecek 10.000 → bu ay 10.000 devreden (hesaplanan KDV yok)
  assert.equal(b.sonrakiDevreden, 1_000_000n);
  assert.equal(hesapBakiyesi(defter.fisler(), '320', '2026-05-31'), -5_600_000n);
});

ornek(['KDV_INDIRIM_SURESI', 'KDVK-29-34', 'kdv-indirim-suresi', 'fatura.alis'], 'KDV indirim süresi: fatura yılını izleyen yılın sonuna kadar', () => {
  const { depo, defter, tedarikci } = kur();
  // Bugün 30.11.2026. 2025 tarihli fatura: hak 2026 sonuna kadar → kaydedilir. 2024 tarihli: hak 2025 sonunda bitti → reddedilir.
  alisFaturasiKaydet(depo, defter, { no: 'E-2025', cariKodu: tedarikci.kod, tarih: '2025-12-31', kalemler: [kalem(100_000n, { hesap: '770' })] }, mert, simdi);
  assert.throws(() => alisFaturasiKaydet(depo, defter, { no: 'E-2024', cariKodu: tedarikci.kod, tarih: '2024-12-31', kalemler: [kalem(100_000n, { hesap: '770' })] }, mert, simdi), hata('KDV_SURESI'));
  // 1.1.2027'de 2025 faturasının hakkı da bitmiştir
  assert.throws(() => alisFaturasiKaydet(depo, defter, { no: 'E-2025b', cariKodu: tedarikci.kod, tarih: '2025-06-30', kalemler: [kalem(100_000n, { hesap: '770' })] }, mert, new Date('2027-01-01T09:00:00Z')), hata('KDV_SURESI'));
  void mm;
});

ornek(['FATURA_SURESI', 'VUK-231-5', 'fatura-7-gun'], 'fatura 7 gün: teslim günü sayılmaz, 7. gün son gün, 8. günde uyarı', () => {
  const { depo, defter, musteri } = kur();
  // Teslim 01.03 → son gün 08.03
  const a = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-03-08', teslimTarihi: '2026-03-01', kalemler: [kalem(100_000n)] }, mert, simdi);
  assert.ok(!a.uyarilar.some(u => u.includes('VUK 231/5')));
  const b = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-03-09', teslimTarihi: '2026-03-01', kalemler: [kalem(100_000n)] }, mert, simdi);
  assert.ok(b.uyarilar.some(u => u.includes('8 gün') && u.includes('VUK 231/5')));
});

ornek(['VUK_TUTARLARI', 'TEVKIFAT_ORANLARI', 'VUK-GT-588', 'defter.kural-motoru'], 'geçmiş yıl faturası o yılın sınırıyla: Aralık 2025 alışında 9.900 TL tevkifat sınırı', () => {
  const { depo, defter, tedarikci } = kur();
  // Ocak 2026'da girilen 20.12.2025 tarihli temizlik faturası: 9.000 + 1.800 = 10.800 TL; 2025 sınırı 9.900'ü aşıyor → 1.800 × 9/10 = 1.620
  // (2026 sınırı 12.000 kullanılsaydı tevkifat çıkmazdı.)
  const r = alisFaturasiKaydet(depo, defter, { no: 'TM-25', cariKodu: tedarikci.kod, tarih: '2025-12-20', kalemler: [kalem(900_000n, { hesap: '770', tevkifatIsTuru: 'temizlik' })] }, mert, new Date('2026-01-15T09:00:00Z'));
  assert.equal(r.fatura.toplam.tevkifat, 162_000n);
});
