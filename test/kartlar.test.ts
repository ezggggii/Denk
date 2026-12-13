import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, dovizTL, type Kullanici } from '../src/cekirdek/defter.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { SqliteDepo, BellekKartDepo, type TamDepo } from '../src/depo/sqlite.ts';
import { vknGecerli, tcknGecerli, ibanGecerli, vergiKimligi, ibanBicimle, ibanBankaKodu } from '../src/kartlar/kimlik.ts';
import { firmaKaydet, firmaOku, firmaHatalari, defterTuruUyarisi, type Firma } from '../src/kartlar/firma.ts';
import { cariAc, cariGuncelle, cariPasifeAl, cariBakiyesi, cariEkstresi, cariler } from '../src/kartlar/cari.ts';
import { nakitHesapAc, nakitHareketiKaydet, nakitBakiyesi } from '../src/kartlar/nakit.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const selin: Kullanici = { id: 'u2', ad: 'Selin Kaya', rol: 'mali-musavir' };
const kasiyer: Kullanici = { id: 'u3', ad: 'Ali', rol: 'calisan' };
const okur: Kullanici = { id: 'u4', ad: 'Can', rol: 'salt-okunur' };
const saat = () => new Date('2026-11-30T09:00:00Z');
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;
const IBAN_A = 'TR20 0006 2000 0000 0000 0012 34';
const IBAN_B = 'TR230001000000000000005678';

const firmaGirdisi: Omit<Firma, 'kimlikTuru'> = {
  vergiNo: '1234567890', unvan: 'Aydın Kırtasiye Ltd. Şti.', vergiDairesi: 'Kadıköy', hukukiYapi: 'limited',
  faaliyet: 'alim-satim', defterTuru: 'bilanco', nace: '47.62.01', eFatura: true, eArsiv: true, eDefter: true, eIrsaliye: false,
  subeler: [{ kod: 'MRK', ad: 'Merkez' }],
};

ornek(['vergi-kimligi'], 'kimlik: VKN, TCKN ve IBAN kontrol haneleri', () => {
  assert.ok(vknGecerli('1234567890'));
  assert.ok(vknGecerli('0000000019'));
  assert.ok(!vknGecerli('1234567891'));
  assert.ok(!vknGecerli('123456789'));
  assert.ok(!vknGecerli('12345678a0'));
  assert.ok(tcknGecerli('10000000146'));
  assert.ok(!tcknGecerli('10000000147'));
  assert.ok(!tcknGecerli('01000000146'), 'ilk hane sıfır olamaz');
  assert.equal(vergiKimligi('123 456 7890'), 'vkn');
  assert.equal(vergiKimligi('10000000146'), 'tckn');
  assert.equal(vergiKimligi('11111111111'), null);
  assert.ok(ibanGecerli('TR33 0006 1005 1978 6457 8413 26'));
  assert.ok(ibanGecerli(IBAN_A) && ibanGecerli(IBAN_B));
  assert.ok(!ibanGecerli('TR33 0006 1005 1978 6457 8413 27'));
  assert.ok(!ibanGecerli('TR33 0006 1105 1978 6457 8413 26'), 'rezerv hane 0 olmalı');
  assert.ok(ibanGecerli('DE89 3704 0044 0532 0130 00'), 'yabancı IBAN da kontrol edilir');
  assert.equal(ibanBankaKodu(IBAN_A), '00062');
  assert.equal(ibanBicimle('TR330006100519786457841326'), 'TR33 0006 1005 1978 6457 8413 26');
});

test('firma: yasal tutarlılık kuralları', () => {
  assert.deepEqual(firmaHatalari(firmaGirdisi), []);
  const h = (d: Partial<Firma>) => firmaHatalari({ ...firmaGirdisi, ...d }).join(' | ');
  assert.match(h({ defterTuru: 'isletme', eDefter: false }), /bilanço esasına/);
  assert.match(h({ vergiNo: '10000000146' }), /Şirketler T\.C\. kimlik/);
  assert.match(h({ vergiNo: '1234567891' }), /geçersiz/);
  assert.match(h({ nace: '4762' }), /NACE/);
  assert.match(h({ eFatura: false }), /e-Defter kullanan e-Fatura/);
  assert.match(h({ subeler: [{ kod: 'A', ad: 'a' }, { kod: 'A', ad: 'b' }] }), /Şube/);
  const sahis = { ...firmaGirdisi, vergiNo: '10000000146', hukukiYapi: 'sahis' as const, defterTuru: 'isletme' as const, eDefter: false };
  assert.deepEqual(firmaHatalari(sahis), []);
  assert.match(firmaHatalari({ ...sahis, eDefter: true }).join(), /e-Defter bilanço/);
  assert.match(firmaHatalari({ ...sahis, defterTuru: 'serbest-meslek' }).join(), /VUK 210/);
});

