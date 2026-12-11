import { BA_BS_SINIRI } from '../src/cekirdek/kurallar.ts';
import { ornek } from './yardim/ornek.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, calisan, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet, faturaIptalEt, type FaturaKalemi } from '../src/belge/fatura.ts';
import { sablonlaKaydet } from '../src/belge/sablon.ts';
import { kdvBeyani, kdvMahsupKaydet, kdvListesi } from '../src/vergi/kdv.ts';
import { muhtasarListesi } from '../src/vergi/muhtasar.ts';
import { babs } from '../src/vergi/babs.ts';
import { vergiTakvimi, ilkIsGunu, isGunu, yaklasanlar } from '../src/vergi/takvim.ts';
import { gelirVergisi, kurumlarVergisi, finansmanGiderKisitlamasi, gecikmeZammi, kiraBrutNet } from '../src/vergi/hesaplayici.ts';
import { oranla } from '../src/cekirdek/para.ts';
const oranlaKontrol = (a: bigint, pay: bigint) => oranla(a * pay, 1n, 300_000n);
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';

const kalem = (birimFiyat: bigint, d: Partial<FaturaKalemi> = {}): FaturaKalemi => ({ aciklama: 'Mal', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...d });

function kur() {
  const o = ortam();
  const musteri = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const tedarikci = cariAc(o.depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  return { ...o, musteri, tedarikci };
}

ornek(['vergi.kdv', 'KDVK'], 'KDV beyanı: oran bazında matrah defterden, iptal düşer, mahsup fişi 360/190, ikinci mahsup reddedilir', () => {
  const { depo, defter, musteri, tedarikci } = kur();
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-03-05', kalemler: [kalem(1_000_000n), kalem(200_000n, { kdvOrani: 10n })] }, mert, simdi);
  const iptal = satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-03-06', kalemler: [kalem(50_000n)] }, mert, simdi);
  faturaIptalEt(depo, defter, iptal.fatura.no, '2026-03-06', 'Hatalı', mert);
  alisFaturasiKaydet(depo, defter, { no: 'KA-1', cariKodu: tedarikci.kod, tarih: '2026-03-10', kalemler: [kalem(400_000n, { hesap: '770' })] }, mert, simdi);
  const b = kdvBeyani(depo, '2026-03');
  assert.deepEqual(b.hesaplanan.map(x => [x.oran, x.matrah, x.kdv]), [[10n, 200_000n, 20_000n], [20n, 1_000_000n, 200_000n]]);
  assert.deepEqual(b.indirilecek.map(x => [x.oran, x.matrah, x.kdv]), [[20n, 400_000n, 80_000n]]);
  assert.equal(b.odenecek, 140_000n);
  assert.equal(b.uyarilar.length, 0);
  assert.equal(kdvListesi(depo, '2026-03', 'satis').length, 1);
  assert.throws(() => kdvMahsupKaydet(depo, defter, '2026-03', mert), hata('YETKI'));
  const f = kdvMahsupKaydet(depo, defter, '2026-03', mm)!;
  assert.equal(f.satirlar.find(s => s.hesap === '360')!.alacak, 140_000n);
  assert.equal(hesapBakiyesi(defter.fisler(), '391.20', '2026-03-31'), 0n);
  assert.throws(() => kdvMahsupKaydet(depo, defter, '2026-03', mm), hata('TEKRAR'));
  // Mahsup fişi beyanı değiştirmez
  assert.equal(kdvBeyani(depo, '2026-03').odenecek, 140_000n);
  // Nisan: yalnız alış → devreden
  alisFaturasiKaydet(depo, defter, { no: 'KA-2', cariKodu: tedarikci.kod, tarih: '2026-04-02', kalemler: [kalem(100_000n, { hesap: '770' })] }, mert, simdi);
  kdvMahsupKaydet(depo, defter, '2026-04', mm);
  assert.equal(hesapBakiyesi(defter.fisler(), '190', '2026-04-30'), 20_000n);
  const mayis = kdvBeyani(depo, '2026-05');
  assert.equal(mayis.oncekiDevreden, 20_000n);
  assert.equal(mayis.sonrakiDevreden, 20_000n);
  assert.throws(() => kdvBeyani(depo, '2026-5'), hata('DONEM'));
});

ornek(['vergi.muhtasar', 'stopaj', 'MUHSGK'], 'muhtasar: kira ve serbest meslek stopajı türüne göre gruplanır', () => {
  const { depo, defter } = kur();
  sablonlaKaydet(depo, defter, { sablon: 'KIRA', tarih: '2026-03-01', tutar: 2_000_000n, karsiHesap: '102', belgeNo: 'Mart kirası', alici: { ad: 'Hasan Kaya', vkn: '10000000146' } } as any, mert);
  sablonlaKaydet(depo, defter, { sablon: 'AVUKAT-SMMM', tarih: '2026-03-15', tutar: 1_000_000n, karsiHesap: '102', belgeNo: 'SMM-9', alici: { ad: 'Av. Deniz' } } as any, mert);
  const m = muhtasarListesi(depo, '2026-03');
  assert.deepEqual(m.gruplar.map(g => [g.tur, g.adet]).sort(), [['kira-isyeri', 1], ['serbest-meslek', 1]]);
  assert.equal(m.gruplar.find(g => g.tur === 'kira-isyeri')!.stopaj, 400_000n);
  assert.equal(m.eksikKimlik.length, 1);
  assert.equal(muhtasarListesi(depo, '2026-04').satirlar.length, 0);
});

ornek(['vergi.babs', 'BA_BS_SINIRI', 'VUK-GT-396'], 'Ba-Bs (Ağustos 2024 ve öncesi kuralı): 5.000 TL ve üzeri cari bazında, altı ve iptaller dışarıda', () => {
  const { depo, defter, musteri, tedarikci } = kur();
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-06-01', kalemler: [kalem(300_000n)] }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-06-20', kalemler: [kalem(250_000n)] }, mert, simdi);
  alisFaturasiKaydet(depo, defter, { no: 'A1', cariKodu: tedarikci.kod, tarih: '2026-06-03', kalemler: [kalem(499_999n, { hesap: '770' })] }, mert, simdi);
  const r = babs(depo, '2026-06', BA_BS_SINIRI.gecerli('2024-06-01').deger);
  assert.deepEqual(r.bs.map(x => [x.vergiNo, x.belgeSayisi, x.tutar]), [['9876543217', 2, 550_000n]]);
  assert.equal(r.ba.length, 0);
  assert.equal(r.sinir, 500_000n);
});

