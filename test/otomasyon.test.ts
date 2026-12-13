import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { nakitHesapAc, nakitHareketiKaydet } from '../src/kartlar/nakit.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { tevsikIhlalleri, tevsikCezasi, faturaTevsikUyarisi } from '../src/vergi/tevsik.ts';
import { kkegKalemi } from '../src/vergi/kkeg.ts';
import { tebligatKaydet, tebligatSureleri, tebligGunu, tebligatUyarilari, tebligatKapat } from '../src/vergi/tebligat.ts';
import { personelEkle, personelCikis, sgkBildirimleri, sgkBildirimiIsaretle } from '../src/bordro/bordro.ts';
import { gelenFaturaDenetle } from '../src/ebelge/gelenKontrol.ts';
import { eFaturaGecisi } from '../src/vergi/ebelgeGecis.ts';
import { kurFarkiHesapla, kurFarkiFaturasiKes } from '../src/belge/kurFarki.ts';
import { adatHesapla } from '../src/rapor/adat.ts';
import { uyarilariUret } from '../src/asistan/uyarilar.ts';
import { bildirimler } from '../src/genel/bildirim.ts';
import type { OkunanFatura } from '../src/ebelge/ubl.ts';

// Akıllı otomasyonlar (2026-12-11). Her beklenen değer elle hesaplandı; adımlar yorumda.

function kasali() {
  const o = ortam();
  const kasa = nakitHesapAc(o.depo, { tur: 'kasa', ad: 'Merkez kasa' }, mert, simdi);
  // Kasaya 200.000 TL sermaye girişi (ortaktan; 2 Kasım). Bu da sınırı aşan tahsilattır, testlerde tarih süzgeciyle ayrılır.
  nakitHareketiKaydet(o.depo, o.defter, { hesapKodu: kasa.kod, tarih: '2026-11-02', yon: 'giris', karsiHesap: '500', tutar: 20_000_000n, aciklama: 'Sermaye' }, mert);
  return { ...o, kasa };
}

ornek(['banka.tevsik', 'tevsik', 'TEVSIK_ZORUNLULUGU', 'VUK-MUK-355'], 'nakit sınırı: aynı gün aynı tedarikçiye 20.000 + 15.000 = 35.000 TL > 30.000 → ihlal, ceza asgari 35.000 TL, bildirim son günü 17.11', () => {
  const { depo, defter, kasa } = kasali();
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Toptan Un A.Ş.', vergiNo: '9876543217' }, mert, simdi);
  for (const tutar of [2_000_000n, 1_500_000n]) nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-10', yon: 'cikis', karsiHesap: t.borcHesabi!, tutar, aciklama: 'Un bedeli' }, mert);
  // Aynı gün başka bir kişiye tam 30.000 TL: sınırı aşmıyor (aşan değil, eşit).
  nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-10', yon: 'cikis', karsiHesap: '320', tutar: 3_000_000n, aciklama: 'Ambalaj' }, mert);
  const i = tevsikIhlalleri(depo, { bas: '2026-11-10', bit: '2026-11-10' });
  assert.equal(i.length, 1);
  // %10 × 35.000 = 3.500 TL; bilanço esası (birinci sınıf) 2026 asgari 35.000 TL → büyük olan 35.000 TL.
  // Bildirim: 10.11.2026 Salı'yı izleyen 5 iş günü: 11, 12, 13, 16, 17 Kasım → 17.11.2026.
  assert.deepEqual([i[0]!.neden, i[0]!.yon, i[0]!.nakit, i[0]!.ceza, i[0]!.bildirimSonGun], ['sinir', 'odeme', 3_500_000n, 3_500_000n, '2026-11-17']);
  assert.ok(bildirimler(depo).some(b => b.tur === 'tevsik' && b.sonTarih === '2026-11-17'));
  // Oransal ceza asgariyi geçince: 500.000 TL × %10 = 50.000 TL > 35.000 TL.
  assert.equal(tevsikCezasi(depo, '2026-11-10', 50_000_000n), 5_000_000n);
  // Fatura uyarısı: KDV dahil 30.000,01 TL aşar, 30.000,00 aşmaz.
  assert.ok(faturaTevsikUyarisi('2026-11-10', 3_000_001n, 'satis'));
  assert.equal(faturaTevsikUyarisi('2026-11-10', 3_000_000n, 'satis'), undefined);
});

