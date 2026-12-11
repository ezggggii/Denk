import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, type FaturaKalemi } from '../src/belge/fatura.ts';
import { geciciVergiTaslagi, geciciVergiKaydet, yillikBeyanTaslagi } from '../src/vergi/beyanname.ts';
import { kdvBeyani } from '../src/vergi/kdv.ts';

const kalem = (birimFiyat: bigint, d: Partial<FaturaKalemi> = {}): FaturaKalemi => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...d });

function kur() {
  const o = ortam();
  const c = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  return { ...o, c };
}

// Her çeyrekte 100.000 TL kâr (%25); isteğe bağlı her çeyrek 5.000 TL stopaj (193.02).
function yil(stopaj: bigint) {
  const { depo, defter, c } = kur();
  const tarihler = ['2026-02-01', '2026-05-01', '2026-08-01', '2026-11-01'];
  const ceyrek = (i: number) => {
    satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: tarihler[i]!, kalemler: [kalem(10_000_000n)] }, mert, simdi);
    if (stopaj) defter.kaydet({ tarih: tarihler[i]!, aciklama: 'Stopaj', satirlar: [{ hesap: '193.02', borc: stopaj, alacak: 0n }, { hesap: c.alacakHesabi!, borc: 0n, alacak: stopaj }] }, mert);
  };
  const sonuc: bigint[] = [];
  for (const q of [1, 2, 3] as const) {
    ceyrek(q - 1);
    const t = geciciVergiTaslagi(depo, 2026, q);
    assert.equal(t.hesaplanan, 2_500_000n * BigInt(q)); // kümülatif
    sonuc.push(t.odenecek);
    geciciVergiKaydet(depo, t, mm);
  }
  ceyrek(3);
  return { sonuc, y: yillikBeyanTaslagi(depo, 2026) };
}

test('geçici vergi: önceki çeyrekte ödenen düşülür (kümülatif hesaplanan değil); yıllıkta ödenen geçici vergi mahsup edilir', () => {
  const { sonuc, y } = yil(0n);
  assert.deepEqual(sonuc, [2_500_000n, 2_500_000n, 2_500_000n]);
  assert.equal(y.hesaplanan, 10_000_000n);
  assert.equal(y.geciciVergiMahsubu, 7_500_000n);
  assert.equal(y.odenecek, 2_500_000n);
  assert.equal(y.iade, 0n);
});

test('geçici vergi: stopaj kümülatif bir kez düşülür; yıl sonu tam denkleşir', () => {
  const { sonuc, y } = yil(500_000n);
  assert.deepEqual(sonuc, [2_000_000n, 2_000_000n, 2_000_000n]);
  assert.equal(y.pesinVergiMahsubu, 2_000_000n);
  assert.equal(y.geciciVergiMahsubu, 6_000_000n);
  assert.equal(y.odenecek, 2_000_000n);
  assert.equal(y.iade, 0n);
});

test('KDV beyanı: kısmi tevkifatlı satış yalnız tevkifatlı tabloda, oran tablosunda değil; toplam değişmez', () => {
  const { depo, defter, c } = kur();
  const temizlik = kalem(2_000_000n, { aciklama: 'Temizlik', tevkifatIsTuru: 'temizlik' }); // KDV 4.000, tevkifat 3.600
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-03-05', kalemler: [temizlik, kalem(1_000_000n)] }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-03-06', kalemler: [temizlik] }, mert, simdi);
  const b = kdvBeyani(depo, '2026-03');
  assert.deepEqual(b.hesaplanan.map(x => [x.oran, x.matrah, x.kdv]), [[20n, 1_000_000n, 200_000n]]);
  assert.deepEqual(b.tevkifatli.map(x => [x.isTuru, x.matrah, x.kdv, x.tevkifat]), [['temizlik', 4_000_000n, 800_000n, 720_000n]]);
  assert.equal(b.hesaplananToplam, 200_000n + 80_000n);
  assert.equal(b.odenecek, 280_000n);
});
