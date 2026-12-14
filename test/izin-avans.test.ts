import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, hata } from './yardim/ortam.ts';
import { personelEkle, personelGuncelle, bordroKaydet, bordroOnizle } from '../src/bordro/bordro.ts';
import { izinKaydet, izinSil, izinIsGunu, yillikIzinHakki, ayinIzinleri } from '../src/bordro/izin.ts';
import { avansVer, avanslar, avansKalani } from '../src/bordro/avans.ts';
import { muhsgkHazirla } from '../src/vergi/muhsgk.ts';

// İzin ve avans (4857 md. 53-56, 32; MUHSGK eksik gün kodları). Rakamlar elle hesaplandı; 2026 asgari brüt 33.030 TL.

function kur() {
  const o = ortam({ telefon: '0216 555 12 34', sgkSicil: '25123010101234560340155000' });
  const a = personelEkle(o.depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2020-03-01', brut: 4_000_000n }, mert);
  const b = personelEkle(o.depo, { ad: 'Ali Rıza Demir', tckn: '12345678950', giris: '2025-01-15', brut: 3_303_000n }, mert);
  personelGuncelle(o.depo, a.kod, { dogumTarihi: '1990-05-10', meslekKodu: '5223.08' }, mert);
  personelGuncelle(o.depo, b.kod, { dogumTarihi: '2008-02-01', meslekKodu: '9329.01', soyad: 'Demir' }, mert);
  return { ...o, a: { ...a, dogumTarihi: '1990-05-10' }, b: { ...b, dogumTarihi: '2008-02-01' } };
}

ornek(['YILLIK_IZIN', 'yillik-izin', 'IS-4857-53', 'bordro.izin-avans'], 'yıllık izin hakkı: kıdeme ve yaşa göre, iş günüyle kullanım', () => {
  const { depo, a, b } = kur();
  // Ayşe: giriş 01.03.2020. 1-5. hizmet yılları (2021-2025) 5 × 14 = 70; 6. yıl (01.03.2026) 20 → 90 gün. Yaş 35, alt sınır yok.
  const h = yillikIzinHakki(depo, a, '2026-06-01');
  assert.deepEqual(h.yillar.map(y => [y.yil, y.gun]), [[1, 14], [2, 14], [3, 14], [4, 14], [5, 14], [6, 20]]);
  assert.deepEqual([h.kazanilan, h.sonrakiHak], [90, '2027-03-01']);
  // Ali: giriş 15.01.2025, hak 15.01.2026'da doğar; o gün 17 yaşında (≤ 18) → 14 değil 20 gün
  assert.deepEqual(yillikIzinHakki(depo, b, '2026-06-01').yillar.map(y => y.gun), [20]);
  // 25.05 - 05.06.2026: 12 takvim günü − pazar (31.05) − Kurban Bayramı 27-30.05 (4 gün) = 7 iş günü (arife 26.05 tam gün sayılır)
  assert.equal(izinIsGunu('2026-05-25', '2026-06-05'), 7);
  const { izin } = izinKaydet(depo, { personel: a.kod, tur: 'yillik', baslangic: '2026-05-25', bitis: '2026-06-05' }, mert);
  assert.deepEqual([izin.takvimGunu, izin.isGunu], [12, 7]);
  assert.deepEqual([yillikIzinHakki(depo, a, '2026-06-10').kullanilan, yillikIzinHakki(depo, a, '2026-06-10').kalan], [7, 83]);
  // Cumartesi hafta tatili değil, izinden düşer: 01.06 (Pzt) - 07.06 (Pzr) = 6 iş günü
  assert.equal(izinIsGunu('2026-06-01', '2026-06-07'), 6);
  assert.throws(() => izinKaydet(depo, { personel: a.kod, tur: 'ucretsiz', baslangic: '2026-06-05', bitis: '2026-06-08' }, mert), hata('CAKISMA'));
  assert.throws(() => izinKaydet(depo, { personel: b.kod, tur: 'yillik', baslangic: '2024-12-01', bitis: '2024-12-02' }, mert), hata('TARIH'));
  assert.throws(() => izinKaydet(depo, { personel: b.kod, tur: 'yillik', baslangic: '2026-07-01', bitis: '2026-07-02' }, { id: 'x', ad: 'Ç', rol: 'calisan' }), hata('YETKI'));
  // Ali 25 iş günü isterse kalan 20'den fazla: uyarı
  assert.match(izinKaydet(depo, { personel: b.kod, tur: 'yillik', baslangic: '2026-07-01', bitis: '2026-08-03' }, mert).uyarilar.join(' '), /kalan haktan \(20 gün\) fazla/);
});

ornek(['bordro.izin-avans', 'genel.bordro', 'MUHSGK', 'IS-4857-32'], 'ücretsiz izin ve rapor prim gününden düşer, avans netten kesilir', () => {
  const { depo, defter, a, b } = kur();
  // Ali: ücretsiz izin 10-14.03 (5 gün, kod 21) + rapor 20-21.03 (2 gün, kod 1) → 7 eksik gün, prim günü 23, neden 12 (birden fazla)
  izinKaydet(depo, { personel: b.kod, tur: 'ucretsiz', baslangic: '2026-03-10', bitis: '2026-03-14' }, mert);
  izinKaydet(depo, { personel: b.kod, tur: 'rapor', baslangic: '2026-03-20', bitis: '2026-03-21' }, mert);
  // Ayşe: yıllık izin 16-20.03 ücretli, gün düşmez
  izinKaydet(depo, { personel: a.kod, tur: 'yillik', baslangic: '2026-03-16', bitis: '2026-03-20' }, mert);
  assert.deepEqual(ayinIzinleri(depo, '2026-03', b), { eksikGun: 7, eksikGunNedeni: '12', ucretliIzinGunu: 0, turler: ['ucretsiz', 'rapor'] });
  const on = bordroOnizle(depo, '2026-03');
  const ali = on.satirlar.find(r => r.personel === b.kod)!, ayse = on.satirlar.find(r => r.personel === a.kod)!;
  assert.deepEqual([ali.gun, ali.eksikGunNedeni, ayse.gun], [23, '12', 30]);
  // Ali brüt 33.030 × 23/30 = 25.323,00; SGK %14 3.545,22, işsizlik %1 253,23; GV ve damga asgari istisnayla 0 → net 21.524,55
  assert.deepEqual([ali.s.brut, ali.s.net], [2_532_300n, 2_152_455n]);
  // Elle gün girilirse izin hesabı yerine o geçer
  assert.equal(bordroOnizle(depo, '2026-03', { [b.kod]: { gun: 30 } }).satirlar.find(r => r.personel === b.kod)!.gun, 30);

  // Avanslar: Ayşe 10.000 TL kasadan; Ali 50.000 TL bankadan (neti aşar)
  avansVer(depo, defter, { personel: a.kod, tarih: '2026-03-10', tutar: 1_000_000n, odemeHesabi: '100' }, mert);
  const { fis: af } = avansVer(depo, defter, { personel: b.kod, tarih: '2026-03-05', tutar: 5_000_000n, odemeHesabi: '102' }, mert);
  assert.deepEqual(af.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['196', 5_000_000n, 0n], ['102', 0n, 5_000_000n]]);
  assert.throws(() => avansVer(depo, defter, { personel: a.kod, tarih: '2026-03-10', tutar: 0n, odemeHesabi: '100' }, mert), hata('TUTAR'));
  assert.throws(() => avansVer(depo, defter, { personel: a.kod, tarih: '2026-03-10', tutar: 100n, odemeHesabi: '320' }, mert), hata('HESAP'));

  const { bordro, fis } = bordroKaydet(depo, defter, '2026-03', mm);
  const r = (k: string) => bordro.satirlar.find(x => x.personel === k)!;
  // Ayşe'nin neti avanstan büyük: 10.000 düşülür. Ali'nin netinin tamamı (21.524,55) düşülür, 28.475,45 devreder.
  assert.deepEqual([r(a.kod).avans, r(b.kod).avans], [1_000_000n, 2_152_455n]);
  const toplamNet = r(a.kod).s.net + r(b.kod).s.net;
  const satir = (h: string) => fis.satirlar.filter(s => s.hesap === h).reduce((t, s) => t + s.alacak, 0n);
  assert.equal(satir('196'), 3_152_455n);
  assert.equal(satir('335'), toplamNet - 3_152_455n);
  assert.equal(fis.satirlar.reduce((t, s) => t + s.borc - s.alacak, 0n), 0n);
  const aliAvans = avanslar(depo, b.kod)[0]!;
  assert.equal(avansKalani(aliAvans), 2_847_545n);
  assert.equal(avansKalani(avanslar(depo, a.kod)[0]!), 0n);
  // Kesinleşmiş aya düşen izin silinemez (SGK düzeltmesi gerekir)
  assert.throws(() => izinSil(depo, 1, mert), hata('KAPALI'));
  // Muhtasar ve prim hizmet: Ali 23 gün, 7 eksik gün, neden 12
  const x = muhsgkHazirla(depo, '2026-03').xml;
  assert.match(x, /<tckno>12345678950<\/tckno>.*?<gun>23<\/gun>.*?<eksikGunSayisi>7<\/eksikGunSayisi><eksikGunNedeni>12<\/eksikGunNedeni>/s);
});

ornek(['bordro.izin-avans', 'genel.bordro'], 'avans: bu ay kesilecek tutar sınırlanabilir, kalan sonraki ayın bordrosunda düşülür', () => {
  const { depo, defter, a } = kur();
  avansVer(depo, defter, { personel: a.kod, tarih: '2026-04-03', tutar: 1_500_000n, odemeHesabi: '100' }, mert);
  // Nisan: yalnız 5.000 TL kesilsin
  const n = bordroKaydet(depo, defter, '2026-04', mm, { [a.kod]: { avansKesintisi: 500_000n } });
  assert.equal(n.bordro.satirlar[0]!.avans, 500_000n);
  // Mayıs: kalan 10.000 TL kendiliğinden düşülür
  const m = bordroKaydet(depo, defter, '2026-05', mm);
  assert.equal(m.bordro.satirlar[0]!.avans, 1_000_000n);
  assert.deepEqual(avanslar(depo, a.kod)[0]!.mahsuplar.map(x => [x.donem, x.tutar]), [['2026-04', 500_000n], ['2026-05', 1_000_000n]]);
});
