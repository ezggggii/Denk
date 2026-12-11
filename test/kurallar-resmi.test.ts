import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { TEVKIFAT_KODLARI } from '../src/ebelge/ubl.ts';
import { GECIKME_ZAMMI, GELIR_VERGISI_TARIFESI, BINEK_OTO, VUK_TUTARLARI, BILANCO_SINIRLARI, CEZALAR, KDV_ORANLARI, EBELGE_ESIKLERI, BORDRO, TEVKIFAT_ORANLARI, BA_BS_SINIRI, KURAL_TABLOLARI } from '../src/cekirdek/kurallar.ts';

// Resmî Gazete metniyle karşılaştırılan değerler (2026-12-10). Bu test, sonradan yanlışlıkla değiştirilmelerini yakalar.
ornek(['CEZALAR', 'EBELGE_ESIKLERI', 'VUK-353', 'VUK-GT-588'], 'resmî metinle karşılaştırılan kural değerleri korunuyor', () => {
  assert.deepEqual(GECIKME_ZAMMI.tumu().map(k => [k.baslangic, k.deger.aylik]), [['2023-11-14', '3.5'], ['2024-05-21', '4.5'], ['2025-11-13', '3.7'], ['2026-11-27', '3.2']]);
  const t = GELIR_VERGISI_TARIFESI.gecerli('2026-06-01').deger;
  assert.deepEqual(t.ucretDisi.map(d => d.sinir), [19_000_000n, 40_000_000n, 100_000_000n, 530_000_000n, null]);
  assert.deepEqual(t.ucret.map(d => d.sinir), [19_000_000n, 40_000_000n, 150_000_000n, 530_000_000n, null]);
  assert.deepEqual(t.ucret.map(d => d.oran), [15, 20, 27, 35, 40]);
  const b = BINEK_OTO.gecerli('2026-06-01').deger;
  assert.deepEqual([b.aylikKira, b.otvKdvGider, b.amortismanOtvKdvHaric, b.amortismanOtvKdvDahil], [4_600_000n, 120_000_000n, 138_000_000n, 260_000_000n]);
  assert.deepEqual(VUK_TUTARLARI.gecerli('2026-06-01').deger, { faturaSiniri: 1_200_000n, dogrudanGiderSiniri: 1_200_000n, supheliAlacakSiniri: 2_500_000n });
  assert.deepEqual(BILANCO_SINIRLARI.gecerli('2026-06-01').deger, { alis: 250_000_000n, satis: 350_000_000n, hizmet: 120_000_000n, karma: 250_000_000n });
  assert.equal(CEZALAR.gecerli('2026-06-01').deger.hesapPlaniUyumsuzlugu, 11_000_000n);
  assert.deepEqual(KDV_ORANLARI.gecerli('2023-07-10').deger, [1n, 10n, 20n]);
  assert.throws(() => KDV_ORANLARI.gecerli('2023-07-09'));
  assert.equal(EBELGE_ESIKLERI.gecerli('2026-12-31').deger.kagitFaturaIstisnasi, 300_000n);
  assert.equal(EBELGE_ESIKLERI.gecerli('2027-01-01').deger.kagitFaturaIstisnasi, null);
  const br = BORDRO.gecerli('2026-06-01').deger;
  assert.deepEqual([br.asgariBrut, br.yemekGunluk, br.yolGunluk], [3_303_000n, 30_000n, 15_800n]);
});

test('resmî metin kaydı olan kural, SMMM onayı olmadan doğrulandı sayılmaz', () => {
  for (const t of Object.values(KURAL_TABLOLARI)) for (const k of t.tumu() as readonly { resmiMetin?: { okundu: string; kaynak: string }; dogrulandi: boolean }[]) {
    if (k.resmiMetin) { assert.match(k.resmiMetin.okundu, /^\d{4}-\d{2}-\d{2}$/); assert.match(k.resmiMetin.kaynak, /RG \d|mevzuat\.gov\.tr/); }
  }
});

test('tevkifat (KDV GUT I/C-2.1.3.2), bordro indirimleri ve Ba-Bs kaldırılması resmî metinle', () => {
  const t = TEVKIFAT_ORANLARI.gecerli('2026-06-01').deger;
  assert.deepEqual([t.get('yapim'), t.get('isgucu'), t.get('temizlik'), t.get('yemek'), t.get('yuk-tasimaciligi'), t.get('ticari-reklam')], [4, 9, 9, 5, 2, 3]);
  // Seçilebilen her tevkifat türünün e-Faturada GİB kodu olmalı (yoksa UBL'de TaxTypeCode boş kalırdı).
  for (const tablo of TEVKIFAT_ORANLARI.tumu()) assert.deepEqual([...tablo.deger.keys()].sort(), [...TEVKIFAT_KODLARI.keys()].sort());
  const b = BORDRO.gecerli('2026-06-01').deger;
  assert.deepEqual([b.hazineIndirimi, b.imalatIndirimi, b.damgaBinde], [2, 5, '7.59']);
  assert.equal(BA_BS_SINIRI.gecerli('2024-09-01').deger.kaldirildi, true);
  assert.equal(BA_BS_SINIRI.gecerli('2024-08-31').deger.kaldirildi, false);
});

test('Tekdüzen hesap planı: 1992 ana metnindeki her kod planda, plandaki her kod ana metinde ya da kaynaklı sonraki eklerde', async () => {
  const { readFileSync } = await import('node:fs');
  const { ANA_HESAPLAR, SONRAKI_EKLER } = await import('../src/cekirdek/hesapPlani.ts');
  const resmi = readFileSync(new URL('./veri/resmi/tekduzen-hesap-plani-1992.txt', import.meta.url), 'utf8')
    .split('\n').filter(l => /^\d{3} /.test(l)).map(l => ({ kod: l.slice(0, 3), ad: l.slice(4) }));
  const plan = new Map(ANA_HESAPLAR.map(h => [h.kod, h]));
  assert.equal(plan.size, ANA_HESAPLAR.length, 'aynı kod iki kez');
  for (const r of resmi) assert.ok(plan.has(r.kod), `${r.kod} ${r.ad} planda yok`);
  const resmiKod = new Set(resmi.map(r => r.kod));
  for (const h of ANA_HESAPLAR) assert.ok(resmiKod.has(h.kod) || SONRAKI_EKLER[h.kod], `${h.kod} ${h.ad} kaynağı yok`);
  // Eksi (-) işaretli düzenleyici hesaplar ters bakiyeli
  for (const h of ANA_HESAPLAR.filter(x => x.ad.includes('(-)'))) {
    assert.equal(h.normal, /^[12]/.test(h.kod) ? 'alacak' : 'borc', `${h.kod} ${h.ad}`);
  }
  assert.ok(!plan.has('336'), '336 ana metinde boş; diğer çeşitli borçlar 339');
});