ornek(['vergi.babs', 'BA_BS_SINIRI', 'VUK-GT-565'], 'Ba-Bs: Eylül 2024 ve sonrası dönemlerde kaldırıldı (VUK GT 565)', () => {
  const { depo, defter, musteri } = kur();
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-06-01', kalemler: [kalem(900_000n)] }, mert, simdi);
  const r = babs(depo, '2026-06');
  assert.equal(r.kaldirildi, true);
  assert.equal(r.bs.length + r.ba.length, 0);
  assert.match(r.uyarilar[0], /GT 565/);
  assert.equal(babs(depo, '2024-08').kaldirildi, false);
  assert.equal(babs(depo, '2024-09').kaldirildi, true);
});

test('vergi takvimi: KDV 28inde, hafta sonu ve bayram kayar, yıllık KV nisan, uzatma işlenir', () => {
  const ltd = { defterTuru: 'bilanco' as const, hukukiYapi: 'limited' as const, eDefter: true };
  const t = vergiTakvimi(ltd, 2026, true);
  const kdv = (d: string) => t.find(x => x.ad.startsWith('KDV') && x.donem === d)!;
  assert.equal(kdv('2026-03').sonGun, '2026-04-28');
  assert.equal(kdv('2026-02').asilSonGun, '2026-03-28');
  assert.equal(kdv('2026-02').sonGun, '2026-03-30'); // 28 Mart cumartesi
  assert.equal(isGunu('2026-05-27'), false);
  assert.equal(ilkIsGunu('2026-05-26'), '2026-05-26');
  assert.ok(t.some(x => /Kurumlar/.test(x.ad) && x.sonGun.startsWith('2027-04')));
  assert.ok(!t.some(x => /Yıllık gelir/i.test(x.ad)));
  assert.ok(t.some(x => /[Mm]uhtasar/.test(x.ad)));
  const sahis = vergiTakvimi({ defterTuru: 'isletme', hukukiYapi: 'sahis', eDefter: false }, 2026, false);
  assert.ok(!sahis.some(x => /[Mm]uhtasar/.test(x.ad)));
  assert.ok(!sahis.some(x => /Kurumlar/.test(x.ad)));
  const u = vergiTakvimi(ltd, 2026, true, [{ ad: kdv('2026-03').ad, donem: '2026-03', yeniSonGun: '2026-05-04', sirkuler: 'VUK-999' }]);
  assert.equal(u.find(x => x.ad === kdv('2026-03').ad && x.donem === '2026-03')!.uzatildi, 'VUK-999');
  assert.ok(yaklasanlar(t, '2026-04-20', 10).some(x => x.donem === '2026-03'));
});