test('firma: kayıt yetkisi, hatalı kart yazılmaz, değişiklik denetim izine geçer', () => {
  const depo = new SqliteDepo(':memory:');
  assert.throws(() => firmaKaydet(depo, firmaGirdisi, kasiyer), hata('YETKI'));
  assert.throws(() => firmaKaydet(depo, { ...firmaGirdisi, vergiNo: '1' }, mert), hata('FIRMA'));
  assert.equal(firmaOku(depo), undefined);
  firmaKaydet(depo, firmaGirdisi, mert, saat());
  firmaKaydet(depo, { ...firmaGirdisi, nace: '47.61.01' }, selin, saat());
  assert.equal(firmaOku(depo)?.kimlikTuru, 'vkn');
  const d = depo.denetimKayitlari();
  assert.deepEqual(d.map(x => x.ayrinti), ['ilk kayıt', 'nace']);
});

test('firma: bilanço sınırı ve sınıf değiştirme (VUK 177, 179, 180), doğrulanmamış sınırda tahmin yok', () => {
  const isletme = { hukukiYapi: 'sahis' as const, faaliyet: 'alim-satim' as const, defterTuru: 'isletme' as const };
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 100_000_000n, satis: 200_000_000n }).durum, 'uygun');
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 230_000_000n, satis: 200_000_000n }).durum, 'yaklasiyor');
  // %20'den fazla aşma: tek yıl yeter
  const asti = defterTuruUyarisi(isletme, { yil: 2026, alis: 100_000_000n, satis: 420_000_001n });
  assert.equal(asti.durum, 'gecis-gerekli');
  assert.match(asti.mesaj, /2027 başından/);
  // %20'ye kadar aşma: önceki yıl bilinmiyorsa tahmin yok, önceki yıl aşılmadıysa izlenir, iki yıl üst üste ise geçiş
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 100_000_000n, satis: 350_000_001n }).durum, 'dogrulanamadi');
  assert.equal(defterTuruUyarisi(isletme, { yil: 2026, alis: 100_000_000n, satis: 350_000_001n }, [{ yil: 2025, alis: 1n, satis: 1n }]).durum, 'yaklasiyor');
  const iki = defterTuruUyarisi(isletme, { yil: 2026, alis: 100_000_000n, satis: 350_000_001n }, [{ yil: 2025, alis: 200_000_001n, satis: 1n }]);
  assert.equal(iki.durum, 'gecis-gerekli');
  assert.throws(() => defterTuruUyarisi(isletme, { yil: 2026, alis: 1n, satis: 1n }, [{ yil: 2024, alis: 1n, satis: 1n }]), (e: unknown) => e instanceof DefterHatasi && e.kod === 'HACIM');
  // Hizmet ve karma (karma sınırı alış sınırına eşit: 2.500.000 TL)
  assert.equal(defterTuruUyarisi({ ...isletme, faaliyet: 'hizmet' }, { yil: 2026, hizmetHasilati: 145_000_000n }).durum, 'gecis-gerekli');
  assert.equal(defterTuruUyarisi({ ...isletme, faaliyet: 'karma' }, { yil: 2026, hizmetHasilati: 50_000_000n, satis: 60_000_000n }).durum, 'gecis-gerekli'); // 5 × 500.000 + 600.000 = 3.100.000 TL, %124
  // Bilançodan dönüş hakkı: %80'in altı
  const bil = { ...isletme, defterTuru: 'bilanco' as const };
  assert.equal(defterTuruUyarisi(bil, { yil: 2026, alis: 100_000_000n, satis: 100_000_000n }).durum, 'donus-hakki');
  assert.equal(defterTuruUyarisi(bil, { yil: 2026, alis: 240_000_000n, satis: 100_000_000n }).durum, 'uygun');
  assert.equal(defterTuruUyarisi({ ...isletme, hukukiYapi: 'anonim' }, { yil: 2026 }).durum, 'gecis-gerekli');
  assert.equal(defterTuruUyarisi(isletme, { yil: 2024, alis: 1n, satis: 1n }).durum, 'dogrulanamadi', 'kural olmayan yılda tahmin yürütmez');
});