ornek(['banka.tevsik', 'tevsik'], 'kira her tutarda bankadan: 5.000 TL kira kasadan ödenirse ihlal (neden kira)', () => {
  const { depo, defter, kasa } = kasali();
  nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-11', yon: 'cikis', karsiHesap: '770', tutar: 500_000n, aciklama: 'Kasım kirası' }, mert);
  const i = tevsikIhlalleri(depo, { bas: '2026-11-11', bit: '2026-11-11' });
  assert.deepEqual(i.map(x => [x.neden, x.nakit, x.ceza]), [['kira', 500_000n, 3_500_000n]]);
});

ornek(['vergi.kkeg', 'kkeg', 'KKEG_KALEMLERI', 'KVK-11'], 'KKEG: trafik cezası ve SGK gecikme zammı kasadan ödenince 689\'a yazılır; kira gideri dokunulmaz', () => {
  assert.equal(kkegKalemi('2026-11-10', 'Trafik cezası ödemesi')?.tur, 'para-cezasi');
  assert.equal(kkegKalemi('2026-11-10', 'SGK gecikme zammı', '770')?.tur, 'gecikme');
  assert.equal(kkegKalemi('2026-11-10', 'KDV vergi ziyaı cezası')?.tur, 'vergi-cezasi');
  assert.equal(kkegKalemi('2026-11-10', 'Ofis kirası'), undefined);
  assert.equal(kkegKalemi('2026-11-10', 'Trafik cezası', '120'), undefined, 'gider hesabı değilse dokunulmaz');
  const { depo, defter, kasa } = kasali();
  const f = nakitHareketiKaydet(depo, defter, { hesapKodu: kasa.kod, tarih: '2026-11-12', yon: 'cikis', karsiHesap: '770', tutar: 125_000n, aciklama: 'Trafik cezası' }, mert);
  assert.deepEqual(f.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['689', 125_000n, 0n], ['100.01', 0n, 125_000n]]);
  assert.ok(bildirimler(depo).some(b => b.tur === 'kkeg'));
});

ornek(['vergi.tebligat', 'e-tebligat-sureleri', 'TEBLIGAT_SURELERI', 'VUK-107-A'], 'e-tebligat: 2 Kasım kutuya düşen ihbarname 7 Kasım tebliğ; 30 gün 7 Aralık; ödeme emri 15 gün 22 Kasım Pazar → 23 Kasım', () => {
  const { depo } = ortam();
  const ih = tebligatKaydet(depo, { tur: 'ihbarname', kutuTarihi: '2026-11-02', kurum: 'Kadıköy VD', konu: 'KDV vergi ziyaı cezası', tutar: 1_000_000n }, mert);
  // 02.11 + 5 gün = 07.11.2026 (Cumartesi; tebliğ günü tatil olabilir, süre ondan işler).
  assert.equal(tebligGunu(ih), '2026-11-07');
  // 07.11 + 30 = 07.12.2026 Pazartesi (iş günü).
  assert.deepEqual(tebligatSureleri(ih).map(s => s.sonGun), ['2026-12-07', '2026-12-07', '2026-12-07']);
  const oe = tebligatKaydet(depo, { tur: 'odeme-emri', kutuTarihi: '2026-11-02', kurum: 'Kadıköy VD', konu: 'Ödeme emri' }, mert);
  // 07.11 + 15 = 22.11.2026 Pazar → izleyen iş günü 23.11.2026.
  assert.deepEqual(tebligatSureleri(oe).map(s => s.sonGun), ['2026-11-23']);
  const sg = tebligatKaydet(depo, { tur: 'sgk-ceza', kutuTarihi: '2026-11-02', kurum: 'SGK Kadıköy', konu: 'Geç işe giriş' }, mert);
  assert.deepEqual(tebligatSureleri(sg).map(s => s.sonGun), ['2026-11-23']);
  // Elden tebliğ: o gün işler; 10.11 + 30 = 10.12.2026 Perşembe.
  const el = tebligatKaydet(depo, { tur: 'ihbarname', kutuTarihi: '2026-11-10', elden: true, kurum: 'Kadıköy VD', konu: 'Usulsüzlük' }, mert);
  assert.equal(tebligatSureleri(el)[2]!.sonGun, '2026-12-10');
  // 18.11'de ödeme emri ve SGK için 5 gün kaldı: uyarı; ihbarnameler daha uzak (19 ve 22 gün).
  assert.equal(tebligatUyarilari(depo, '2026-11-18'), 2);
  assert.ok(bildirimler(depo).filter(b => b.tur === 'tebligat').every(b => b.onem === 'uyari'));
  // 22.11'de 1 gün kaldı: kritik.
  tebligatKapat(depo, sg.no, 'Ödendi');
  assert.equal(tebligatUyarilari(depo, '2026-11-22'), 1);
  assert.ok(bildirimler(depo).some(b => b.tur === 'tebligat' && b.onem === 'kritik'));
  assert.throws(() => tebligatKaydet(depo, { tur: 'yazi', kutuTarihi: '2026-11-02', kurum: 'VD', konu: 'Bilgi isteme', yaziSuresi: 0 }, mert), hata('SURE'));
});

