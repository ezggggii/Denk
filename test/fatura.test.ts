import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc, cariBakiyesi } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, faturaNoDenetle, alisFaturasiKaydet, faturaIptalEt, faturaOku, faturaIptali, faturaAyariYaz, alisAnahtari, type FaturaKalemi } from '../src/belge/fatura.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const kasiyer: Kullanici = { id: 'u3', ad: 'Ali', rol: 'calisan' };
const asistan: Kullanici = { id: 'ai', ad: 'Asistan', rol: 'asistan' };
const simdi = new Date('2026-11-30T09:00:00Z');
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;
const kalem = (birimFiyat: bigint, d: Partial<FaturaKalemi> = {}): FaturaKalemi => ({ aciklama: 'Defter', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...d });

function kur() {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => simdi);
  const bireysel = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const sirket = cariAc(depo, { tur: 'musteri-tedarikci', unvan: 'Yıldız Kafe Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const tedarikci = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  return { depo, defter, bireysel, sirket, tedarikci };
}

test('satış faturası: GİB numarası, alıcıya göre e-Fatura/e-Arşiv, KDV satır bazında, fiş dengede', () => {
  const { depo, defter, bireysel, sirket } = kur();
  const a = satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-02', kalemler: [
    kalem(4545n, { miktar: '3' }), // 3 × 45,45 = 136,35 + %20
    kalem(10000n, { aciklama: 'Kitap', kdvOrani: 10n, iskonto: '10' }), // 100 − %10 = 90 + %10
  ] }, kasiyer, simdi);
  assert.equal(a.fatura.no, 'DNA2026000000001');
  assert.equal(a.fatura.belgeTuru, 'e-arsiv');
  assert.deepEqual([a.fatura.toplam.matrah, a.fatura.toplam.kdv, a.fatura.toplam.odenecek], [22635n, 2727n + 900n, 22635n + 3627n]);
  const satirlar = a.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]);
  assert.deepEqual(satirlar, [['120.0001', 26262n, 0n], ['600', 0n, 22635n], ['391.20', 0n, 2727n], ['391.10', 0n, 900n]]);
  const b = satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-03', kalemler: [kalem(100000n)] }, kasiyer, simdi);
  assert.equal(b.fatura.no, 'DNF2026000000001');
  assert.equal(b.fatura.belgeTuru, 'e-fatura');
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-03', kalemler: [kalem(100n)] }, kasiyer, simdi).fatura.no, 'DNA2026000000002');
  assert.deepEqual(cariBakiyesi(defter.fisler(), bireysel).alacak, 26262n + 120n);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
});

test('satış faturası: hatalı fatura numara harcamaz; tarih sırası, ileri tarih, oran ve istisna kontrolü', () => {
  const { depo, defter, bireysel, tedarikci } = kur();
  const kes = (d: object, kim = kasiyer) => satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-10', kalemler: [kalem(1000n)], ...d } as any, kim, simdi);
  assert.throws(() => kes({ kalemler: [kalem(1000n, { kdvOrani: 18n })] }), hata('KDV_ORANI'));
  assert.throws(() => kes({ kalemler: [kalem(1000n, { kdvOrani: 0n })] }), hata('ISTISNA'));
  assert.throws(() => kes({ kalemler: [kalem(1000n, { miktar: '1,5' })] }), hata('KALEM'));
  assert.throws(() => kes({ kalemler: [kalem(1000n, { iskonto: '100' })] }), hata('KALEM'));
  assert.throws(() => kes({ kalemler: [] }), hata('KALEM'));
  assert.throws(() => kes({ tarih: '2026-12-01' }), hata('TARIH'));
  assert.throws(() => kes({ cariKodu: tedarikci.kod }), hata('CARI_TUR'));
  assert.throws(() => kes({}, asistan), hata('YETKI'));
  assert.equal(depo.seriSon('fatura-DNA-2026'), 0, 'reddedilen faturalar numara harcamadı');
  assert.equal(kes({ kalemler: [kalem(1000n, { kdvOrani: 0n, istisnaKodu: '301', hesap: '601' })] }).fatura.no, 'DNA2026000000001');
  assert.throws(() => kes({ tarih: '2026-11-09' }), hata('TARIH_SIRASI'));
  assert.equal(depo.seriSon('fatura-DNA-2026'), 1);
});

test('satış faturası: 7 günü geçen teslimde uyarı verir ama satışı kayıt dışı bırakmaz', () => {
  const { depo, defter, bireysel } = kur();
  const r = satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-20', teslimTarihi: '2026-11-10', kalemler: [kalem(1000n)] }, kasiyer, simdi);
  assert.match(r.uyarilar.join(), /10 gün sonra.*VUK 231\/5/);
  const z = satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-20', teslimTarihi: '2026-11-15', kalemler: [kalem(1000n)] }, kasiyer, simdi);
  assert.ok(!z.uyarilar.some(u => /231/.test(u)));
});