for (const [ad, yeni] of [['sqlite', () => new SqliteDepo(':memory:')], ['bellek', () => new BellekKartDepo()]] as const) {
  ornek(['cari.hesap', 'vergi-kimligi'], `cari (${ad}): otomatik alt hesap, tekrar engeli, bakiye ve ekstre defterden`, () => {
    const depo: TamDepo = yeni();
    const defter = new Defter(depo, saat);
    const musteri = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Kafe', vergiNo: '9876543217', vadeGun: 30 }, kasiyer, saat());
    const tedarikci = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, saat());
    const ikisi = cariAc(depo, { tur: 'musteri-tedarikci', unvan: 'Ayşe Demir', vergiNo: '10000000146', iban: IBAN_B }, mert, saat());
    assert.equal(musteri.kod, 'C00001');
    assert.equal(musteri.alacakHesabi, '120.0001');
    assert.equal(musteri.borcHesabi, undefined);
    assert.equal(tedarikci.borcHesabi, '320.0001');
    assert.deepEqual([ikisi.alacakHesabi, ikisi.borcHesabi], ['120.0002', '320.0002']);
    assert.equal(ikisi.kisiselVeri, true, 'gerçek kişi KVKK işaretli');
    assert.throws(() => cariAc(depo, { tur: 'musteri', unvan: 'Kopya', vergiNo: '987 654 3217' }, mert), hata('CARI_TEKRAR'));
    assert.throws(() => cariAc(depo, { tur: 'musteri', unvan: 'X', vergiNo: '1234' }, mert), hata('CARI'));
    assert.throws(() => cariAc(depo, { tur: 'musteri', unvan: 'X', eposta: 'yok' }, mert), hata('CARI'));
    assert.throws(() => cariAc(depo, { tur: 'musteri', unvan: 'X' }, okur), hata('YETKI'));
    assert.equal(depo.seriSon('cari'), 3, 'reddedilen cari numara harcamaz');

    defter.kaydet({ tarih: '2026-10-05', aciklama: 'Satış faturası', kaynakBelge: 'NZM2026000000010', satirlar: [
      { hesap: musteri.alacakHesabi!, borc: 120000n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 100000n }, { hesap: '391', borc: 0n, alacak: 20000n }] }, mert);
    defter.kaydet({ tarih: '2026-11-02', aciklama: 'Tahsilat', satirlar: [
      { hesap: '100', borc: 50000n, alacak: 0n }, { hesap: musteri.alacakHesabi!, borc: 0n, alacak: 50000n }] }, mert);
    defter.kaydet({ tarih: '2026-11-03', aciklama: 'Ayşe Demir\'den alış', satirlar: [
      { hesap: '153', borc: 30000n, alacak: 0n }, { hesap: ikisi.borcHesabi!, borc: 0n, alacak: 30000n }] }, mert);

    assert.deepEqual(cariBakiyesi(defter.fisler(), musteri), { alacak: 70000n, borc: 0n, net: 70000n });
    assert.deepEqual(cariBakiyesi(defter.fisler(), musteri, '2026-10-31'), { alacak: 120000n, borc: 0n, net: 120000n });
    assert.deepEqual(cariBakiyesi(defter.fisler(), ikisi), { alacak: 0n, borc: 30000n, net: -30000n });
    const e = cariEkstresi(defter.fisler(), musteri, '2026-11-01', '2026-11-30');
    assert.equal(e.devir, 120000n);
    assert.deepEqual(e.satirlar.map(s => s.bakiye), [70000n]);
    assert.equal(e.bakiye, 70000n);

    // Tür yalnız genişler; müşteri tedarikçi olunca 320 açılır.
    const g = cariGuncelle(depo, musteri.kod, { tur: 'musteri-tedarikci', telefon: '0216 000 00 00' }, mert, saat());
    assert.equal(g.borcHesabi, '320.0003');
    assert.throws(() => cariGuncelle(depo, musteri.kod, { tur: 'tedarikci' }, mert), hata('CARI_TUR'));
    assert.throws(() => cariGuncelle(depo, musteri.kod, { vergiNo: '4567890128' }, mert), hata('CARI_TEKRAR'));
    // Bakiyesi olan cari pasife alınamaz, bakiyesiz olan alınır; silme yok.
    assert.throws(() => cariPasifeAl(depo, musteri.kod, mert), hata('CARI_BAKIYE'));
    cariPasifeAl(depo, tedarikci.kod, mert, saat());
    assert.deepEqual(cariler(depo).map(c => c.kod), ['C00001', 'C00003']);
    assert.equal(cariler(depo, true).length, 3);
    assert.ok(depo.denetimKayitlari().some(d => d.islem === 'cari pasif'));
  });
}