ornek(['bordro.sgk-bildirim', 'sgk-bildirge', 'SGK_BILDIRIM', 'SGK-5510-8'], 'SGK: 1 Aralık işe giriş bildirgesi en geç 30 Kasım (inşaatta aynı gün); geç verilirse 33.030 TL ceza; ayrılış 10 gün', () => {
  const { depo } = ortam();
  const p = personelEkle(depo, { ad: 'Can Yılmaz', tckn: '10000000146', giris: '2026-12-01', brut: 5_000_000n }, mert);
  const b1 = sgkBildirimleri(depo, '2026-11-29');
  assert.deepEqual(b1.map(b => [b.tur, b.sonGun, b.durum]), [['giris', '2026-11-30', 'bekliyor']]);
  // 2 Aralık'ta verildi: geç; ceza = 2026 asgari brüt 33.030 TL × 1.
  sgkBildirimiIsaretle(depo, p.kod, 'giris', '2026-12-02', mm);
  const b2 = sgkBildirimleri(depo, '2026-12-03');
  assert.deepEqual(b2.map(b => [b.durum, b.ceza]), [['gec-verildi', 3_303_000n]]);
  // Çıkış 5 Aralık → son gün 15 Aralık; 16 Aralık'ta gecikti (ayrılışta bu tabloda ceza tutarı hesaplanmıyor).
  personelCikis(depo, p.kod, '2026-12-05', '4', mert);
  const c = sgkBildirimleri(depo, '2026-12-16').find(b => b.tur === 'cikis')!;
  assert.deepEqual([c.sonGun, c.durum, c.ceza], ['2026-12-15', 'gecikti', undefined]);
  const ins = personelEkle(depo, { ad: 'Ayşe Demir', tckn: '10000000078', giris: '2026-12-10', brut: 5_000_000n, sektor: 'insaat' }, mert);
  assert.equal(sgkBildirimleri(depo, '2026-12-01').find(b => b.personel === ins.kod)!.sonGun, '2026-12-10');
  // Uyarı kutusu: 3 gün kala.
  uyarilariUret(depo, '2026-12-08');
  assert.ok(bildirimler(depo).some(b => b.tur === 'sgk' && b.sonTarih === '2026-12-10'));
});

function okunan(ek: Partial<OkunanFatura> = {}): OkunanFatura {
  return {
    ettn: 'E1', no: 'ABC2026000000010', tarih: '2026-11-30', senaryo: 'TICARIFATURA', tip: 'SATIS', paraBirimi: 'TRY',
    satici: { vkn: '9876543217', unvan: 'Toptan Un A.Ş.' }, alici: { vkn: '1234567890', unvan: 'Lezzet Durağı Gıda Ltd. Şti.' },
    // 1.000 TL × %20 = 200 TL olmalı; faturada 190 TL yazılmış.
    kalemler: [{ aciklama: 'Un 50 kg', miktar: '1', birim: 'C62', birimFiyat: 100_000n, matrah: 100_000n, kdvOrani: 20n, kdv: 19_000n, tevkifat: 0n }],
    toplam: { matrah: 100_000n, kdv: 19_000n, tevkifat: 0n, odenecek: 119_000n }, uyarilar: [], ...ek,
  };
}

