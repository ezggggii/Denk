import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam } from './yardim/ortam.ts';
import { vergiTakvimi, eDefterBeratSonGunu, isGunu, tatilTablosuVar } from '../src/vergi/takvim.ts';
import { eIrsaliyeZorunluMu } from '../src/satis/siparis.ts';

const ltd = { defterTuru: 'bilanco' as const, hukukiYapi: 'limited' as const, eDefter: true, eDefterYukleme: 'aylik' as const };
const bul = (t: ReturnType<typeof vergiTakvimi>, ad: RegExp, donem: string) => t.find(x => ad.test(x.ad) && x.donem === donem)!;

ornek(['VERGI_TAKVIMI_KURALLARI', 'RESMI_TATILLER', 'VERGI-TAKVIMI', 'KDVK', 'MUHSGK', 'vergi.takvim'], 'vergi takvimi 2026: Kurban Bayramı ve hafta sonu kayması (VUK 18)', () => {
  const t = vergiTakvimi(ltd, 2026, true);
  // Nisan KDV: 28.05.2026 Kurban Bayramı (27-30 Mayıs), 31 Mayıs pazar → 01.06.2026 pazartesi
  assert.deepEqual([bul(t, /^KDV/, '2026-04').asilSonGun, bul(t, /^KDV/, '2026-04').sonGun], ['2026-05-28', '2026-06-01']);
  // Mayıs KDV: 28.06.2026 pazar → 29.06.2026
  assert.equal(bul(t, /^KDV/, '2026-05').sonGun, '2026-06-29');
  // Nisan muhtasar: 26.05.2026 salı, arife yarım gün → kaymaz
  assert.equal(bul(t, /[Mm]uhtasar/, '2026-04').sonGun, '2026-05-26');
  // Geçici vergi Ç1: 17.05.2026 pazar → 18.05.2026; Ç3: 17.11.2026 salı
  assert.equal(bul(t, /Geçici/, '2026-Ç1').sonGun, '2026-05-18');
  assert.equal(bul(t, /Geçici/, '2026-Ç3').sonGun, '2026-11-17');
  // 2026 kurumlar vergisi: 30.04.2027 cuma; 4. dönem geçici vergi yok
  assert.equal(bul(t, /Kurumlar/, '2026').sonGun, '2027-04-30');
  assert.ok(!t.some(x => x.donem === '2026-Ç4'));
  // Ramazan Bayramı 20-22 Mart 2026, 23 Nisan, 19 Mayıs, 15 Temmuz, 30 Ağustos, 29 Ekim tatil
  for (const g of ['2026-03-20', '2026-04-23', '2026-05-19', '2026-07-15', '2026-10-29']) assert.equal(isGunu(g), false, g);
  assert.equal(isGunu('2026-03-23'), true);
});

ornek(['VERGI_TAKVIMI_KURALLARI', 'GVK', 'DBS', 'DBS-532', 'vergi.takvim'], 'vergi takvimi şahıs: yıllık gelir vergisi 31 Mart, DBS 26sı', () => {
  const t = vergiTakvimi({ defterTuru: 'isletme', hukukiYapi: 'sahis', eDefter: false }, 2026);
  // 2026 yıllık gelir: 31.03.2027 çarşamba
  assert.equal(bul(t, /Yıllık gelir/, '2026').sonGun, '2027-03-31');
  // DBS Ocak: 26.02.2026 perşembe
  assert.equal(bul(t, /Defter Beyan/, '2026-01').sonGun, '2026-02-26');
});

ornek(['E-DEFTER', 'e-defter-berat', 'VUK-SIRKULER', 'vergi.edefter', 'vergi.takvim'], 'e-Defter berat son günü: aylık 4. ay, geçici vergi dönemi 3. ay, Aralık yıllık beyanı izleyen ay', () => {
  // Kurum, aylık: Ocak 2026 → 14.05.2026 perşembe
  assert.equal(eDefterBeratSonGunu(ltd, '2026-01').sonGun, '2026-05-14');
  // Kurum, Aralık 2026 → kurumlar beyanı Nisan 2027, izleyen ay Mayıs 14 → 14.05.2027 cuma
  assert.equal(eDefterBeratSonGunu(ltd, '2026-12').sonGun, '2027-05-14');
  // Kurum, geçici vergi dönemi tercihi: Şubat 2026 → dönem sonu Mart + 3 = Haziran 14 (pazar) → 15.06.2026
  assert.deepEqual(eDefterBeratSonGunu({ ...ltd, eDefterYukleme: 'gecici-vergi' }, '2026-02'), { sonGun: '2026-06-15', asilSonGun: '2026-06-14' });
  // Gelir vergisi mükellefi (şahıs), aylık: Mart 2026 → 10.07.2026 cuma; Aralık 2026 → Nisan 10, 2027 cumartesi → 12.04.2027
  const sahis = { hukukiYapi: 'sahis' as const, eDefterYukleme: 'aylik' as const };
  assert.equal(eDefterBeratSonGunu(sahis, '2026-03').sonGun, '2026-07-10');
  assert.equal(eDefterBeratSonGunu(sahis, '2026-12').sonGun, '2027-04-12');
  // Sirkülerle uzatma
  const u = eDefterBeratSonGunu(ltd, '2026-01', [{ ad: 'e-Defter berat yükleme', donem: '2026-01', yeniSonGun: '2026-06-01', sirkuler: 'VUK-198/2026-4' }]);
  assert.deepEqual(u, { sonGun: '2026-06-01', asilSonGun: '2026-05-14', uzatildi: 'VUK-198/2026-4' });
});

ornek(['EBELGE_ESIKLERI', 'E-IRSALIYE', 'VUK-GT-509', 'e-irsaliye', 'ebelge-zorunlulugu', 'satis.siparis-irsaliye'], 'e-İrsaliye: 10 milyon TL hasılat, izleyen yılın Temmuz başından', () => {
  const { depo } = ortam();
  // 2025 hasılatı 10.000.000 (eşik dahil) → 01.07.2026'dan zorunlu; Haziran'da henüz değil
  assert.deepEqual([eIrsaliyeZorunluMu(depo, '2026-06-30', 1_000_000_000n).zorunlu, eIrsaliyeZorunluMu(depo, '2026-07-01', 1_000_000_000n).zorunlu], [false, true]);
  assert.equal(eIrsaliyeZorunluMu(depo, '2026-07-01', 999_999_999n).zorunlu, false);
  // 2024 hasılatı eşiği aştıysa 01.07.2025'ten beri zorunlu
  assert.equal(eIrsaliyeZorunluMu(depo, '2026-02-01', 0n, 1_500_000_000n).baslangic, '2025-07-01');
});

ornek(['RESMI_TATILLER', 'VERGI-TAKVIMI', 'vergi.takvim'], 'tatil tablosu olmayan yıl (2028): sabit tatiller yine düşülür, tablo yok uyarısı', () => {
  // 2028 için dini bayram tablosu yok. 1 Mayıs 2028 Pazartesi, 29 Ekim 2028 Pazar, 2 Mayıs 2028 Salı.
  assert.equal(tatilTablosuVar('2028-05-01'), false);
  assert.equal(tatilTablosuVar('2027-05-01'), true);
  assert.equal(isGunu('2028-05-01'), false); // Emek ve Dayanışma Günü
  assert.equal(isGunu('2028-05-02'), true);
  assert.equal(isGunu('2028-07-14'), true);  // Cuma, tatil değil
  assert.equal(isGunu('2028-07-15'), false); // Cumartesi zaten
  assert.equal(isGunu('2028-08-30'), false); // Çarşamba, Zafer Bayramı
});