test('tevkifat: satışta 120 ve 391 azalır; alışta 191 tam, tevkif edilen 360\'a; sınır altında uygulanmaz', () => {
  const { depo, defter, sirket } = kur();
  const temizlik = kalem(2_000_000n, { aciklama: 'Temizlik hizmeti', tevkifatIsTuru: 'temizlik', hesap: '600' }); // 20.000 TL + %20
  const s = satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-04', kalemler: [temizlik] }, mert, simdi);
  assert.equal(s.fatura.toplam.tevkifat, 360_000n); // 4.000 × 9/10
  assert.deepEqual(s.fis.satirlar.map(x => [x.hesap, x.borc, x.alacak]), [['120.0002', 2_040_000n, 0n], ['600', 0n, 2_000_000n], ['391.20', 0n, 40_000n]]);
  const a = alisFaturasiKaydet(depo, defter, { no: 'TMZ2026000000077', cariKodu: sirket.kod, tarih: '2026-11-05', kalemler: [{ ...temizlik, hesap: '770' }] }, mert, simdi);
  assert.deepEqual(a.fis.satirlar.map(x => [x.hesap, x.borc, x.alacak]), [['770', 2_000_000n, 0n], ['191.20', 400_000n, 0n], ['320.0001', 0n, 2_040_000n], ['360', 0n, 360_000n]]);
  const kucuk = satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-06', kalemler: [kalem(500_000n, { tevkifatIsTuru: 'temizlik' })] }, mert, simdi);
  assert.equal(kucuk.fatura.toplam.tevkifat, 0n);
  assert.match(kucuk.uyarilar.join(), /sınırını aşmadığı için tevkifat uygulanmadı/);
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-06', kalemler: [kalem(1n, { tevkifatIsTuru: 'yok' })] }, mert, simdi), hata('TEVKIFAT'));
});

test('alış faturası: mükerrer kayıt engeli, gider hesabı zorunlu, KDV indirim süresi', () => {
  const { depo, defter, tedarikci, bireysel } = kur();
  const g = { no: 'KGT2026000000123', cariKodu: tedarikci.kod, tarih: '2026-11-01', kalemler: [kalem(50_000n, { hesap: '153', miktar: '2.5', birim: 'KGM' })] };
  const r = alisFaturasiKaydet(depo, defter, g, kasiyer, simdi);
  assert.equal(r.fatura.toplam.matrah, 125_000n);
  assert.throws(() => alisFaturasiKaydet(depo, defter, g, kasiyer, simdi), hata('MUKERRER'));
  assert.throws(() => alisFaturasiKaydet(depo, defter, { ...g, no: 'X1', kalemler: [kalem(1n)] }, kasiyer, simdi), hata('HESAP'));
  assert.throws(() => alisFaturasiKaydet(depo, defter, { ...g, no: 'X2', cariKodu: bireysel.kod }, kasiyer, simdi), hata('CARI_TUR'));
  assert.throws(() => alisFaturasiKaydet(depo, defter, { ...g, no: 'X3', tarih: '2026-01-05' }, kasiyer, new Date('2028-01-15')), hata('KDV_SURESI'));
  assert.throws(() => alisFaturasiKaydet(depo, defter, { ...g, no: 'X4', tarih: '2024-12-30' }, kasiyer, simdi), hata('KDV_SURESI'), '2024 faturasının indirim hakkı 2025 sonunda bitti');
  assert.equal(faturaOku(depo, alisAnahtari(r.fatura))?.yevmiyeNo, r.fis.yevmiyeNo);
});

test('dövizli fatura: tutar dövizde, TL kurla; toplamın TL\'si toplam × kur, fiş dengede', () => {
  const { depo, defter, sirket } = kur();
  const kalemler = [1n, 2n, 3n, 4n, 5n, 6n, 7n].map(i => kalem(333n * i + 1n, { aciklama: `Ürün ${i}`, kdvOrani: 0n, istisnaKodu: '301', hesap: '601' }));
  const r = satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-30', paraBirimi: 'EUR', kur: { kur: '36.5012', kaynak: 'TCMB 2026/230 (2026-11-27) doviz-alis' }, kalemler }, mert, simdi);
  const cariSatir = r.fis.satirlar[0]!;
  assert.equal(cariSatir.doviz?.birim, 'EUR');
  assert.equal(cariSatir.doviz?.tutar, r.fatura.toplam.odenecek);
  assert.equal(cariSatir.borc, r.fatura.toplam.odenecekTL);
  assert.equal(r.fis.satirlar.slice(1).reduce((a, s) => a + s.alacak, 0n), cariSatir.borc);
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: sirket.kod, tarih: '2026-11-30', paraBirimi: 'EUR', kalemler }, mert, simdi), hata('DOVIZ'));
  assert.equal(defter.dogrula(), null);
});

