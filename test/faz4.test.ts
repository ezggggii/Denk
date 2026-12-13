import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, type FaturaKalemi } from '../src/belge/fatura.ts';
import { xbrlGlUret, onKontrol, edefterGonder, edefterKaydi, beratSonGunu, edefterDizini, envanterDefteri, envanterXml, edefterDogrula, type YazilimKimligi, type MaliMuhur, type EDefterGonderici } from '../src/edefter/edefter.ts';
import { geciciVergiTaslagi, geciciVergiKaydet, geciciVergiOdemesi, yillikBeyanTaslagi, aylikBeyanPaketi } from '../src/vergi/beyanname.ts';
import { enflasyonDuzeltmesiHesapla, enflasyonDuzeltmesiKaydet, duzeltmeSarti } from '../src/defter/enflasyon.ts';
import { aktarimHazirla, aktarildiIsaretle, aktarimGeriAl } from '../src/musavir/aktarim.ts';
import { xmlOku, type XmlDugum } from '../src/ebelge/xml.ts';
import { imzaDogrula } from '../src/edefter/imza.ts';
import { testMuhru } from './yardim/muhur.ts';
const hepsi = (d: XmlDugum, ad: string): XmlDugum[] => [...(d.ad === ad ? [d] : []), ...d.cocuk.flatMap(c => hepsi(c, ad))];
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { firmaOku } from '../src/kartlar/firma.ts';

const kalem = (birimFiyat: bigint): FaturaKalemi => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n });

