import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { hata } from './yardim/ortam.ts';
import { STOPAJ_ORANLARI } from '../src/cekirdek/kurallar.ts';
import { STOPAJ_TURLERI, stopajHesapla, stopajOrani, eTicaretStopaji } from '../src/vergi/stopaj.ts';

// Stopaj oranları 2009/14592 sayılı BKK eki Karar md. 1 (değişiklikleriyle) ve muhtasar ödeme tür kodları (GİB MUHSGK_22_Kodlar).
// Beklenen rakamlar elle hesaplandı.

ornek(['STOPAJ_ORANLARI', 'GVK-94', 'vergi.muhtasar'], 'stopaj oranları karar metnindeki bentlerle aynı (2026)', () => {
  const t = '2026-06-15';
  // 1/2-a telif %17, 1/2-b serbest meslek %20, 1/3 yıllara yaygın inşaat %5 (CBK 3491), 1/4 dar mükellef telif %20,
  // 1/5-a ve b kira %20, 1/6 kâr payı %15 (CBK 9286), 1/10 komisyon %20, 1/12 PTT %20,
  // 1/13 esnaf: a ev imalatı %2, b hurda %2, c diğer mal %5, d hizmet %10; e-ticaret %1 (CBK 9284)
  const beklenen: Record<string, number> = {
    telif: 17, 'serbest-meslek': 20, 'yillara-yaygin-insaat': 5, 'dar-mukellef-telif': 20, 'kira-isyeri': 20, 'vakif-dernek-kira': 20,
    'kar-payi': 15, 'bilet-komisyonu': 20, 'kapi-kapi-satis': 20, 'ptt-acente': 20,
    'esnaf-muafiyeti': 2, 'esnaf-hurda': 2, 'esnaf-mal': 5, 'esnaf-hizmet': 10, 'e-ticaret': 1, 'zirai-urun': 2,
  };
  for (const tur of STOPAJ_TURLERI) assert.equal(stopajOrani(tur.tur, t), beklenen[tur.tur], tur.tur);
  // Tablodaki her anahtarın bir tür tanımı var (tanımsız oran kalmasın)
  assert.deepEqual([...STOPAJ_ORANLARI.gecerli(t).deger.keys()].filter(k => !STOPAJ_TURLERI.some(x => x.tur === k)), []);
  assert.ok(STOPAJ_ORANLARI.gecerli(t).resmiMetin);
});

ornek(['STOPAJ_ORANLARI', 'MUHSGK', 'vergi.muhtasar'], 'muhtasar ödeme tür kodları GİB listesindeki kodlar', () => {
  const kod = Object.fromEntries(STOPAJ_TURLERI.map(t => [t.tur, t.muhtasarKodu]));
  // MUHSGK_22_Kodlar.xml: 021 telif (GVK 94/2-a), 022 diğer serbest meslek, 035 yıllara yaygın diğer işler, 041 kira, 044 vakıf-dernek kira,
  // 061 kâr payı, 141 dar mükellef telif, 142 bilet, 143 kapı kapı, 144 PTT, 146 esnaf hurda, 156 esnaf 9/6, 157 diğer mal, 158 hizmet, 153 e-ticaret
  assert.deepEqual(kod, {
    'serbest-meslek': '022', telif: '021', 'kira-isyeri': '041', 'vakif-dernek-kira': '044', 'yillara-yaygin-insaat': '035', 'dar-mukellef-telif': '141',
    'kar-payi': '061', 'bilet-komisyonu': '142', 'kapi-kapi-satis': '143', 'ptt-acente': '144', 'zirai-urun': '094',
    'esnaf-muafiyeti': '156', 'esnaf-hurda': '146', 'esnaf-mal': '157', 'esnaf-hizmet': '158', 'e-ticaret': '153',
  });
});

ornek(['STOPAJ_ORANLARI', 'GVK-94', 'vergi.muhtasar'], 'stopaj hesabı: brütten nete, netten brüte, kuruma ödeme', () => {
  // Telif 12.345,67 × %17 = 2.098,7639 → 2.098,76; net 10.246,91
  const a = stopajHesapla('telif', 1_234_567n, '2026-03-01');
  assert.deepEqual([a.oran, a.stopaj, a.net, a.muhtasarKodu], [17, 209_876n, 1_024_691n, '021']);
  // Esnaftan hizmet, eline 9.000 TL geçecek: brüt 9.000 / 0,90 = 10.000; stopaj %10 = 1.000
  const b = stopajHesapla('esnaf-hizmet', 900_000n, '2026-03-01', { yon: 'netten-brute' });
  assert.deepEqual([b.brut, b.stopaj, b.net, b.belge], [1_000_000n, 100_000n, 900_000n, '3']);
  // Şirkete kira: gelir vergisi stopajı yok
  const c = stopajHesapla('kira-isyeri', 5_000_000n, '2026-03-01', { aliciKurum: true });
  assert.equal(c.stopaj, 0n);
  assert.match(c.uyarilar[0]!, /stopajı yok/);
  // Yıllara yaygın inşaat şirkete: %5 kesilir, kurum kodu 038. 200.000 × %5 = 10.000
  const d = stopajHesapla('yillara-yaygin-insaat', 20_000_000n, '2026-03-01', { aliciKurum: true });
  assert.deepEqual([d.stopaj, d.muhtasarKodu], [1_000_000n, '038']);
  assert.throws(() => stopajHesapla('telif', 0n, '2026-03-01'), hata('TUTAR'));
  assert.throws(() => stopajOrani('yok' as never, '2026-03-01'), hata('STOPAJ'));
  assert.throws(() => stopajOrani('telif', '2024-12-31'), /geçerli kural yok/);
});

ornek(['STOPAJ_ORANLARI', 'GVK-94'], 'e-ticaret stopajı: KDV hariç satış bedelinin %1\'i (GVK GT 330 örneği)', () => {
  // Tebliğ örneği: KDV dahil 33.000 TL, %10 KDV → KDV hariç 30.000; stopaj 300 TL
  assert.deepEqual(eTicaretStopaji(3_300_000n, 10n, '2026-02-01'), { matrah: 3_000_000n, stopaj: 30_000n, oran: 1 });
  // KDV dahil 1.200 TL, %20 → 1.000; 10 TL
  assert.deepEqual(eTicaretStopaji(120_000n, 20n, '2026-02-01'), { matrah: 100_000n, stopaj: 1_000n, oran: 1 });
});