ornek(['ebelge.gelen-kontrol', 'fatura-itiraz-8-gun', 'TICARI_FATURA_YANIT', 'TTK-21'], 'gelen fatura: KDV 190 yerine 200 olmalı; 30 Kasım gelen ticari fatura için son gün 8 Aralık', () => {
  const { depo } = ortam();
  const k = gelenFaturaDenetle(depo, { ettn: 'E1', geldi: '2026-11-30T10:00:00Z', okunan: okunan() }, '2026-12-01');
  // 30.11 + 8 gün = 08.12.2026; 01.12'de 7 gün kaldı.
  assert.deepEqual([k.sonGun, k.kalanGun, k.bulgular.map(b => b.kod)], ['2026-12-08', 7, ['KDV']]);
  assert.match(k.yol, /programdan reddedebilirsiniz/);
  const yanlis = gelenFaturaDenetle(depo, { ettn: 'E2', geldi: '2026-11-30', okunan: okunan({ senaryo: 'TEMELFATURA', alici: { vkn: '1111111111', unvan: 'Başka' }, kalemler: [{ ...okunan().kalemler[0]!, kdv: 20_000n }], toplam: { matrah: 100_000n, kdv: 20_000n, tevkifat: 0n, odenecek: 120_000n } }) }, '2026-12-01');
  assert.deepEqual(yanlis.bulgular.map(b => b.kod), ['ALICI']);
  assert.match(yanlis.yol, /KEP/);
});

ornek(['ebelge.tur-kontrolu', 'efatura-esigi', 'EBELGE_ESIKLERI', 'VUK-GT-509'], 'e-Fatura eşiği 3 milyon TL: 2025 satışı 3,2 milyon → 1 Temmuz 2026 e-Fatura, 2027 e-Defter; 2,7 milyon %90 → yaklaşıyor', () => {
  const satis = (d: ReturnType<typeof ortam>, tarih: string, tutar: bigint) =>
    d.defter.kaydet({ tarih, aciklama: 'Satış', satirlar: [{ hesap: '120', borc: tutar, alacak: 0n }, { hesap: '600', borc: 0n, alacak: tutar }] }, mert);
  const a = ortam({ eFatura: false, eDefter: false });
  satis(a, '2025-06-01', 320_000_000n);
  const z = eFaturaGecisi(a.depo, '2026-03-01');
  assert.deepEqual([z.durum, z.eFaturaBaslangic, z.eDefterBaslangic], ['zorunlu', '2026-07-01', '2027-01-01']);
  const b = ortam({ eFatura: false, eDefter: false });
  // 2.700.000 ≥ 3.000.000 × %90 = 2.700.000 → yaklaşıyor
  satis(b, '2026-05-01', 270_000_000n);
  assert.equal(eFaturaGecisi(b.depo, '2026-11-30').durum, 'yaklasiyor');
  satis(b, '2026-06-01', 40_000_000n);
  // 3.100.000 > 3.000.000 → 2027-07-01 e-Fatura, 2028-01-01 e-Defter
  const g = eFaturaGecisi(b.depo, '2026-11-30');
  assert.deepEqual([g.durum, g.eFaturaBaslangic, g.eDefterBaslangic], ['gelecek-yil', '2027-07-01', '2028-01-01']);
  // İnternetten satışta eşik 500.000 TL
  assert.equal(eFaturaGecisi(b.depo, '2026-11-30', { internettenSatis: true }).esik, 50_000_000n);
  // e-Fatura kullanıcısı için gerekmez
  assert.equal(eFaturaGecisi(ortam().depo, '2026-11-30').durum, 'gerekmez');
});