function kur(firma = {}) {
  const o = ortam(firma);
  const c = cariAc(o.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  return { ...o, c };
}

ornek(['vergi.edefter', 'E-DEFTER', 'e-defter-uyumluluk', 'VUK-186'], 'e-Defter: kilitsiz dönem reddedilir, yevmiye ve kebir GİB kurallarına uygun üretilir, mühür ve berat akışı', async () => {
  const { depo, defter, c } = kur({ binaNo: '1', postaKodu: '34710', telefon: '02160000000', eposta: 'info@lezzet.test', nace: '56.10.01', musavir: { ad: 'SMMM Deneme', sozlesme: 'SMMM sözleşmesi, 2026-01-01' } });
  const yaz: YazilimKimligi = { ureticiNo: '11111111110', uretici: 'Deneme Üretici', uygulama: 'Denk', surum: '1.0' };
  defter.kaydet({ tarih: '2026-09-01', aciklama: 'Eylül açılış', satirlar: [{ hesap: '102', borc: 500_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 500_000n }] }, mert);
  defter.kaydet({ tarih: '2026-10-01', aciklama: 'Sermaye', satirlar: [{ hesap: '102', borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-10-05', kalemler: [kalem(100_000n)] }, mert, simdi);
  assert.equal(onKontrol(depo, '2026-10').gecti, false);
  assert.throws(() => xbrlGlUret(depo, '2026-10', 'Y', simdi, yaz), hata('EDEFTER'));
  defter.donemKilitle('2026-09', mm, 'Eylül kapandı');
  defter.donemKilitle('2026-10', mm, 'Ekim kapandı');
  assert.throws(() => xbrlGlUret(depo, '2026-10', 'Y', simdi), hata('EDEFTER'), 'yazılım kimliği olmadan üretilmez');
  const y = xbrlGlUret(depo, '2026-10', 'Y', simdi, yaz);
  assert.equal(y.maddeSayisi, 2);
  assert.equal(y.gibOnayli, false);
  assert.equal(y.dosyaAdi, '1234567890-202610-Y-000000.xml');
  assert.deepEqual(edefterDogrula(y.xml, 'Y', y.dosyaAdi), []);
  const d = xmlOku(y.xml);
  assert.equal(hepsi(d, 'entryHeader').length, 2);
  assert.ok(hepsi(d, 'documentType').some(x => x.metin === 'invoice'));
  // Madde numarası yıl boyunca müteselsil: Eylül'de 1 madde var, Ekim 2'den başlar
  assert.deepEqual(hepsi(d, 'entryNumberCounter').map(x => x.metin), ['2', '3']);
  assert.equal(hepsi(d, 'uniqueID')[0]!.metin, 'YEV202610000001');
  assert.equal(hepsi(d, 'sourceApplication')[0]!.metin, '11111111110##Deneme Üretici##Denk##1.0');
  assert.equal(hepsi(d, 'organizationDescription')[0]!.metin, 'Kurum Unvanı');
  const k = xbrlGlUret(depo, '2026-10', 'K', simdi, yaz);
  assert.deepEqual(edefterDogrula(k.xml, 'K', k.dosyaAdi), []);
  assert.ok(hepsi(xmlOku(k.xml), 'entryHeader').length >= 4);
  // Bozuk belge yakalanır
  assert.ok(edefterDogrula(y.xml.replace('YEV202610000001', 'YEV20261000001'), 'Y').some(x => x.includes('uniqueID')));
  assert.ok(edefterDogrula(y.xml, 'Y', '9999999999-202610-Y-000000.xml').some(x => x.includes('Dosya adındaki')));
  const envX = envanterXml(depo, '2026-12-31', simdi, yaz);
  assert.deepEqual(edefterDogrula(envX.xml, 'E', envX.dosyaAdi), []);
  // Aylık: dördüncü ayın 14'ü (kurum); 14 Şubat 2027 pazar → 15 Şubat
  assert.equal(beratSonGunu({ hukukiYapi: 'limited' }, '2026-10'), '2027-02-15');
  assert.equal(beratSonGunu({ hukukiYapi: 'sahis' }, '2026-01'), '2026-05-11'); // 10 Mayıs 2026 pazar
  assert.equal(beratSonGunu({ hukukiYapi: 'limited' }, '2026-01'), '2026-05-14');
  // Geçici vergi dönemi tercihi: Ocak-Mart → Haziran (14 Haziran 2026 pazar → 15)
  assert.equal(beratSonGunu({ hukukiYapi: 'limited', eDefterYukleme: 'gecici-vergi' }, '2026-02'), '2026-06-15');
  assert.equal(beratSonGunu({ hukukiYapi: 'sahis', eDefterYukleme: 'gecici-vergi' }, '2026-03'), '2026-06-10');
  // Hesap dönemi son ayı: kurumlar Mayıs 14, gelir vergisi Nisan 10; geçici tercihinde Ekim-Kasım da buna bağlanır
  assert.equal(beratSonGunu({ hukukiYapi: 'limited' }, '2026-12'), '2027-05-14');
  assert.equal(beratSonGunu({ hukukiYapi: 'sahis' }, '2026-12'), '2027-04-12'); // 10 Nisan 2027 cumartesi
  assert.equal(beratSonGunu({ hukukiYapi: 'limited', eDefterYukleme: 'gecici-vergi' }, '2026-11'), '2027-05-14');
  // Sirkülerle uzatma (VUK Sirküleri 202: 30 Haziran 2026)
  assert.equal(beratSonGunu({ hukukiYapi: 'limited' }, '2026-02', [{ ad: 'e-Defter berat yükleme', donem: '2026-02', yeniSonGun: '2026-06-30', sirkuler: 'VUK-202' }]), '2026-06-30');
  assert.equal(edefterDizini('1234567890', '2026-10'), '1234567890/2026/10');
  const muhur: MaliMuhur = testMuhru();
  // GİB'i taklit eder: beratı aynen (bizim imzamızla) GIB- önekiyle döndürür.
  const gonderici: EDefterGonderici = { async yukle(p) { return { gibBeratlari: p.beratlar.map(b => ({ dosyaAdi: `GIB-${b.dosyaAdi}`, xml: b.xml })), zaman: '2026-11-15T10:00:00Z' }; } };
  // GİB yazılım uyumluluk onayı yokken gönderim reddedilir
  await assert.rejects(edefterGonder(depo, '2026-10', muhur, gonderici, mm, simdi), hata('UYUMLULUK'));
  const onay = { onayli: true, yazilim: yaz };
  // Test mührü 2026-12-09'dan geçerli: imza zamanı sertifika geçerliliği içinde olmalı
  const r = await edefterGonder(depo, '2026-10', muhur, gonderici, mm, new Date('2026-12-10T09:00:00Z'), onay);
  assert.equal(r.durum, 'berat-alindi');
  assert.deepEqual(r.dosyalar.map(d => d.dosyaAdi.replace(/\d{10,11}-/, '')), ['202610-Y-000000.xml', '202610-K-000000.xml', '202610-YB-000000.xml', '202610-KB-000000.xml', 'GIB-202610-YB-000000.xml', 'GIB-202610-KB-000000.xml']);
  for (const d of r.dosyalar) assert.ok(imzaDogrula(d.xml).gecerli, d.dosyaAdi);
  assert.equal(edefterKaydi(depo, '2026-10')!.yevmiyeOzet, xbrlGlUret(depo, '2026-10', 'Y', new Date('2026-12-10T09:00:00Z'), yaz).ozet);
  await assert.rejects(edefterGonder(depo, '2026-10', muhur, gonderici, mm, simdi, onay), hata('TEKRAR'));
  const env = envanterDefteri(depo, 2026);
  assert.ok(env.bilanco.dengede);
  assert.ok(env.kalanlar.some(k => k.hesap.startsWith('102')));
});

test('geçici vergi: kümülatif matrah + KKEG, önceki çeyrek ve peşin vergi mahsubu; yıllık KV ve asgari KV', () => {
  const { depo, defter, c } = kur();
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-02-01', kalemler: [kalem(10_000_000n)] }, mert, simdi);
  defter.kaydet({ tarih: '2026-02-10', aciklama: 'Ceza', satirlar: [{ hesap: '689', borc: 100_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 100_000n }] }, mert);
  const q1 = geciciVergiTaslagi(depo, 2026, 1);
  // kâr 100.000 − 1.000 = 99.000; + KKEG 1.000 = 100.000; %25 = 25.000
  assert.equal(q1.matrah, 10_000_000n);
  assert.equal(q1.hesaplanan, 2_500_000n);
  assert.throws(() => geciciVergiKaydet(depo, q1, mert), hata('YETKI'));
  geciciVergiKaydet(depo, q1, mm);
  assert.throws(() => geciciVergiKaydet(depo, q1, mm), hata('TEKRAR'));
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-05-01', kalemler: [kalem(4_000_000n)] }, mert, simdi);
  defter.kaydet({ tarih: '2026-05-02', aciklama: 'Müşterinin kestiği stopaj', satirlar: [{ hesap: '193.02', borc: 200_000n, alacak: 0n }, { hesap: c.alacakHesabi!, borc: 0n, alacak: 200_000n }] }, mert);
  geciciVergiOdemesi(defter, { donem: '2026-Ç1', tarih: '2026-05-17', tutar: 2_500_000n, karsiHesap: '102' }, mert);
  // Alt hesabı belirtilmemiş 193: kelimeye bakılmaz, mahsup edilmez, uyarılır.
  defter.kaydet({ tarih: '2026-05-20', aciklama: 'Peşin vergi', satirlar: [{ hesap: '193', borc: 50_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 50_000n }] }, mert);
  const q2 = geciciVergiTaslagi(depo, 2026, 2);
  assert.equal(q2.hesaplanan, 3_500_000n);
  assert.equal(q2.oncekiGeciciVergi, 2_500_000n);
  assert.equal(q2.pesinOdenenVergi, 200_000n);
  assert.equal(q2.odenecek, 800_000n);
  assert.ok(q2.notlar.some(n => n.includes('500,00 TL') && n.includes('193.01')));
  const y = yillikBeyanTaslagi(depo, 2026, { istisnalar: 13_000_000n });
  assert.equal(y.tur, 'kurumlar');
  assert.equal(y.matrah, 1_000_000n);
  assert.equal(y.hesaplanan, 250_000n);
  assert.equal(y.asgari, 1_400_000n); // (13.900.000 + 100.000) × %10
  assert.equal(y.tahakkukEden, 1_400_000n);
  assert.ok(y.iade > 0n);
  // İzin verilen istisna (iştirak kazancı) asgari matrahtan da düşülür; geçmiş yıl zararı düşülmez; teşvik indirimi asgari vergiden
  const y2 = yillikBeyanTaslagi(depo, 2026, { istisnaKalemleri: [{ kod: 'KVK-5/1-a', tutar: 10_000_000n }, { kod: 'KVK-5/1-e', tutar: 3_000_000n }], gecmisZarar: 500_000n, asgaridenIndirilecekTesvik: 100_000n });
  assert.equal(y2.matrah, 500_000n);
  assert.equal(y2.asgariAyrinti!.matrah, 4_000_000n); // 14.000.000 − 10.000.000
  assert.equal(y2.asgariAyrinti!.dusulmeyenIstisna, 3_000_000n);
  assert.equal(y2.asgari, 300_000n); // 400.000 − 100.000 teşvik
  assert.ok(y2.notlar.some(n => n.includes('Geçmiş yıl zararı')));
  // İlk üç hesap dönemi kapsam dışı (devirle kurulan hariç)
  const f = firmaOku(depo)!;
  depo.kartYaz('firma', 'firma', { ...f, iseBaslama: '2025-03-01' });
  const y3 = yillikBeyanTaslagi(depo, 2026, { istisnalar: 13_000_000n });
  assert.equal(y3.asgari, undefined);
  assert.equal(y3.tahakkukEden, 250_000n);
  depo.kartYaz('firma', 'firma', { ...f, iseBaslama: '2025-03-01', devirYoluylaKuruldu: true });
  assert.equal(yillikBeyanTaslagi(depo, 2026, { istisnalar: 13_000_000n }).asgari, 1_400_000n);
  depo.kartYaz('firma', 'firma', f);
  assert.equal(aylikBeyanPaketi(depo, '2026-02').kdv.odenecek, 2_000_000n);
});

test('gerçek kişi: geçici vergi %15, yıllık gelir vergisi tarifesi', () => {
  const { depo, defter, c } = kur({ vergiNo: '10000000146', hukukiYapi: 'sahis', defterTuru: 'isletme', eDefter: false, eFatura: false });
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-02-01', kalemler: [kalem(19_000_000n)] }, mert, simdi);
  assert.equal(geciciVergiTaslagi(depo, 2026, 1).oran, 15);
  const y = yillikBeyanTaslagi(depo, 2026);
  assert.equal(y.tur, 'gelir');
  assert.equal(y.hesaplanan, 2_850_000n);
});

test('enflasyon düzeltmesi: hesap ve şart; ertelenen yılda kayıt reddedilir, 2024 kaydı dengede', () => {
  const { depo, defter } = kur();
  const endeks = new Map([['2021-12', '1022.25'], ['2023-12', '3038.10'], ['2024-01', '3035.59'], ['2024-06', '3483.25'], ['2024-12', '3746.52'], ['2026-06', '5000.00'], ['2025-12', '4600.00'], ['2023-06', '2500.00']]);
  defter.kaydet({ tarih: '2024-01-10', aciklama: 'Sermaye', satirlar: [{ hesap: '102', borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  defter.kaydet({ tarih: '2024-06-15', aciklama: 'Demirbaş', satirlar: [{ hesap: '255', borc: 500_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 500_000n }] }, mert);
  const r = enflasyonDuzeltmesiHesapla(defter.fisler(), '2024-12-31', endeks);
  assert.equal(r.uygulanir, true);
  const d255 = r.satirlar.find(s => s.hesap === '255')!;
  assert.equal(d255.duzeltilmis, 537_791n); // 500.000 × 3746,52 / 3483,25
  assert.equal(duzeltmeSarti(endeks, '2024-12-31').saglanir, true);
  const f = enflasyonDuzeltmesiKaydet(depo, defter, '2024-12-31', endeks, mm)!;
  assert.ok(f.satirlar.some(s => s.hesap === '502'));
  assert.ok(f.satirlar.some(s => s.hesap === '658' || s.hesap === '648'));
  assert.equal(bakiyeleriCikar(defter.fisler(), '2024-01-01', '2024-12-31').dengede, true);
  assert.throws(() => enflasyonDuzeltmesiKaydet(depo, defter, '2026-06-30', endeks, mm), hata('ENFLASYON'));
  assert.match(enflasyonDuzeltmesiHesapla(defter.fisler(), '2026-06-30', endeks).notlar[0]!, /7571/);
  assert.throws(() => enflasyonDuzeltmesiHesapla(defter.fisler(), '2025-12-31', new Map([['2025-12', '1']])), hata('ENDEKS')); // kayıtlı 2024 düzeltmesinden sonra taban ay 2024-12
});

ornek(['musavir.aktarim'], 'aktarım: Luca dosyası, aktarılan tekrar gelmez, eksik hesap raporu, günlük birleştirme, geri alma', () => {
  const { depo, defter, c } = kur();
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: [kalem(100_000n)] }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: [kalem(50_000n)] }, mert, simdi);
  defter.kaydet({ tarih: '2026-11-03', aciklama: 'Kira', satirlar: [{ hesap: '770', borc: 10_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 10_000n }] }, mert);
  const p = aktarimHazirla(depo, 'luca', '2026-11-01', '2026-11-30');
  assert.equal(p.fisler.length, 3);
  assert.match(p.dosya, /^﻿Fiş No;Fiş Tarihi/);
  assert.match(p.dosya, /02\.11\.2026/);
  const eksik = aktarimHazirla(depo, 'zirve', '2026-11-01', '2026-11-30', { hedefHesaplar: new Set(['102', '770', '600']) });
  assert.equal(eksik.dosya, '');
  assert.ok(eksik.eksikHesaplar.includes('391.20'));
  const b = aktarimHazirla(depo, 'genel', '2026-11-01', '2026-11-30', { gunlukBirlestir: true });
  assert.equal(b.dosya.split('\r\n').filter(s => /satış faturaları \(2 adet\)/.test(s)).length, 3);
  aktarildiIsaretle(depo, p, mm, simdi);
  const p2 = aktarimHazirla(depo, 'luca', '2026-11-01', '2026-11-30');
  assert.equal(p2.fisler.length, 0);
  assert.equal(p2.atlanan.length, 3);
  aktarimGeriAl(depo, 'luca', [p.fisler[0]!], mm);
  assert.equal(aktarimHazirla(depo, 'luca', '2026-11-01', '2026-11-30').fisler.length, 1);
});