test('hesaplayıcılar: gelir vergisi dilimleri, kurumlar, finansman gideri, gecikme zammı, kira brüt-net', () => {
  assert.equal(gelirVergisi(19_000_000n, 2026).vergi, 2_850_000n);
  const g = gelirVergisi(50_000_000n, 2026);
  // 190.000 × %15 = 28.500; 210.000 × %20 = 42.000; 100.000 × %27 = 27.000 → 97.500
  assert.equal(g.vergi, 9_750_000n);
  assert.equal(g.dilimler.length, 3);
  assert.equal(kurumlarVergisi(100_000_000n, 2026), 25_000_000n);
  const fk = finansmanGiderKisitlamasi({ yabanciKaynak: 300n, ozKaynak: 100n, finansmanGideri: 30n });
  assert.equal(fk.asan, 200n);
  assert.equal(fk.kkeg, 2n); // 30 × 200/300 = 20 isabet; %10 = 2
  const gz = gecikmeZammi(100_000n, '2026-01-26', '2026-03-12');
  assert.equal(gz.gun, 45);
  assert.equal(gz.zam, 5_427n); // %3,7 × (1 ay + 14/30 ay)
  // Oran değişikliğini aşan borç: 10.11.2026 vadeli ilk ayın tamamı eski oranla (%3,7), sonrası %3,2 (CBK 12028, 27.11.2026)
  const gz2 = gecikmeZammi(100_000n, '2026-11-10', '2027-01-15');
  assert.equal(gz2.zam, 7_433n); // (3,7×30 + 3,2×30 + 3,2×5) / 3000
  assert.deepEqual(gz2.parcalar.map(p => [p.oran, p.ay ?? 0, p.gun ?? 0]), [['3.7', 1, 0], ['3.2', 1, 0], ['3.2', 0, 5]]);
  // 4,5 oranı 21.05.2024'te başladı (önceki kayıt 15.05 diyordu); 20.05.2024 vadeli borcun gün kesirleri günün oranıyla
  const gz3 = gecikmeZammi(100_000n, '2024-05-18', '2024-05-23');
  assert.equal(gz3.zam, oranlaKontrol(100_000n, 350n * 2n + 450n * 3n));
  assert.deepEqual(kiraBrutNet(1_000_000n, 'brutten-nete', '2026-01-01'), { brut: 1_000_000n, stopaj: 200_000n, net: 800_000n });
  assert.equal(kiraBrutNet(800_000n, 'netten-brute', '2026-01-01').brut, 1_000_000n);
});
