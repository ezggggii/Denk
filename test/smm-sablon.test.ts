import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { smmDuzenle, smmHesapla, smmNettenBrut } from '../src/belge/smm.ts';
import { sablonUygula, sablonlaKaydet, sablonEkle } from '../src/belge/sablon.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const mm: Kullanici = { id: 'm1', ad: 'SMMM', rol: 'mali-musavir' };
const simdi = new Date('2026-11-30T09:00:00Z');
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;
const ortam = () => { const depo = new SqliteDepo(':memory:'); return { depo, defter: new Defter(depo, () => simdi) }; };

ornek(['belge.smm', 'E-SMM', 'GVK-67-68', 'STOPAJ_ORANLARI'], 'SMM: %20 stopaj, KDV brütten, 193 peşin vergi, netten brüte', () => {
  const { depo, defter } = ortam();
  const sirket = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const kisi = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'Banka', iban: 'TR330006100519786457841326' }, mert, simdi);
  assert.deepEqual(smmHesapla(1_000_000n, 20n, true, '2026-05-01'), { brut: 1_000_000n, stopaj: 200_000n, kdv: 200_000n, netTahsil: 1_000_000n, stopajOrani: 20 });
  const r = smmDuzenle(depo, defter, { cariKodu: sirket.kod, tarih: '2026-05-01', aciklama: 'Danışmanlık', brut: 1_000_000n, kdvOrani: 20n, stopajVar: true, tahsilHesabi: banka.kod }, mert);
  assert.equal(r.smm.no, 'SMM2026000000001');
  assert.deepEqual(r.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [[banka.hesap, 1_000_000n, 0n], ['193.02', 200_000n, 0n], ['600', 0n, 1_000_000n], ['391.20', 0n, 200_000n]]);
  assert.throws(() => smmDuzenle(depo, defter, { cariKodu: kisi.kod, tarih: '2026-05-01', aciklama: 'x', brut: 100n, kdvOrani: 20n, stopajVar: true }, mert), hata('STOPAJ'));
  const brut = smmNettenBrut(1_234_567n, 20n, true, '2026-05-01');
  assert.equal(smmHesapla(brut, 20n, true, '2026-05-01').netTahsil, 1_234_567n);
});

ornek(['belge.sablon', 'BINEK_OTO', 'stopaj'], 'şablon: binek oto %70 kuralı ve KKEG, kira sınırı, kira stopajı, özel şablon', () => {
  const { depo, defter } = ortam();
  const yakit = sablonUygula(depo, { sablon: 'AKARYAKIT', tarih: '2026-03-01', tutar: 120_000n, karsiHesap: '100', belgeNo: 'F1' });
  // 1.200 TL dahil: matrah 1.000, KDV 200; gider 700, KDV 140 indirilir; KKEG 300 + 60
  assert.deepEqual(yakit.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['770', 70_000n, 0n], ['689', 36_000n, 0n], ['191.20', 14_000n, 0n], ['100', 0n, 120_000n]]);
  const kira = sablonUygula(depo, { sablon: 'BINEK-KIRA', tarih: '2026-03-01', tutar: 6_000_000n, karsiHesap: '320', belgeNo: 'K1' });
  // matrah 50.000 > sınır 46.000: 4.000 KKEG; 46.000'in %70'i 32.200 gider
  assert.equal(kira.satirlar[0]!.borc, 3_220_000n);
  assert.match(kira.notlar[0]!, /46\.000,00/);
  const k = sablonlaKaydet(depo, defter, { sablon: 'KIRA', tarih: '2026-03-01', tutar: 2_000_000n, karsiHesap: '102', belgeNo: 'Mart kirası' }, mert);
  assert.deepEqual(k.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['770', 2_000_000n, 0n], ['360', 0n, 400_000n], ['102', 0n, 1_600_000n]]);
  assert.throws(() => sablonEkle(depo, { kod: 'X', ad: 'x', tur: 'genel', giderHesabi: '770', kdvOrani: 20n, aciklama: '' }, { id: 'c', ad: 'c', rol: 'calisan' }), hata('YETKI'));
  sablonEkle(depo, { kod: 'TEMIZLIK', ad: 'Temizlik malzemesi', tur: 'genel', giderHesabi: '770', kdvOrani: 20n, aciklama: '' }, mm);
  assert.equal(sablonUygula(depo, { sablon: 'TEMIZLIK', tarih: '2026-03-01', tutar: 12_000n, karsiHesap: '100', belgeNo: 'T' }).satirlar[0]!.borc, 10_000n);
});