ornek(['fatura.kur-farki', 'kur-farki-kdv', 'KDVK-24'], 'kur farkı: 1.200 EUR fatura kuru 36,5012 = 43.801,44 TL; tahsilat 37,0000 = 44.400 TL; fark 598,56 TL → matrah 498,80 + KDV 99,76', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Euro Gıda GmbH', vergiNo: '9876543217' }, mert, simdi);
  const r = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', paraBirimi: 'EUR', kur: { kur: '36.5012' }, kalemler: [{ aciklama: 'Lokum', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 20n }] }, mert, simdi);
  assert.equal(r.fatura.toplam.odenecek, 120_000n);
  const k = kurFarkiHesapla(depo, { fatura: r.fatura.no, tarih: '2026-12-05', dovizTutar: 120_000n, kur: '37.0000' });
  // 1.200 × 36,5012 = 43.801,44; 1.200 × 37 = 44.400,00; fark 598,56; matrah 598,56 × 100/120 = 498,80; KDV 99,76.
  assert.deepEqual([k.faturaTL, k.odenenTL, k.fark, k.kesen], [4_380_144n, 4_440_000n, 59_856n, 'biz']);
  assert.deepEqual(k.oranlar, [{ kdvOrani: 20n, matrah: 49_880n, kdv: 9_976n }]);
  const kes = kurFarkiFaturasiKes(depo, defter, { fatura: r.fatura.no, tarih: '2026-12-05', dovizTutar: 120_000n, kur: '37.0000' }, mert, new Date('2026-12-05T09:00:00Z'));
  assert.deepEqual([kes.sonuc.fatura.toplam.matrah, kes.sonuc.fatura.toplam.kdv, kes.sonuc.fatura.toplam.odenecek], [49_880n, 9_976n, 59_856n]);
  assert.ok(kes.sonuc.fis.satirlar.some(s => s.hesap === '646' && s.alacak === 49_880n));
  // Kur düşerse (36,0000 = 43.200 TL) fark 601,44 TL alıcı lehine: faturayı karşı taraf keser.
  assert.equal(kurFarkiHesapla(depo, { fatura: r.fatura.no, tarih: '2026-12-05', dovizTutar: 120_000n, kur: '36.0000' }).kesen, 'karsi');
});

ornek(['rapor.adat', 'ortak-adat', 'KVK-13'], 'adat: 100.000 TL 10 gün + 60.000 TL 21 gün = 2.260.000 TL·gün; %36,5 ile 2.260 TL faiz', () => {
  const { depo, defter } = ortam();
  defter.kaydet({ tarih: '2026-01-01', aciklama: 'Ortağa ödeme', satirlar: [{ hesap: '131', borc: 10_000_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 10_000_000n }] }, mert);
  defter.kaydet({ tarih: '2026-01-11', aciklama: 'Ortaktan iade', satirlar: [{ hesap: '102', borc: 4_000_000n, alacak: 0n }, { hesap: '131', borc: 0n, alacak: 4_000_000n }] }, mert);
  const a = adatHesapla(depo, { bas: '2026-01-01', bit: '2026-01-31', yillikOran: '36.5' });
  assert.deepEqual(a.dilimler.map(d => [d.bas, d.bit, d.gun, d.bakiye]), [['2026-01-01', '2026-01-10', 10, 10_000_000n], ['2026-01-11', '2026-01-31', 21, 6_000_000n]]);
  // 2.260.000 TL·gün × %36,5 / 365 = 2.260,00 TL
  assert.equal(a.faiz, 226_000n);
  assert.throws(() => adatHesapla(depo, { bas: '2026-01-01', bit: '2026-01-31', yillikOran: '0' }), hata('ORAN'));
  // Çeyrek sonu hatırlatması: 31 Mart'ta 131 bakiyesi 60.000 TL.
  uyarilariUret(depo, '2026-03-31');
  assert.ok(bildirimler(depo).some(b => b.tur === 'adat'));
});

ornek(['cari.varsayilanlar'], 'cari varsayılanları: ihracat müşterisinin istisna kodu (301) %0 kaleme gelir; kartta yoksa öneri çıkar', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Euro Gıda GmbH', vergiNo: '9876543217', istisnaKodu: '301', paraBirimi: 'EUR' }, mert, simdi);
  const r = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', paraBirimi: 'EUR', kur: { kur: '36.5012' }, kalemler: [{ aciklama: 'Lokum', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 0n, hesap: '601' }] }, mert, simdi);
  assert.equal(r.fatura.kalemler[0]!.istisnaKodu, '301');
  assert.ok(r.uyarilar.some(u => /varsayılan istisna kodu/.test(u)));
  const d = cariAc(depo, { tur: 'musteri', unvan: 'Yeni Müşteri Ltd.' }, mert, simdi);
  const r2 = satisFaturasiKes(depo, defter, { cariKodu: d.kod, tarih: '2026-11-30', paraBirimi: 'EUR', kur: { kur: '36.5012' }, kalemler: [{ aciklama: 'Lokum', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 0n, istisnaKodu: '301', hesap: '601' }] }, mert, simdi);
  assert.deepEqual(r2.oneriler?.map(o => [o.alan, o.deger]), [['paraBirimi', 'EUR'], ['istisnaKodu', '301']]);
});