ornek(['banka.hesap', 'kasa-alacak-bakiye', 'belge-numarasi'], 'kasa/banka: IBAN zorunlu, alt hesap otomatik, fiş serisi atlamaz, kasa eksiye düşmez', () => {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, saat);
  assert.throws(() => nakitHesapAc(depo, { tur: 'kasa', ad: 'Kasa' }, kasiyer), hata('YETKI'));
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Merkez kasa' }, mert, saat());
  assert.throws(() => nakitHesapAc(depo, { tur: 'banka', ad: 'Banka' }, mert), /IBAN zorunlu/);
  assert.throws(() => nakitHesapAc(depo, { tur: 'banka', ad: 'Banka', iban: 'TR200006200000000000001235' }, mert), /IBAN geçersiz/);
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'Vadesiz TL', iban: IBAN_A, banka: 'Örnek Bankası' }, mert, saat());
  assert.throws(() => nakitHesapAc(depo, { tur: 'banka', ad: 'Aynı', iban: IBAN_A }, mert), /zaten var/);
  assert.deepEqual([kasa.kod, kasa.hesap, banka.kod, banka.hesap, banka.bankaKodu], ['K01', '100.01', 'B01', '102.01', '00062']);

  const giris = (tutar: bigint, tarih = '2026-11-02') => nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih, yon: 'giris', karsiHesap: '600', tutar, aciklama: 'Peşin satış' }, kasiyer);
  const cikis = (tutar: bigint, tarih = '2026-11-03') => nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih, yon: 'cikis', karsiHesap: '770', tutar, aciklama: 'Kırtasiye gideri' }, kasiyer);
  assert.equal(giris(10000n).kaynakBelge, 'K01-2026-TAH-000001');
  assert.equal(giris(5000n).kaynakBelge, 'K01-2026-TAH-000002');
  assert.equal(cikis(12000n).kaynakBelge, 'K01-2026-TED-000001');
  assert.throws(() => cikis(3001n), hata('KASA_EKSI'));
  assert.throws(() => cikis(1n, '2026-11-01'), hata('KASA_EKSI'), 'geçmiş tarihli çıkış da kasayı eksiye düşüremez');
  defter.donemKilitle('2026-10', selin, 'Ekim kapandı');
  assert.throws(() => nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-10-30', yon: 'giris', karsiHesap: '600', tutar: 1n, aciklama: 'x' }, kasiyer), hata('KILITLI'));
  assert.equal(depo.seriSon('K01-2026-TED'), 1, 'reddedilen fiş numara harcamaz');
  assert.equal(depo.seriSon('K01-2026-TAH'), 2);
  assert.equal(cikis(3000n).kaynakBelge, 'K01-2026-TED-000002');
  assert.deepEqual(nakitBakiyesi(defter.fisler(), kasa), { tl: 0n });
  assert.throws(() => nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-04', yon: 'giris', karsiHesap: '100.01', tutar: 1n, aciklama: 'x' }, kasiyer), hata('KARSI'));
  assert.throws(() => nakitHareketiKaydet(depo, defter, { hesapKodu: banka.kod, tarih: '2026-11-04', yon: 'giris', karsiHesap: '600', tutar: 1n, aciklama: 'x' }, okur), hata('YETKI'));
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
  assert.equal(defter.dogrula(), null);
});

ornek(['banka.hesap', 'dovizli-islem'], 'kasa/banka: döviz hesabında her hareket döviz tutarı ve kurla, TL tutarı kurla tutmalı', () => {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, saat);
  const usd = nakitHesapAc(depo, { tur: 'banka', ad: 'Vadesiz USD', paraBirimi: 'usd', iban: IBAN_B }, selin, saat());
  assert.equal(usd.paraBirimi, 'USD');
  const doviz = { birim: 'USD', tutar: 100000n, kur: '34.5678' }; // 1.000,00 USD
  assert.equal(dovizTL(doviz), 3456780n);
  const temel = { hesapKodu: usd.kod, tarih: '2026-11-05', yon: 'giris' as const, karsiHesap: '120', aciklama: 'İhracat tahsilatı' };
  assert.throws(() => nakitHareketiKaydet(depo, defter, { ...temel, tutar: 3456780n }, mert), hata('DOVIZ'));
  assert.throws(() => nakitHareketiKaydet(depo, defter, { ...temel, tutar: 3456780n, doviz: { ...doviz, birim: 'EUR' } }, mert), hata('DOVIZ'));
  assert.throws(() => nakitHareketiKaydet(depo, defter, { ...temel, tutar: 3400000n, doviz }, mert), hata('DOVIZ'));
  nakitHareketiKaydet(depo, defter, { ...temel, tutar: 3456780n, doviz }, mert);
  assert.deepEqual(nakitBakiyesi(defter.fisler(), usd), { tl: 3456780n, doviz: 100000n });
  // Ters kayıt döviz bilgisini de ters çevirir; dosyadan okunan zincir sağlam.
  defter.tersKayit(1, '2026-11-06', 'Yanlış hesap', selin);
  assert.deepEqual(nakitBakiyesi(defter.fisler(), usd), { tl: 0n, doviz: 0n });
  assert.equal(defter.fisler()[1]!.satirlar[0]!.doviz?.kur, '34.5678');
  assert.equal(defter.dogrula(), null);
});
