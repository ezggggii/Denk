import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, calisan, simdi, hata } from './yardim/ortam.ts';
import { cariAc, cariOku, cariler } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { ebelgeHazirla } from '../src/ebelge/entegrator.ts';
import { belgeEkle } from '../src/belge/kuyruk.ts';
import { xbrlGlUret, maddeNumaralari, edefterKaydi, edefterGonder, type YazilimKimligi } from '../src/edefter/edefter.ts';
import { stokDurumu, stokOku } from '../src/stok/stok.ts';
import { zipAc } from '../src/genel/xlsx.ts';
import { zipYaz } from '../src/genel/zip.ts';
import { tabloOku, esnekTutar, esnekTarih, hesapKoduCevir, baslikBul } from '../src/gecis/tablo.ts';
import { yevmiyeOku, beratOku, yevmiyeAkisOku } from '../src/gecis/edefterOku.ts';
import {
  acilisTaslagi, acilisKaydet, bakiyeListesiOku, mutabakat, yevmiyeTablosuIceAl, edefterIceAl, edefterAkisIceAl, carileriAktar, stoklariAktar,
  faturalariAktar, aktarilanFaturalar, hesapPlaniIceAl, aktarilanHesapAdi, devirMaddeNoYaz, miktarCevir, birimKodu,
} from '../src/gecis/gecis.ts';
import { tamPaket } from '../src/gecis/disa.ts';

const csv = (s: string) => tabloOku(s.trim());
const EDEFTER_FIRMA = { binaNo: '1', postaKodu: '34710', telefon: '02160000000', eposta: 'info@lezzet.test', nace: '56.10.01', musavir: { ad: 'SMMM Deneme', sozlesme: 'SMMM sözleşmesi, 2026-01-01' } };
const yaz: YazilimKimligi = { ureticiNo: '11111111110', uretici: 'Eski Program A.Ş.', uygulama: 'EskiMuhasebe', surum: '9.1' };

test('geçiş: tablo okuma yardımcıları (tutar, tarih, hesap kodu, miktar, birim)', () => {
  // Tutar: kuruş cinsinden elle
  assert.equal(esnekTutar('1.234,56'), 123_456n);
  assert.equal(esnekTutar('1234,5'), 123_450n);
  assert.equal(esnekTutar('1234.56'), 123_456n, 'Excel sayı hücresi');
  assert.equal(esnekTutar('1,234.56'), 123_456n, 'İngilizce yazım');
  assert.equal(esnekTutar('1.234'), 123_400n, 'tek nokta + 3 rakam binliktir');
  assert.equal(esnekTutar('(2.500,00)'), -250_000n);
  assert.equal(esnekTutar('2.500,00-'), -250_000n);
  assert.equal(esnekTutar('₺ 99,995'), 10_000n, '99,995 → 100,00 (yarım kuruş sıfırdan uzağa)');
  assert.equal(esnekTutar(''), 0n);
  assert.throws(() => esnekTutar('12a'), hata('GECIS'));
  assert.equal(esnekTarih('05.03.2026'), '2026-03-05');
  assert.equal(esnekTarih('5/3/2026'), '2026-03-05');
  assert.equal(esnekTarih('2026-03-05 00:00:00'), '2026-03-05');
  assert.throws(() => esnekTarih('31.02.2026'), hata('GECIS'));
  assert.deepEqual(hesapKoduCevir('120 01 001'), { kod: '120.01.001' });
  assert.deepEqual(hesapKoduCevir('320-01-005'), { kod: '320.01.005' });
  assert.ok('hata' in hesapKoduCevir('12001001'), 'ayraçsız kod tahmin edilmez');
  assert.deepEqual(hesapKoduCevir('12001001', new Map([['12001001', '120.01.001']])), { kod: '120.01.001' });
  assert.ok('hata' in hesapKoduCevir('999'), 'planda olmayan ana hesap');
  // Miktar ölçeği 10.000: 12,5 kg → 125.000
  assert.equal(miktarCevir('12,5'), 125_000n);
  assert.equal(miktarCevir('1.500'), 15_000_000n, '1.500 = bin beş yüz');
  assert.equal(miktarCevir('2.25'), 22_500n);
  assert.equal(birimKodu('Kg'), 'KGM'); assert.equal(birimKodu('Adet'), 'C62'); assert.equal(birimKodu('Şişe'), 'BO'); assert.equal(birimKodu('bilinmez'), undefined);
  // Başlık satırı, rapor başlığından sonra bulunur
  const t = csv('Lezzet Durağı Ltd.\nMizan raporu 2025\nHesap Kodu;Hesap Adı;Borç Bakiye;Alacak Bakiye\n100;Kasa;1,00;');
  assert.equal(baslikBul(t, ['hesapKodu', 'hesapAdi', 'borcBakiye', 'alacakBakiye']).satir, 2);
});

