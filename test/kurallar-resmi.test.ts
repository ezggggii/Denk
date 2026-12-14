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
  assert.deepEqual(KDV_ORANLARI.gecerli('2023-07-09').deger, [1n, 8n, 18n]);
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

test('tevkifat kodu ve oranı GİB UBL-TR Kod Listeleri V1.43 (27.07.2026) Tevkifat Kodları Listesiyle aynı', () => {
  // Kod → oran (pay/10), GİB listesinden elle aktarıldı 2026-12-14. 801-825 (10/10) kodları kullanılmıyor.
  const GIB: Record<string, number> = { '601': 4, '602': 9, '603': 7, '604': 5, '605': 5, '606': 9, '607': 9, '608': 9, '609': 7, '610': 9, '611': 9,
    '612': 9, '613': 9, '614': 5, '615': 7, '616': 5, '617': 7, '618': 7, '619': 7, '620': 7, '621': 9, '622': 9, '623': 5, '624': 2, '625': 3,
    '626': 2, '627': 5 };
  const t = TEVKIFAT_ORANLARI.gecerli('2026-06-01').deger;
  assert.deepEqual([...TEVKIFAT_KODLARI.values()].sort(), Object.keys(GIB).sort());
  for (const [isTuru, kod] of TEVKIFAT_KODLARI) assert.equal(t.get(isTuru), GIB[kod], `${isTuru} (${kod})`);
});

test('Tekdüzen hesap planı: 1992 ana metnindeki her kod planda, plandaki her kod ana metinde ya da kaynaklı sonraki eklerde', async () => {
  const { readFileSync } = await import('node:fs');
  const { ANA_HESAPLAR, SONRAKI_EKLER, MSUGT2_DUZELTMELERI } = await import('../src/cekirdek/hesapPlani.ts');
  const resmi = readFileSync(new URL('./veri/resmi/tekduzen-hesap-plani-1992.txt', import.meta.url), 'utf8')
    .split('\n').filter(l => /^\d{3} /.test(l)).map(l => ({ kod: l.slice(0, 3), ad: l.slice(4) }));
  const plan = new Map(ANA_HESAPLAR.map(h => [h.kod, h]));
  assert.equal(plan.size, ANA_HESAPLAR.length, 'aynı kod iki kez');
  // 1992 metnindeki her kod planda; MSUGT 2 ile kodu düzeltilenler düzeltilmiş koduyla ve aynı adla
  for (const r of resmi) {
    const kod = MSUGT2_DUZELTMELERI[r.kod] ?? r.kod;
    assert.ok(plan.has(kod), `${r.kod} ${r.ad} planda yok`);
    if (MSUGT2_DUZELTMELERI[r.kod]) assert.equal(plan.get(kod)!.ad.toLocaleUpperCase('tr').replace(/İ/g, 'I'), r.ad.toLocaleUpperCase('tr').replace(/İ/g, 'I').replace(/\s+/g, ' ').trim(), `${r.kod} → ${kod} adı`);
  }
  const resmiKod = new Set(resmi.map(r => r.kod));
  for (const h of ANA_HESAPLAR) assert.ok(resmiKod.has(h.kod) || SONRAKI_EKLER[h.kod], `${h.kod} ${h.ad} kaynağı yok`);
  // Eksi (-) işaretli düzenleyici hesaplar ters bakiyeli
  for (const h of ANA_HESAPLAR.filter(x => x.ad.includes('(-)'))) {
    assert.equal(h.normal, /^[12]/.test(h.kod) ? 'alacak' : 'borc', `${h.kod} ${h.ad}`);
  }
  // MSUGT Sıra No 2 (RG 16.12.1993/21790) C/7-12: 23x kodları bir kaydı, 339→336, 398→397, 439→436, 652→657
  assert.deepEqual(['231', '232', '233', '336', '397', '436', '657'].map(k => plan.get(k)!.ad),
    ['Ortaklardan Alacaklar', 'İştiraklerden Alacaklar', 'Bağlı Ortaklıklardan Alacaklar', 'Diğer Çeşitli Borçlar', 'Sayım ve Tesellüm Fazlaları', 'Diğer Çeşitli Borçlar', 'Reeskont Faiz Giderleri (-)']);
  for (const k of ['230', '339', '398', '439', '652']) assert.ok(!plan.has(k), `${k} MSUGT 2 ile düzeltildi, planda olmamalı`);
  // B bölümü yeni hesaplar
  assert.deepEqual(['127', '179', '295', '350', '393', '645', '647', '655'].map(k => plan.get(k)!.ad),
    ['Diğer Ticari Alacaklar', 'Taşeronlara Verilen Avanslar', 'Peşin Ödenen Vergiler ve Fonlar', 'Yıllara Yaygın İnşaat ve Onarım Hakediş Bedelleri', 'Merkez ve Şubeler Cari Hesabı', 'Menkul Kıymet Satış Kârları', 'Reeskont Faiz Gelirleri', 'Menkul Kıymet Satış Zararları (-)']);
});