test('iptal: ters kayıtla, numara yeniden kullanılmaz; kesinleşmiş fatura veritabanında değiştirilemez', () => {
  const { depo, defter, bireysel } = kur();
  faturaAyariYaz(depo, { eFaturaSeri: 'ABC', eArsivSeri: 'ABD' });
  assert.throws(() => faturaAyariYaz(depo, { eFaturaSeri: 'AB', eArsivSeri: 'ABD' }), hata('SERI'));
  const r = satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-10', kalemler: [kalem(1000n)] }, kasiyer, simdi);
  assert.equal(r.fatura.no, 'ABD2026000000001');
  assert.throws(() => faturaIptalEt(depo, defter, r.fatura.no, '2026-11-11', 'Yanlış alıcı', kasiyer), hata('YETKI'));
  const ip = faturaIptalEt(depo, defter, r.fatura.no, '2026-11-11', 'Yanlış alıcı', mert);
  assert.equal(faturaIptali(depo, r.fatura.no)?.yevmiyeNo, ip.yevmiyeNo);
  assert.throws(() => faturaIptalEt(depo, defter, r.fatura.no, '2026-11-11', 'tekrar', mert), hata('ZATEN_IPTAL'));
  assert.deepEqual(cariBakiyesi(defter.fisler(), bireysel).alacak, 0n);
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: bireysel.kod, tarih: '2026-11-12', kalemler: [kalem(1000n)] }, kasiyer, simdi).fatura.no, 'ABD2026000000002');
  assert.throws(() => depo.db.exec("UPDATE kart SET veri = '{}' WHERE tur = 'fatura'"), /değiştirilemez/);
  assert.throws(() => depo.db.exec("DELETE FROM kart WHERE tur = 'fatura'"), /silinemez/);
  assert.throws(() => depo.kartYaz('fatura', r.fatura.no, {}), /değiştirilemez/);
});

test('fatura numarası: öneri, elle numara, tekrar ve boşluk denetimi (kullanıcı kararı 24 Ara)', () => {
  const { depo, defter, bireysel } = kur(); const kim = mert, cari = bireysel.kod, simdiN = simdi;
  const oneri = faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-10' });
  assert.equal(oneri.no, 'DNA2026000000001'); assert.equal(oneri.belgeTuru, 'e-arsiv'); assert.equal(oneri.uyarilar.length, 0);
  const k1 = [{ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 20n }];
  // Önerilen numarayla kesilir.
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: cari, tarih: '2026-11-10', no: 'DNA2026000000001', kalemler: k1 }, kim, simdiN).fatura.no, 'DNA2026000000001');
  // Biçim, yıl ve tekrar hataları.
  assert.match(faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-10', no: 'ABC123' }).hata!, /16 karakter/);
  assert.match(faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-10', no: 'DNA2025000000005' }).hata!, /yıl/);
  assert.match(faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-10', no: 'dna2026000000001' }).hata!, /zaten/);
  assert.throws(() => satisFaturasiKes(depo, defter, { cariKodu: cari, tarih: '2026-11-10', no: 'DNA2026000000001', kalemler: k1 }, kim, simdiN), /zaten/);
  // Kullanılmış seride atlama ve geri gitme engellenir.
  assert.match(faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-11', no: 'DNA2026000000005' }).hata!, /atlanamaz/);
  assert.equal(faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-11', no: 'DNA2026000000002' }).hata, undefined, 'sıradaki numara geçer');
  // Yeni seri önceki programın devamından başlatılabilir (uyarıyla); sonra o seriden devam eder.
  const yeni = faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-11', no: 'ESK2026000000146' });
  assert.equal(yeni.hata, undefined); assert.ok(yeni.uyarilar.some(u => /146 numarasından başlayacak/.test(u)));
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: cari, tarih: '2026-11-11', no: 'ESK2026000000146', kalemler: k1 }, kim, simdiN).fatura.no, 'ESK2026000000146');
  assert.match(faturaNoDenetle(depo, { cariKodu: cari, tarih: '2026-11-11', no: 'ESK2026000000149' }).hata!, /ESK2026000000147/);
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: cari, tarih: '2026-11-12', seri: 'ESK', kalemler: k1 }, kim, simdiN).fatura.no, 'ESK2026000000147');
  // Numarasız kesim otomatik sıradakini alır.
  assert.equal(satisFaturasiKes(depo, defter, { cariKodu: cari, tarih: '2026-11-12', kalemler: k1 }, kim, simdiN).fatura.no, 'DNA2026000000002');
});