const BAKIYE_LISTESI = `
Hesap Kodu;Hesap Adı;Borç Bakiye;Alacak Bakiye
1;DÖNEN VARLIKLAR;127.500,00;
100;Kasa;5.000,00;
102;Bankalar;45.000,00;
102.01;Ziraat TL;30.000,00;
102.02;Garanti TL;15.000,00;
120.01.001;Yıldız Ltd.;12.500,00;
153;Ticari Mallar;20.000,00;
320.01.001;Ak Tedarik;;8.500,00
500;Sermaye;;50.000,00
570;Geçmiş Yıllar Kârları;;24.000,00
`;

ornek(['genel.gecis', 'THP'], 'geçiş: bakiye listesinden açılış fişi (elle hesap), kontrol raporu, hatalı listede hiçbir şey yazılmaz', () => {
  const { depo, defter } = ortam();
  const l = bakiyeListesiOku(csv(BAKIYE_LISTESI));
  // "1" grup satırı ve 102 (102.01 + 102.02 toplamı) atlanır: 8 yaprak hesap kalır
  assert.deepEqual(l.satirlar.map(s => s.hesap), ['100', '102.01', '102.02', '120.01.001', '153', '320.01.001', '500', '570']);
  const t = acilisTaslagi(depo, csv(BAKIYE_LISTESI), '2026-01-01');
  // Borç: 5.000 + 30.000 + 15.000 + 12.500 + 20.000 = 82.500,00; Alacak: 8.500 + 50.000 + 24.000 = 82.500,00
  assert.deepEqual(t.toplam, { borc: 8_250_000n, alacak: 8_250_000n });
  assert.deepEqual(t.hatalar, []);
  assert.deepEqual(t.uyarilar, []);
  assert.throws(() => acilisKaydet(depo, defter, t, calisan, {}, simdi), hata('YETKI'));
  const f = acilisKaydet(depo, defter, t, mert, {}, simdi);
  assert.equal(f.satirlar.length, 8);
  assert.equal(f.aciklama, '2026 yılı açılış fişi');
  assert.equal(aktarilanHesapAdi(depo, '102.01')?.ad, 'Ziraat TL');
  assert.equal(maddeNumaralari(depo, 2026).get(f.yevmiyeNo), 1, 'açılış yılın ilk maddesi');
  // İkinci açılış: aynı gün fiş var
  assert.throws(() => acilisKaydet(depo, defter, t, mert, {}, simdi), hata('GECIS'));
  // Kontrol: aynı liste ile tam tutar
  const m = mutabakat(depo, csv(BAKIYE_LISTESI), '2026-01-01', '2026-01-01');
  assert.equal(m.tutmayan.length, 0); assert.equal(m.tutan, 8);
  // Kasa 5.100,00 yazılmış liste: Denk 5.000,00 → fark -100,00 (Denk eksik)
  const m2 = mutabakat(depo, csv(BAKIYE_LISTESI.replace('100;Kasa;5.000,00', '100;Kasa;5.100,00')), '2026-01-01', '2026-01-01');
  assert.deepEqual(m2.tutmayan.map(x => [x.hesap, x.kaynak, x.denk, x.fark]), [['100', 510_000n, 500_000n, -10_000n]]);
  // Listede 102 üst satırı varken alt hesaplar toplanır: 102 → 102.01 + 102.02
  const m3 = mutabakat(depo, csv('Hesap Kodu;Bakiye\n102;45.000,00'), '2026-01-01', '2026-01-01');
  assert.equal(m3.satirlar.find(x => x.hesap === '102')!.fark, 0n);

  // Hatalı liste: dengesiz ve yıl başında gelir hesabı
  const { depo: d2, defter: f2 } = ortam();
  const bozuk = acilisTaslagi(d2, csv(BAKIYE_LISTESI.replace('570;Geçmiş Yıllar Kârları;;24.000,00', '570;Geçmiş Yıllar Kârları;;23.000,00') + '600;Yurt İçi Satışlar;;1.000,00'), '2026-01-01');
  assert.ok(bozuk.hatalar.some(h => h.hata.includes('gelir tablosu')));
  assert.ok(bozuk.hatalar.some(h => h.hata.includes('fark 1.000,00')), 'borç 82.500 - alacak 81.500 = 1.000');
  assert.throws(() => acilisKaydet(d2, f2, bozuk, mert, {}, simdi), hata('GECIS'));
  assert.equal(d2.fisler().length, 0);
});

ornek(['genel.gecis', 'yevmiye-madde-sirasi', 'VUK-215-219'], 'geçiş: yıl ortası devirde yevmiye madde numarası eski programın kaldığı yerden sürer', () => {
  const { depo, defter } = ortam();
  const t = acilisTaslagi(depo, csv(BAKIYE_LISTESI), '2026-07-01');
  assert.equal(t.girdi.aciklama, 'Önceki programdan devir (2026-07-01)');
  assert.throws(() => acilisKaydet(depo, defter, t, mert, {}, simdi), hata('DEVIR'), 'son madde numarası girilmeden yazılmaz');
  // Eski program Ocak-Haziran'da 57 madde verdi: Denk'in ilk maddesi 58
  const f = acilisKaydet(depo, defter, t, mm, { oncekiSonMaddeNo: 57 }, simdi);
  const g = defter.kaydet({ tarih: '2026-07-02', aciklama: 'Satış', satirlar: [{ hesap: '100', borc: 100n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 100n }] }, mert);
  const no = maddeNumaralari(depo, 2026);
  assert.equal(no.get(f.yevmiyeNo), 58); assert.equal(no.get(g.yevmiyeNo), 59);
  assert.throws(() => devirMaddeNoYaz(depo, 2026, 60, '2026-07-01', mert, 'elle', simdi), hata('DEVIR'), 'fiş yazıldıktan sonra devir değişmez');
  assert.equal(maddeNumaralari(depo, 2027).size, 0);
});

