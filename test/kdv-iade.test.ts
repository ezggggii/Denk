import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet } from '../src/belge/fatura.ts';
import { kdvIadeDurumu, indirilecekKdvListesiCsv, satisFaturalariListesiCsv } from '../src/vergi/kdvIade.ts';

// KDV iadesi (hizmet: vergi.kdv-iade). Tutarlar elle hesaplandı.
ornek(['vergi.kdv-iade', 'kdv-iade', 'KDV_IADE', 'KDVK-29-34'], 'iade: tevkifat 3.600 + ihracat 36.501,20 × %20 = 7.300,24 → 10.900,24 TL; devreden 19.600 TL olduğundan tamamı talep edilir', () => {
  const { depo, defter } = ortam();
  const plaza = cariAc(depo, { tur: 'musteri', unvan: 'Plaza Yönetimi A.Ş.', vergiNo: '9876543217', tevkifatIsTuru: 'temizlik' }, mert, simdi);
  const euro = cariAc(depo, { tur: 'musteri', unvan: 'Euro Gıda GmbH' }, mert, simdi);
  const ted = cariAc(depo, { tur: 'tedarikci', unvan: 'Toptan Un A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  // Temizlik 20.000 + KDV 4.000; alıcı 9/10 = 3.600 keser; hesaplanan KDV 400.
  satisFaturasiKes(depo, defter, { cariKodu: plaza.kod, tarih: '2026-11-10', kalemler: [{ aciklama: 'Ofis temizliği', miktar: '1', birim: 'C62', birimFiyat: 2_000_000n, kdvOrani: 20n }] }, mert, simdi);
  // İhracat 1.000 EUR × 36,5012 = 36.501,20 TL, KDV yok (301).
  satisFaturasiKes(depo, defter, { cariKodu: euro.kod, tarih: '2026-11-12', paraBirimi: 'EUR', kur: { kur: '36.5012' }, kalemler: [{ aciklama: 'Lokum', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 0n, istisnaKodu: '301', hesap: '601' }] }, mert, simdi);
  // Alış 100.000 + KDV 20.000 → indirilecek 20.000.
  alisFaturasiKaydet(depo, defter, { no: 'TUN2026000000001', cariKodu: ted.kod, tarih: '2026-11-05', kalemler: [{ aciklama: 'Un', miktar: '1', birim: 'C62', birimFiyat: 10_000_000n, kdvOrani: 20n, hesap: '153' }] }, mert, simdi);
  const d = kdvIadeDurumu(depo, '2026-11');
  // Devreden = 20.000 − 400 = 19.600. Hak = 3.600 + 7.300,24 = 10.900,24 < 19.600.
  assert.deepEqual([d.tevkifat, d.ihracatBedeli, d.ihracatSiniri, d.devreden, d.talep, d.sonGun], [360_000n, 3_650_120n, 730_024n, 1_960_000n, 1_090_024n, '2028-12-31']);
  const s = satisFaturalariListesiCsv(depo, '2026-11').split('\r\n');
  assert.equal(s.length, 3);
  assert.match(s[2]!, /36\.501,20/);
  assert.match(indirilecekKdvListesiCsv(depo, '2026-11'), /TUN2026000000001.*100\.000,00.*20\.000,00/);
});
