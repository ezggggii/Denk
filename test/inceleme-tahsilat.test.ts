import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc, cariPasifeAl } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, faturaIptalEt, type FaturaKalemi } from '../src/belge/fatura.ts';
import { acikFaturalar, yaslandirma, hatirlatmaTaslagi, supheliAlacakAyir } from '../src/kartlar/tahsilat.ts';
import { vknSorgula } from '../src/kartlar/vknSorgu.ts';

const kalem = (birimFiyat: bigint): FaturaKalemi => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n });

test('şüpheli alacak: büyük alacak küçük parçalarla protesto yoluyla ayrılamaz', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-03-01', vadeTarihi: '2026-03-15', kalemler: [kalem(100_000_000n)] }, mert, simdi); // 1.200.000 TL
  const g = { cariKodu: c.kod, tarih: '2026-11-30', tutar: 2_000_000n, safha: 'protesto-kucuk-alacak' as const, belge: 'Protesto 1' };
  assert.throws(() => supheliAlacakAyir(depo, defter, g, mm), hata('SINIR'));
  // küçük alacakta izin devam eder
  const k = cariAc(depo, { tur: 'musteri', unvan: 'Küçük Ltd.', vergiNo: '4567890128' }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: k.kod, tarih: '2026-03-01', vadeTarihi: '2026-03-15', kalemler: [kalem(1_500_000n)] }, mert, simdi); // 18.000 TL
  assert.equal(supheliAlacakAyir(depo, defter, { ...g, cariKodu: k.kod, tutar: 1_800_000n }, mm).length, 2);
});

test('yaşlandırma: sonradan iptal edilen fatura önceki tarihli raporda görünür', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  const { fatura: f } = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-10-01', vadeTarihi: '2026-10-10', kalemler: [kalem(100_000n)] }, mert, simdi);
  faturaIptalEt(depo, defter, f.no, '2026-11-20', 'Hatalı', mert);
  assert.deepEqual(acikFaturalar(depo, c.kod, '2026-11-10').map(x => [x.no, x.acik]), [[f.no, 120_000n]]);
  assert.deepEqual(acikFaturalar(depo, c.kod, '2026-11-25'), []);
});

test('yaşlandırma: faturayla eşleşmeyen devir bakiyesi kaydının tarihinden itibaren gecikir', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  defter.kaydet({ tarih: '2026-01-01', aciklama: 'Açılış', satirlar: [{ hesap: c.alacakHesabi!, borc: 500_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 500_000n }] }, mert);
  const a = acikFaturalar(depo, c.kod, '2026-11-30');
  assert.deepEqual(a.map(x => [x.no, x.vade, x.gecikmeGun]), [['Devir', '2026-01-01', 333]]);
  assert.equal(yaslandirma(depo, '2026-11-30').find(x => x.cariKodu === c.kod)!.g90, 500_000n);
  assert.match(hatirlatmaTaslagi(depo, c.kod, '2026-11-30', 'Lezzet Durağı'), /Devir/);
});

test('VKN sorgu: pasif cari de bulunur ve pasif olduğu söylenir', async () => {
  const { depo } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  cariPasifeAl(depo, c.kod, mert, simdi);
  const r = await vknSorgula(depo, '9876543217');
  assert.deepEqual(r.mevcutCari, { kod: c.kod, unvan: 'Yıldız Ltd.', pasif: true });
  assert.match(r.uyari!, /pasif/);
  assert.throws(() => cariAc(depo, { tur: 'musteri', unvan: 'Yeni', vergiNo: '9876543217' }, mert, simdi), hata('CARI_TEKRAR'));
});