/** Eski programı taklit eden kaynak defter: Ocak 2 fiş, Şubat 1 fiş, Mart 1 fiş; her ay için GİB şemasında yevmiye dosyası. */
function eskiProgram() {
  const { depo, defter } = ortam(EDEFTER_FIRMA);
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217' }, mert, simdi);
  defter.kaydet({ tarih: '2026-01-01', aciklama: 'Açılış', satirlar: [{ hesap: '102', borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  defter.kaydet({ tarih: '2026-01-15', aciklama: 'Hizmet satışı', kaynakBelge: 'ABC2026000000001', satirlar: [{ hesap: c.alacakHesabi!, borc: 120_000n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 100_000n }, { hesap: '391', borc: 0n, alacak: 20_000n }] }, mert);
  defter.kaydet({ tarih: '2026-02-10', aciklama: 'Tahsilat', satirlar: [{ hesap: '102', borc: 120_000n, alacak: 0n }, { hesap: c.alacakHesabi!, borc: 0n, alacak: 120_000n }] }, mert);
  defter.kaydet({ tarih: '2026-03-05', aciklama: 'Kira', satirlar: [{ hesap: '770', borc: 30_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 30_000n }] }, mert);
  for (const ay of ['2026-01', '2026-02', '2026-03']) defter.donemKilitle(ay, mm, 'kapandı');
  const dosya = (ay: string) => { const y = xbrlGlUret(depo, ay, 'Y', simdi, yaz); return { ad: y.dosyaAdi, icerik: y.xml }; };
  return { depo, ocak: dosya('2026-01'), subat: dosya('2026-02'), mart: dosya('2026-03'), kebir: (() => { const k = xbrlGlUret(depo, '2026-01', 'K', simdi, yaz); return { ad: k.dosyaAdi, icerik: k.xml }; })() };
}

ornek(['genel.gecis', 'E-DEFTER', 'yevmiye-madde-sirasi'], 'geçiş: e-Defter yevmiye dosyalarından bütün fişler, alt hesap adları ve belge bilgisi aktarılır; dönem kilitlenir', () => {
  const eski = eskiProgram();
  const okunan = yevmiyeOku(eski.ocak.icerik);
  assert.equal(okunan.vergiNo, '1234567890'); assert.equal(okunan.donem, '2026-01'); assert.equal(okunan.maddeler.length, 2);
  assert.equal(okunan.uygulama, '11111111110##Eski Program A.Ş.##EskiMuhasebe##9.1');
  assert.deepEqual(okunan.maddeler[1]!.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['120.0001', 120_000n, 0n], ['600', 0n, 100_000n], ['391', 0n, 20_000n]]);
  assert.equal(okunan.maddeler[1]!.satirlar[0]!.altHesapAdi, 'Yıldız Ltd.');

  const { depo, defter } = ortam(EDEFTER_FIRMA);
  assert.throws(() => edefterIceAl(depo, defter, [eski.ocak], calisan, {}, simdi), hata('YETKI'));
  const r = edefterIceAl(depo, defter, [eski.subat, eski.ocak, eski.mart, eski.kebir], mert, { beratliDonemler: ['2026-01', '2026-02'] }, simdi);
  assert.deepEqual(r.donemler.map(d => [d.donem, d.ilkMadde, d.sonMadde, d.fis, d.beratli]), [['2026-01', 1, 2, 2, true], ['2026-02', 3, 3, 1, true], ['2026-03', 4, 4, 1, false]]);
  // Ocak borç toplamı: açılış 10.000,00 + satış 1.200,00 = 11.200,00
  assert.equal(r.donemler[0]!.borc, 1_120_000n);
  assert.ok(r.uyarilar.some(u => u.includes('büyük defter atlandı')));
  assert.ok(r.uyarilar.some(u => u.startsWith('2026-03: beratı bildirilmedi')));
  assert.equal(depo.fisler().length, 4);
  assert.equal(aktarilanHesapAdi(depo, '120.0001')?.ad, 'Yıldız Ltd.');
  assert.ok(['2026-01', '2026-02', '2026-03'].every(a => depo.kilitliDonemler().has(a)));
  assert.equal(edefterKaydi(depo, '2026-01')?.durum, 'berat-alindi');
  assert.equal(edefterKaydi(depo, '2026-01')?.disProgram, '11111111110##Eski Program A.Ş.##EskiMuhasebe##9.1');
  assert.equal(edefterKaydi(depo, '2026-03'), undefined);
  // Beratsız Mart Denk'ten yeniden üretilince madde numarası (4), alt hesap adı ve belge numarası eski dosyayla aynı
  const yeni = yevmiyeOku(xbrlGlUret(depo, '2026-03', 'Y', simdi, yaz).xml);
  assert.deepEqual(yeni.maddeler.map(m => [m.madde, m.tarih, m.aciklama]), [[4, '2026-03-05', 'Kira']]);
  const ocakYeni = yevmiyeOku(xbrlGlUret(depo, '2026-01', 'Y', simdi, yaz).xml);
  assert.equal(ocakYeni.maddeler[1]!.satirlar[0]!.belgeNo, okunan.maddeler[1]!.satirlar[0]!.belgeNo);
  assert.equal(ocakYeni.maddeler[1]!.satirlar[0]!.altHesapAdi, 'Yıldız Ltd.');
  // Aynı ay ikinci kez aktarılmaz
  assert.throws(() => edefterIceAl(depo, defter, [eski.ocak], mert, {}, simdi), (e: unknown) => hata('GECIS')(e) && /zaten 2 fiş var/.test((e as Error).message));
});

ornek(['genel.gecis', 'yevmiye-madde-sirasi'], 'geçiş: e-Defter yıl ortasından başlarsa devir numarası kendiliğinden yazılır; eksik ay ve başka VKN reddedilir', async () => {
  const eski = eskiProgram();
  // Yalnız Şubat ve Mart: Ocak'ın 2 maddesi eski programda kalır, Denk 3'ten sürer
  const { depo, defter } = ortam(EDEFTER_FIRMA);
  const r = edefterIceAl(depo, defter, [eski.subat, eski.mart], mert, {}, simdi);
  assert.ok(r.uyarilar.some(u => u.includes('ilk aktarılan madde 3')));
  const g = defter.kaydet({ tarih: '2026-04-01', aciklama: 'Nisan', satirlar: [{ hesap: '100', borc: 100n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 100n }] }, mert);
  assert.equal(maddeNumaralari(depo, 2026).get(g.yevmiyeNo), 5, 'Ocak 2 + Şubat 1 + Mart 1 → Nisan 5');
  // Ocak ve Mart var, Şubat yok: 2 → 4 boşluk
  const b = ortam(EDEFTER_FIRMA);
  assert.throws(() => edefterIceAl(b.depo, b.defter, [eski.ocak, eski.mart], mert, {}, simdi), (e: unknown) => /madde numarası 2 → 4/.test((e as Error).message));
  assert.equal(b.depo.fisler().length, 0, 'hata varsa hiçbir şey yazılmaz');
  // Başka firma
  const c = ortam({ ...EDEFTER_FIRMA, vergiNo: '4567890128' });
  assert.throws(() => edefterIceAl(c.depo, c.defter, [eski.ocak], mert, {}, simdi), (e: unknown) => /başka bir vergi numarasına ait/.test((e as Error).message));
  // Beratı önceki programda alınmış ay Denk'ten tekrar gönderilmez
  const d = ortam(EDEFTER_FIRMA);
  edefterIceAl(d.depo, d.defter, [eski.ocak], mert, { beratliDonemler: ['2026-01'] }, simdi);
  await assert.rejects(edefterGonder(d.depo, '2026-01', {} as never, {} as never, mert, simdi, { onayli: true, yazilim: yaz }), hata('TEKRAR'));
});

/** Metni verilen boyda bayt parçalarına böler (çok baytlı Türkçe harfler parça sınırında bölünür). */
function* parcala(x: string | Uint8Array, boy: number) {
  const b = typeof x === 'string' ? new TextEncoder().encode(x) : x;
  for (let i = 0; i < b.length; i += boy) yield b.subarray(i, i + boy);
}
/** Ocak dosyasının 2. maddesini (satış: 1.200,00) n kez tekrarlayan yevmiye; metin hiç bütün hâlde kurulmaz. */
function* sisirilmis(ocak: string, n: number) {
  const ilk = ocak.indexOf('<gl-cor:entryHeader>'), son = ocak.lastIndexOf('</gl-cor:entryHeader>') + '</gl-cor:entryHeader>'.length;
  const satis = ocak.slice(ocak.indexOf('<gl-cor:entryHeader>', ilk + 1), son);
  yield ocak.slice(0, ilk);
  for (let i = 1; i <= n; i++) yield satis.replace(/<gl-cor:entryNumberCounter([^>]*)>2</, `<gl-cor:entryNumberCounter$1>${i}<`);
  yield ocak.slice(son);
}

ornek(['genel.gecis', 'E-DEFTER'], 'geçiş: büyük e-Defter dosyası akışla okunur; sonuç bütün okumayla aynı, parça sınırları önemsiz', async () => {
  const eski = eskiProgram();
  const bayt = new TextEncoder().encode(eski.ocak.icerik);
  // 7 baytlık parçalar: etiketler ve "Yıldız"daki ı harfi parçalar arasında bölünür
  const r = await yevmiyeAkisOku(parcala(bayt, 7));
  assert.equal(r.tur, 'yevmiye');
  if (r.tur !== 'yevmiye') return;
  assert.deepEqual(r.yevmiye, yevmiyeOku(eski.ocak.icerik));
  assert.equal(r.bayt, bayt.length);
  assert.equal(r.ozet, createHash('sha256').update(bayt).digest('hex'));
  // Berat da akışla tanınır
  const gib = readFileSync(new URL('./veri/gib/1234567808-201804-YB-000000.xml', import.meta.url));
  const b = await yevmiyeAkisOku(parcala(gib, 1000));
  assert.deepEqual(b.tur === 'berat' && b.berat, { vergiNo: '1234567808', donem: '2018-04', tur: 'Y', kimlik: 'YEV201804000004' });
  // Kebir, ilk madde çözülmeden reddedilir; kesik dosya reddedilir
  await assert.rejects(yevmiyeAkisOku(parcala(eski.kebir.icerik, 4096)), /kebir/);
  await assert.rejects(yevmiyeAkisOku([eski.ocak.icerik.slice(0, eski.ocak.icerik.lastIndexOf('</gl-cor:entryHeader>'))]), hata('GECIS'));
  // 20.000 maddelik dosya: her madde 1.200,00 borç → toplam 20.000 × 1.200,00 = 24.000.000,00 TL
  const n = 20_000;
  const buyuk = await yevmiyeAkisOku(sisirilmis(eski.ocak.icerik, n));
  assert.equal(buyuk.tur === 'yevmiye' && buyuk.yevmiye.maddeler.length, n);
  if (buyuk.tur !== 'yevmiye') return;
  assert.equal(buyuk.yevmiye.maddeler.at(-1)!.madde, n);
  assert.equal(buyuk.yevmiye.maddeler.reduce((a, m) => a + m.satirlar.reduce((x, s) => x + s.borc, 0n), 0n), 2_400_000_000n);

  // Aktarım: bellekteki edefterIceAl ile aynı dönemler ve uyarılar
  const { depo, defter } = ortam(EDEFTER_FIRMA);
  const akis = (d: { ad: string; icerik: string }) => ({ ad: d.ad, akis: () => parcala(d.icerik, 512) });
  const s = await edefterAkisIceAl(depo, defter, [eski.subat, eski.ocak, eski.mart, eski.kebir].map(akis), mert, { beratliDonemler: ['2026-01', '2026-02'] }, simdi);
  assert.deepEqual(s.donemler.map(d => [d.donem, d.ilkMadde, d.sonMadde, d.fis, d.beratli]), [['2026-01', 1, 2, 2, true], ['2026-02', 3, 3, 1, true], ['2026-03', 4, 4, 1, false]]);
  assert.equal(s.donemler[0]!.borc, 1_120_000n);
  assert.ok(s.uyarilar.some(u => u.includes('büyük defter atlandı')));
  assert.equal(depo.fisler().length, 4);
  await assert.rejects(edefterAkisIceAl(depo, defter, [akis(eski.ocak)], calisan, {}, simdi), hata('YETKI'));
});

ornek(['genel.gecis', 'E-DEFTER'], 'geçiş: GİB örnek yevmiye beratı okunur (dönem, VKN, defter kimliği)', () => {
  const b = beratOku(readFileSync(new URL('./veri/gib/1234567808-201804-YB-000000.xml', import.meta.url), 'utf8'));
  assert.deepEqual(b, { vergiNo: '1234567808', donem: '2018-04', tur: 'Y', kimlik: 'YEV201804000004' });
});

ornek(['genel.gecis'], 'geçiş: yevmiye Excel\'i (Logo/Luca sütun adları) fişlere çevrilir; dengesiz fiş varsa hiçbiri yazılmaz', () => {
  const { depo, defter } = ortam();
  const dosya = `
Yevmiye Dökümü 01.03.2026 - 31.03.2026
Fiş No;Fiş Tarihi;Açıklama;Hesap Kodu;Borç;Alacak;Evrak No
12;05.03.2026;Kira ödemesi;770 01;25.000,00;;K-03
12;05.03.2026;Kira ödemesi;102.01;;25.000,00;K-03
13;06.03.2026;Satış;120-01-001;12.000,00;;ABC2026000000044
13;06.03.2026;Satış;600;;10.000,00;ABC2026000000044
13;06.03.2026;Satış;391;;2.000,00;ABC2026000000044`;
  const bozuk = yevmiyeTablosuIceAl(depo, defter, csv(dosya.replace('391;;2.000,00', '391;;1.999,99')), mert, {}, simdi);
  assert.deepEqual(bozuk.fisler, []);
  assert.ok(bozuk.hatalar.some(h => h.hata.includes('borç 12.000,00, alacak 11.999,99')));
  assert.equal(depo.fisler().length, 0);
  const r = yevmiyeTablosuIceAl(depo, defter, csv(dosya), mert, {}, simdi);
  assert.equal(r.fisler.length, 2);
  const [a, b] = depo.fisler();
  assert.deepEqual(a!.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['770.01', 2_500_000n, 0n], ['102.01', 0n, 2_500_000n]]);
  assert.equal(a!.kaynakBelge, 'K-03');
  assert.deepEqual(b!.satirlar.map(s => s.hesap), ['120.01.001', '600', '391']);
  assert.ok(r.uyarilar.some(u => u.includes("1 Ocak'tan başlamıyor")));
  // Aynı ay tekrar
  assert.ok(yevmiyeTablosuIceAl(depo, defter, csv(dosya), mert, {}, simdi).hatalar.some(h => h.hata.includes('zaten 2 fiş var')));
});

ornek(['genel.gecis', 'cari.hesap'], 'geçiş: cari listesi; eski muhasebe hesabı korunur, Denk\'in yeni carisi o numarayı atlar', () => {
  const { depo, defter } = ortam();
  const liste = `
Cari Kodu;Ünvanı;Vergi No;Vergi Dairesi;Muhasebe Kodu;Tipi;E-Mail
M001;Yıldız Ltd.;9876543217;Kadıköy;120.0001;Alıcı;muhasebe@yildiz.test
S001;Ak Tedarik A.Ş.;4567890128;Ümraniye;320 01 005;Satıcı;
M002;Ayşe Kaya;;;;;`;
  const r = carileriAktar(depo, csv(liste), mert, {}, simdi);
  assert.deepEqual(r.hatalar, []); assert.equal(r.eklenen, 3);
  const [y, a, k] = cariler(depo);
  assert.deepEqual([y!.unvan, y!.tur, y!.alacakHesabi, y!.eposta], ['Yıldız Ltd.', 'musteri', '120.0001', 'muhasebe@yildiz.test']);
  assert.deepEqual([a!.tur, a!.borcHesabi], ['tedarikci', '320.01.005']);
  // Hesabı verilmeyen müşteri: 120.0001 dolu olduğu için 120.0002
  assert.equal(k!.alacakHesabi, '120.0002');
  assert.equal(cariAc(depo, { tur: 'musteri', unvan: 'Yeni Müşteri' }, mert, simdi).alacakHesabi, '120.0003');
  // Aynı liste tekrar: vergi numaralılar atlanır, vergi numarasız yeniden açılır mı? Ayşe Kaya'nın hesabı yok, ikinci kart açılır (uyarı ekranda)
  const r2 = carileriAktar(depo, csv(liste), mert, {}, simdi);
  assert.deepEqual(r2.atlanan.map(x => x.neden), ['9876543217 vergi numaralı cari zaten var', '4567890128 vergi numaralı cari zaten var']);
  // Defterde kullanılmış ama cariye bağlı olmayan kod da atlanır
  const d = ortam();
  d.defter.kaydet({ tarih: '2026-01-01', aciklama: 'Açılış', satirlar: [{ hesap: '120.0001', borc: 100n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 100n }] }, mert);
  assert.equal(cariAc(d.depo, { tur: 'musteri', unvan: 'X' }, mert, simdi).alacakHesabi, '120.0002');
  void defter;
  // Başka cariye ait hesap verilemez: hatalı satır varsa hiçbiri açılmaz
  const e = carileriAktar(depo, csv('Unvan;Muhasebe Kodu;Vergi No\nZ Ltd.;120.0001;1111111114'), mert, {}, simdi);
  assert.equal(e.eklenen, 0); assert.ok(e.hatalar[0]!.hata.includes('zaten'));
});

ornek(['genel.gecis', 'stok.kart', 'VUK-274-275'], 'geçiş: stok kartları ve açılış stoku (miktar × birim maliyet, elle hesap)', () => {
  const { depo, defter } = ortam();
  defter.kaydet({ tarih: '2026-01-01', aciklama: 'Açılış', satirlar: [{ hesap: '153', borc: 750_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 750_000n }] }, mert);
  const liste = `
Stok Kodu;Stok Adı;Birim;KDV Oranı;Miktar;Birim Maliyet;Satış Fiyatı
ST01;Kahve 1 kg;Kg;%20;12,5;480,00;650,00
ST02;Fincan;Adet;20;40;37,50;`;
  const r = stoklariAktar(depo, csv(liste), mert, { acilisTarihi: '2026-01-01' }, simdi);
  assert.deepEqual(r.hatalar, []);
  // 12,5 × 480,00 = 6.000,00; 40 × 37,50 = 1.500,00; toplam 7.500,00 = 153 açılış bakiyesi → uyarı yok
  assert.equal(r.stokTutari, 750_000n); assert.deepEqual(r.uyarilar, []);
  assert.equal(stokOku(depo, 'ST01')!.birim, 'KGM'); assert.equal(stokOku(depo, 'ST01')!.satisFiyati, 65_000n);
  assert.deepEqual(stokDurumu(depo, 'ST01'), { miktar: 125_000n, tutar: 600_000n, ortalamaMaliyet: 48_000n });
  assert.equal(defter.fisler().length, 1, 'açılış stoku fiş yazmaz');
  // Maliyetsiz miktar reddedilir, hiçbir kart açılmaz
  const { depo: d2 } = ortam();
  const b = stoklariAktar(d2, csv('Stok Adı;Miktar\nÇay;5'), mert, { acilisTarihi: '2026-01-01' }, simdi);
  assert.ok(b.hatalar[0]!.hata.includes('birim maliyet')); assert.equal(stokOku(d2, 'S00001'), undefined);
});

ornek(['genel.gecis', 'UBL-TR', 'ubl-tr'], 'geçiş: toplu indirilen e-Fatura XML\'leri (ZIP) aktarılır, cari açılır, deftere yazılmaz, gelen kutusundan tekrar onaya düşmez', () => {
  // Satıcı (eski programdaki biz): satış faturası
  const s = ortam();
  const c = cariAc(s.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const f = satisFaturasiKes(s.depo, s.defter, { cariKodu: c.kod, tarih: '2026-03-02', kalemler: [{ aciklama: 'Danışmanlık', miktar: '1', birim: 'C62', birimFiyat: 1_000_000n, kdvOrani: 20n }] }, mert, simdi).fatura;
  const satisXml = ebelgeHazirla(s.depo, f.no, mert, simdi).xml;
  // Tedarikçinin bize kestiği fatura (biz alıcıyız)
  const t = ortam({ vergiNo: '4567890128', unvan: 'Ak Tedarik A.Ş.' });
  const bizCari = cariAc(t.depo, { tur: 'musteri', unvan: 'Lezzet Durağı Gıda Ltd. Şti.', vergiNo: '1234567890', eFatura: true }, mert, simdi);
  const af = satisFaturasiKes(t.depo, t.defter, { cariKodu: bizCari.kod, tarih: '2026-03-03', kalemler: [{ aciklama: 'Un', miktar: '10', birim: 'KGM', birimFiyat: 5_000n, kdvOrani: 1n }] }, mert, simdi).fatura;
  const alisXml = ebelgeHazirla(t.depo, af.no, mert, simdi).xml;

  const { depo, defter } = ortam();
  const ic = zipYaz([{ ad: 'iç/alis.xml', bayt: alisXml }]);
  const paket = zipYaz([{ ad: 'satis-faturalari/1.xml', bayt: satisXml }, { ad: 'gelen.zip', bayt: ic }, { ad: 'okuma.html', bayt: '<html/>' }]);
  const r = faturalariAktar(depo, [{ ad: 'portal.zip', icerik: paket }, { ad: 'yabanci.xml', icerik: satisXml.replaceAll('1234567890', '1111111114') }], mert, simdi);
  assert.equal(r.eklenen, 2);
  assert.deepEqual(r.acilanCari.map(x => x.split(' ').slice(1).join(' ')), ['Yıldız Ltd.', 'Ak Tedarik A.Ş.']);
  assert.ok(r.hatalar[0]!.hata.includes('bu firmaya ait değil'));
  const [alis, satis] = [aktarilanFaturalar(depo, 'alis')[0]!, aktarilanFaturalar(depo, 'satis')[0]!];
  // Satış: 10.000,00 + %20 KDV 2.000,00 = 12.000,00; alış: 10 × 50,00 = 500,00 + %1 KDV 5,00 = 505,00
  assert.deepEqual([satis.matrah, satis.kdv, satis.odenecek], [1_000_000n, 200_000n, 1_200_000n]);
  assert.deepEqual([alis.matrah, alis.kdv, alis.odenecek], [50_000n, 500n, 50_500n]);
  assert.equal(alis.cariKodu && cariOku(depo, alis.cariKodu)!.tur, 'tedarikci');
  assert.equal(defter.fisler().length, 0, 'faturalar deftere ikinci kez yazılmaz');
  // Tekrar: atlanır
  assert.equal(faturalariAktar(depo, [{ ad: 'portal.zip', icerik: paket }], mert, simdi).atlanan.length, 2);
  // Aynı alış faturası entegratörden gelen kutusuna düşerse mükerrer sayılır
  const k = belgeEkle(depo, { kanal: 'e-fatura', dosyaAdi: 'x.xml', icerik: alisXml }, simdi);
  assert.equal(k.durum, 'mukerrer'); assert.equal(k.mukerrerOlan, `gecis:4567890128:${af.no}`);
});

ornek(['genel.gecis'], 'geçiş: hesap planı listesi alt hesap adlarını saklar; grup satırları atlanır, plana uymayan kod reddedilir', () => {
  const { depo } = ortam();
  const r = hesapPlaniIceAl(depo, csv('Hesap Kodu;Hesap Adı\n1;DÖNEN VARLIKLAR\n102;BANKALAR\n102.01;Ziraat TL\n770.01.003;Kırtasiye Giderleri'), mert, {}, simdi);
  assert.equal(r.eklenen, 2); assert.equal(aktarilanHesapAdi(depo, '770.01.003')?.ad, 'Kırtasiye Giderleri');
  assert.equal(aktarilanHesapAdi(depo, '102'), undefined, 'ana hesap adı THP\'den gelir');
  const b = hesapPlaniIceAl(depo, csv('Hesap Kodu;Hesap Adı\n999.01;Uydurma'), mert, {}, simdi);
  assert.equal(b.eklenen, 0); assert.equal(b.hatalar[0]!.satir, 2);
});

ornek(['genel.cikis', 'kayit-tasinabilirligi', 'VUK-MUK-257', 'TTK-ARSIV', 'KVKK'], 'çıkış: tam dışa aktarım paketi her şeyi standart biçimde verir, sırları vermez; Denk\'in geçiş aracı paketi geri okur', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  defter.kaydet({ tarih: '2026-01-01', aciklama: '2026 yılı açılış fişi', satirlar: [{ hesap: '102', borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-02-02', kalemler: [{ aciklama: 'Danışmanlık', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 20n }] }, mert, simdi).fatura;
  ebelgeHazirla(depo, f.no, mert, simdi);
  depo.kartYaz('baglanti', 'nes', { kod: 'nes', tur: 'entegrator', ad: 'NES', acik: true, ayarlar: { kullanici: 'x' }, gizliAnahtar: 'COK-GIZLI-ANAHTAR' });
  depo.kartYaz('kullanici', 'u1', { id: 'u1', sifreOzeti: 'GIZLI-OZET' });
  assert.throws(() => tamPaket(depo, calisan, {}, simdi), hata('YETKI'));
  const p = tamPaket(depo, mert, { ekDosyalar: [{ ad: '1234567890-202601-YB-000000.xml', bayt: '<berat/>' }] }, simdi);
  assert.equal(p.dosyaAdi, 'denk-disa-aktarim-1234567890-2026-11-30.zip');
  const z = zipAc(p.zip);
  const adlar = [...z.keys()];
  for (const a of ['BENIOKU.txt', 'icindekiler.json', 'hesap-plani.csv', 'hesap-bakiyeleri-2026.csv', 'yevmiye.csv', 'cariler.csv', 'stoklar.csv', 'stok-hareketleri.csv', 'faturalar.csv', `faturalar/giden/${f.no}.xml`, 'denk-yedek.json', 'ekler/1234567890-202601-YB-000000.xml'])
    assert.ok(adlar.includes(a), `${a} pakette yok`);
  const metin = (a: string) => z.get(a)!.toString('utf8');
  // Sırlar yok
  const yedek = metin('denk-yedek.json');
  assert.ok(!yedek.includes('COK-GIZLI-ANAHTAR') && !yedek.includes('GIZLI-OZET') && yedek.includes('"gizliAnahtar": "***"'));
  assert.ok(JSON.parse(yedek).zincirSaglam);
  // İçindekiler: her dosyanın özeti doğru
  const ic = JSON.parse(metin('icindekiler.json')) as { dosyalar: { ad: string; sha256: string }[] };
  for (const d of ic.dosyalar) assert.equal(d.sha256, createHash('sha256').update(z.get(d.ad)!).digest('hex'), d.ad);
  // Yevmiye: açılış (2 satır) + satış faturası (120, 600, 391 = 3 satır) = 5 satır; madde numaraları 1 ve 2
  const yev = tabloOku(z.get('yevmiye.csv')!);
  assert.equal(yev.length, 6);
  assert.deepEqual(yev.slice(1).map(r => r[1]), ['1', '1', '2', '2', '2']);
  // Bakiyeler: 102 borç 10.000,00; 120 alt hesap borç 1.200,00
  const bak = tabloOku(z.get('hesap-bakiyeleri-2026.csv')!);
  assert.deepEqual(bak.find(r => r[0] === '102'), ['102', 'Bankalar', '10.000,00', '0,00', '10.000,00', '0,00']);
  assert.deepEqual(bak.find(r => r[0] === c.alacakHesabi)!.slice(0, 3), [c.alacakHesabi, 'Yıldız Ltd.', '1.200,00']);
  // Geri okuma: paketin CSV'leri Denk'in geçiş aracıyla başka bir Denk'e taşınır, bakiyeler birebir tutar
  const yeni = ortam();
  const cr = carileriAktar(yeni.depo, tabloOku(z.get('cariler.csv')!), mert, {}, simdi);
  assert.deepEqual(cr.hatalar, []); assert.equal(cariler(yeni.depo)[0]!.alacakHesabi, c.alacakHesabi);
  const yr = yevmiyeTablosuIceAl(yeni.depo, yeni.defter, yev, mert, {}, simdi);
  assert.deepEqual(yr.hatalar, []); assert.equal(yr.fisler.length, 2);
  assert.equal(mutabakat(yeni.depo, bak, '2026-01-01', '2026-12-31').tutmayan.length, 0);
  assert.ok(depo.denetimKayitlari().some(d => d.islem === 'tam dışa aktarım'));
});

test('zip: klasörlü ve Türkçe adlı dosyalar yazılıp geri okunur; geçersiz yol reddedilir', () => {
  const z = zipAc(zipYaz([{ ad: 'faturalar/gelen/Çağrı Şişman.xml', bayt: 'ğüşiöç' }, { ad: 'boş.txt', bayt: '' }]));
  assert.equal(z.get('faturalar/gelen/Çağrı Şişman.xml')!.toString('utf8'), 'ğüşiöç');
  assert.equal(z.get('boş.txt')!.length, 0);
  assert.throws(() => zipYaz([{ ad: '../x', bayt: '' }]));
  assert.throws(() => zipYaz([{ ad: 'a', bayt: '' }, { ad: 'a', bayt: '' }]));
});
