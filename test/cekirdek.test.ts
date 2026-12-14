import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { tlOku, tlYaz, oranla, kdvAyir } from '../src/cekirdek/para.ts';
import { anaHesap, ANA_HESAPLAR } from '../src/cekirdek/hesapPlani.ts';
import { Defter, BellekDepo, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { KuralTablosu, KDV_ORANLARI, VUK_TUTARLARI } from '../src/cekirdek/kurallar.ts';
import { satisFaturasiFisi, alisFaturasiFisi, faturaToplamlari } from '../src/cekirdek/belgeler.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const selin: Kullanici = { id: 'u2', ad: 'Selin Kaya', rol: 'mali-musavir' };
const asistan: Kullanici = { id: 'ai', ad: 'Asistan', rol: 'asistan' };
const okur: Kullanici = { id: 'u3', ad: 'Can', rol: 'salt-okunur' };
const sabitSaat = () => new Date('2026-11-29T00:00:00Z');
const yeniDefter = () => new Defter(new BellekDepo(), sabitSaat);
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

test('para: Türkçe tutar okuma ve yazma', () => {
  assert.equal(tlOku('1.269,50'), 126950n);
  assert.equal(tlOku('1269,5'), 126950n);
  assert.equal(tlOku('-30.000 ₺'), -3000000n);
  assert.equal(tlYaz(126950n), '1.269,50');
  assert.equal(tlYaz(-5n), '-0,05');
  assert.throws(() => tlOku('12,345'));
  assert.throws(() => tlOku('abc'));
});

test('para: yarım kuruş sıfırdan uzağa yuvarlanır, kayan nokta hatası yok', () => {
  assert.equal(oranla(1n, 1n, 2n), 1n); // 0,5 kuruş → 1
  assert.equal(oranla(-1n, 1n, 2n), -1n);
  assert.equal(oranla(454545n, 10n, 100n), 45455n); // 4.545,45 × %10 = 454,545 → 454,55
  assert.equal(oranla(10n, 7n, 10n), 7n);
  // 0,1 + 0,2 sorunu yok
  assert.equal(tlOku('0,10') + tlOku('0,20'), tlOku('0,30'));
});

test('para: KDV dahil tutardan ayırma toplamı bozmaz', () => {
  for (const dahil of [126950n, 1n, 99999n, 5000000n]) {
    for (const oran of [1n, 10n, 20n]) {
      const { matrah, kdv } = kdvAyir(dahil, oran);
      assert.equal(matrah + kdv, dahil);
    }
  }
});

ornek(['defter.hesap-plani', 'THP'], 'hesap planı: kodlar tekil ve alt hesaplar ana hesaba bağlanır', () => {
  assert.equal(new Set(ANA_HESAPLAR.map(h => h.kod)).size, ANA_HESAPLAR.length);
  assert.equal(anaHesap('770.01.003')?.ad, 'Genel Yönetim Giderleri');
  assert.equal(anaHesap('999'), undefined);
  assert.equal(anaHesap('77'), undefined);
});

ornek(['defter.yevmiye', 'cift-tarafli', 'VUK', 'TTK-64'], 'defter: dengeli fiş kaydedilir, yevmiye no sıralı', () => {
  const d = yeniDefter();
  const f1 = d.kaydet({ tarih: '2026-11-14', aciklama: 'Kira', satirlar: [
    { hesap: '770.01', borc: tlOku('30.000'), alacak: 0n },
    { hesap: '360', borc: 0n, alacak: tlOku('6.000') },
    { hesap: '102', borc: 0n, alacak: tlOku('24.000') },
  ] }, mert);
  const f2 = d.kaydet({ tarih: '2026-11-15', aciklama: 'Kasaya para', satirlar: [
    { hesap: '100', borc: 100n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 100n },
  ] }, mert);
  assert.equal(f1.yevmiyeNo, 1);
  assert.equal(f2.yevmiyeNo, 2);
  assert.equal(d.dogrula(), null);
  assert.equal(d.denetimKayitlari().length, 2);
});

ornek(['cift-tarafli', 'defter.hesap-plani', 'hesap-plani-cezasi', 'VUK-353'], 'defter: dengesiz, tek satırlı, bilinmeyen hesaplı veya hatalı fiş reddedilir', () => {
  const d = yeniDefter();
  assert.throws(() => d.kaydet({ tarih: '2026-11-14', aciklama: 'x', satirlar: [{ hesap: '100', borc: 100n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 99n }] }, mert), hata('DENGE'));
  assert.throws(() => d.kaydet({ tarih: '2026-11-14', aciklama: 'x', satirlar: [{ hesap: '100', borc: 100n, alacak: 0n }] }, mert), hata('SATIR'));
  assert.throws(() => d.kaydet({ tarih: '2026-11-14', aciklama: 'x', satirlar: [{ hesap: '999', borc: 1n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1n }] }, mert), hata('HESAP'));
  assert.throws(() => d.kaydet({ tarih: '2026-11-14', aciklama: 'x', satirlar: [{ hesap: '100', borc: 1n, alacak: 1n }, { hesap: '102', borc: 0n, alacak: 0n }] }, mert), hata('TARAF'));
  assert.throws(() => d.kaydet({ tarih: '2026-13-01', aciklama: 'x', satirlar: [{ hesap: '100', borc: 1n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1n }] }, mert), hata('TARIH'));
  assert.throws(() => d.kaydet({ tarih: '2026-11-14', aciklama: ' ', satirlar: [{ hesap: '100', borc: 1n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1n }] }, mert), hata('ACIKLAMA'));
  assert.equal(d.fisler().length, 0);
});

test('defter: asistan ve salt okunur kullanıcı fiş kaydedemez', () => {
  const d = yeniDefter();
  const g = { tarih: '2026-11-14', aciklama: 'x', satirlar: [{ hesap: '100', borc: 1n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1n }] };
  assert.throws(() => d.kaydet(g, asistan), hata('YETKI'));
  assert.throws(() => d.kaydet(g, okur), hata('YETKI'));
  // asistan önerisi bir kişi tarafından kaydedilir ve denetim izine güveniyle düşer
  d.kaydet({ ...g, asistanGuveni: 96 }, mert);
  assert.match(d.denetimKayitlari()[0].ayrinti, /güven %96/);
});

ornek(['defter.ters-kayit', 'kayit-degismezligi'], 'defter: ters kayıt fişi silmeden iptal eder, hesap bakiyelerinde sıfırlanır', () => {
  const d = yeniDefter();
  const f = d.kaydet({ tarih: '2026-11-20', aciklama: 'Yanlış hesap', satirlar: [{ hesap: '770', borc: 5000n, alacak: 0n }, { hesap: '100', borc: 0n, alacak: 5000n }] }, mert);
  assert.throws(() => d.tersKayit(f.yevmiyeNo, '2026-11-21', ' ', mert), hata('GEREKCE'));
  const t = d.tersKayit(f.yevmiyeNo, '2026-11-21', 'Hesap kodu yanlış', mert);
  assert.equal(t.tersKayitOlduguFis, 1);
  assert.equal(d.fisler()[0].iptalEdenFis, 2);
  assert.equal(d.fisler().length, 2);
  assert.throws(() => d.tersKayit(1, '2026-11-21', 'tekrar', mert), hata('ZATEN_IPTAL'));
  assert.throws(() => d.tersKayit(2, '2026-11-21', 'tersin tersi', mert), hata('TERSIN_TERSI'));
  const m = bakiyeleriCikar(d.fisler(), '2026-11-01', '2026-11-30');
  assert.ok(m.dengede);
  assert.ok(m.satirlar.every(s => s.borcBakiye === 0n && s.alacakBakiye === 0n));
});

ornek(['defter.donem-kilidi', 'donem-kilidi'], 'defter: kilitli döneme kayıt girilemez, yalnız mali müşavir gerekçeyle açar', () => {
  const d = yeniDefter();
  const g = { tarih: '2026-10-05', aciklama: 'Ekim kaydı', satirlar: [{ hesap: '100', borc: 1n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1n }] };
  assert.throws(() => d.donemKilitle('2026-10', mert, 'beyanname'), hata('YETKI'));
  d.donemKilitle('2026-10', selin, 'KDV beyannamesi verildi');
  assert.throws(() => d.kaydet(g, mert), hata('KILITLI'));
  assert.throws(() => d.donemAc('2026-10', mert, 'düzeltme'), hata('YETKI'));
  assert.throws(() => d.donemAc('2026-10', selin, ''), hata('GEREKCE'));
  d.donemAc('2026-10', selin, 'Düzeltme beyannamesi');
  d.kaydet(g, mert);
  assert.deepEqual(d.denetimKayitlari().map(k => k.islem), ['dönem kilidi', 'dönem açma', 'fiş kaydı']);
});

ornek(['defter.denetim-izi', 'VUK-MUK-257'], 'defter: sonradan oynanan fiş özet zincirinde yakalanır', () => {
  const d = yeniDefter();
  for (let i = 0; i < 3; i++) d.kaydet({ tarih: '2026-11-0' + (i + 1), aciklama: 'Satış ' + i, satirlar: [{ hesap: '100', borc: 1000n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 1000n }] }, mert);
  assert.equal(d.dogrula(), null);
  (d.fisler()[1].satirlar[0] as { borc: bigint }).borc = 999n; // veritabanında elle oynandı
  assert.equal(d.dogrula(), 2);
});

ornek(['defter.kural-motoru'], 'kurallar: tarihe göre geçerli kural, çakışma ve boşluk hatası', () => {
  assert.deepEqual(KDV_ORANLARI.gecerli('2026-11-29').deger, [1n, 10n, 20n]);
  assert.deepEqual(KDV_ORANLARI.gecerli('2020-01-01').deger, [1n, 8n, 18n]);
  assert.throws(() => KDV_ORANLARI.gecerli('2007-12-31'));
  assert.equal(VUK_TUTARLARI.gecerli('2026-06-01').deger.faturaSiniri, 1_200_000n);
  assert.throws(() => VUK_TUTARLARI.gecerli('2027-01-01'), /geçerli kural yok/);
  assert.throws(() => new KuralTablosu('x', [
    { baslangic: '2026-01-01', deger: 1, kaynak: 'a', dogrulandi: false },
    { baslangic: '2026-06-01', deger: 2, kaynak: 'b', dogrulandi: false },
  ]), /çakışıyor/);
});

test('belgeler: satış faturası karışık KDV ile dengeli fiş üretir', () => {
  const fat = { no: 'LDK2026000148', tarih: '2026-11-26', cariHesap: '120.0003', satirlar: [
    { aciklama: 'Catering', matrah: tlOku('48.000'), kdvOrani: 10n },
    { aciklama: 'İçecek', matrah: tlOku('1.234,57'), kdvOrani: 20n },
  ] };
  const t = faturaToplamlari(fat);
  assert.equal(t.kdv, tlOku('4.800') + tlOku('246,91'));
  const d = yeniDefter();
  const f = d.kaydet(satisFaturasiFisi(fat), mert);
  assert.equal(f.satirlar.length, 4);
  const m = bakiyeleriCikar(d.fisler(), '2026-11-01', '2026-11-30');
  assert.ok(m.dengede);
  assert.equal(m.satirlar.find(s => s.hesap === '120')?.borcBakiye, t.toplam);
  assert.equal(m.satirlar.find(s => s.hesap === '391')?.alacakBakiye, t.kdv);
});

test('belgeler: geçersiz KDV oranı (eski %18) reddedilir', () => {
  const fat = { no: 'X1', tarih: '2026-11-26', cariHesap: '120', satirlar: [{ aciklama: 'a', matrah: 100n, kdvOrani: 18n }] };
  assert.throws(() => satisFaturasiFisi(fat), hata('KDV_ORANI'));
});

test('belgeler + hesap bakiyeleri: alış ve satış sonrası bakiyeler dengede', () => {
  const d = yeniDefter();
  d.kaydet(alisFaturasiFisi({ no: 'MTR1', tarih: '2026-11-22', cariHesap: '320.0001', satirlar: [{ aciklama: 'Süt', matrah: tlOku('16.727,27'), kdvOrani: 1n }] }, '150'), mert);
  d.kaydet(satisFaturasiFisi({ no: 'S1', tarih: '2026-11-23', cariHesap: '120.0001', satirlar: [{ aciklama: 'Kahve', matrah: tlOku('4.545,45'), kdvOrani: 10n }] }), mert);
  const m = bakiyeleriCikar(d.fisler(), '2026-11-01', '2026-11-30');
  assert.ok(m.dengede);
  assert.equal(m.toplam.borc, m.toplam.alacak);
  const alt = bakiyeleriCikar(d.fisler(), '2026-11-01', '2026-11-30', 6);
  assert.ok(alt.satirlar.some(s => s.hesap === '191.01'));
});
