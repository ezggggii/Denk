import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { alisFaturasiKaydet, satisFaturasiKes } from '../src/belge/fatura.ts';
import { TEVKIFAT_ORANLARI } from '../src/cekirdek/kurallar.ts';
import { zipAc } from '../src/genel/xlsx.ts';
import { KDV1_TEVKIFAT_KODLARI, beyannamePaketi, iso88599, iso88599Oku, kdv1Hazirla, tutarYaz, vergiDairesiKodu } from '../src/vergi/ebeyanname.ts';

// e-Beyanname KDV1 dosyası (hizmet: vergi.beyanname). Rakamlar elle hesaplandı; şema GİB KDV1_45.xsd (test/veri/ebyn).
const SEMA = join(import.meta.dirname, 'veri', 'ebyn', 'KDV1_45.xsd');
const XMLLINT = spawnSync('xmllint', ['--version']).status === 0;
function semayaUygun(bayt: Uint8Array) {
  const d = join(mkdtempSync(join(tmpdir(), 'ebyn-')), 'b.xml');
  writeFileSync(d, bayt);
  const r = spawnSync('xmllint', ['--noout', '--schema', SEMA, d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
const kalem = (birimFiyat: bigint, ek: Record<string, unknown> = {}) => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...ek });
const deger = (xml: string, ad: string) => [...xml.matchAll(new RegExp(`<${ad}>([^<]*)</${ad}>`, 'g'))].map(m => m[1]);

ornek(['vergi.beyanname', 'vergi.kdv', 'tevkifat'], 'KDV1: normal + kısmi tevkifatlı satış, yurt içi alım; devreden çıkar ve dosya GİB şemasına uyar', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo, defter } = ortam({ telefon: '0216 555 12 34', eposta: 'muhasebe@lezzet.com.tr' });
  const plaza = cariAc(depo, { tur: 'musteri', unvan: 'Plaza Yönetimi A.Ş.', vergiNo: '9876543217', tevkifatIsTuru: 'temizlik' }, mert, simdi);
  const musteri = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe & Oğlu Gıda', vergiNo: '4567890128' }, mert, simdi);
  const tedarikci = cariAc(depo, { tur: 'tedarikci', unvan: 'Toptan Un San.', vergiNo: '1234567890' }, mert, simdi);
  // Temizlik 20.000 + KDV 4.000; tevkifat 4.000 × 9/10 = 3.600; satıcının beyan ettiği 400
  satisFaturasiKes(depo, defter, { cariKodu: plaza.kod, tarih: '2026-11-10', kalemler: [kalem(2_000_000n, { aciklama: 'Temizlik' })] }, mert, simdi);
  // %20: 10.000 → 2.000; %10: 5.000 → 500
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-11-12', kalemler: [kalem(1_000_000n), kalem(500_000n, { kdvOrani: 10n })] }, mert, simdi);
  // Alış 30.000 + KDV 6.000 (191.20)
  alisFaturasiKaydet(depo, defter, { no: 'TUN2026000000001', cariKodu: tedarikci.kod, tarih: '2026-11-15', kalemler: [kalem(3_000_000n, { aciklama: 'Un', hesap: '153' })] }, mert, simdi);

  const b = kdv1Hazirla(depo, '2026-11');
  const x = b.xml;
  assert.match(x, /^<\?xml version="1.0" encoding="ISO-8859-9"\?>\n<beyanname kodVer="KDV1_45" [^>]*xsi:noNamespaceSchemaLocation="KDV1_45.xsd" paraBirimi="TRY">/);
  assert.deepEqual(deger(x, 'vdKodu'), ['034272']); // Kadıköy VD
  assert.deepEqual([deger(x, 'alanKodu'), deger(x, 'telNo')], [['216'], ['5551234']]);
  assert.deepEqual(deger(x, 'soyadi'), ['Lezzet Durağı Gıda Ltd. Şti.']);
  // Tevkifatsız: %10 5.000/500, %20 10.000/2.000 → toplam 2.500
  assert.deepEqual(deger(x, 'tevkifatUygulanmayanIslemTuru'), ['1100', '1100']);
  assert.deepEqual(deger(x, 'vergiToplami'), ['2500.00']);
  // Kısmi: 612 temizlik, 20.000, %20, 9/10, vergi 400
  assert.match(x, /<kismiTevkifatUygulanan><kismiTevkifatUygulananIslemTuru>612<\/kismiTevkifatUygulananIslemTuru><matrah>20000.00<\/matrah><oran>20<\/oran><tevkifatOrani>9\/10<\/tevkifatOrani><vergi>400.00<\/vergi><\/kismiTevkifatUygulanan>/);
  // Toplam matrah 5.000 + 10.000 + 20.000 = 35.000; hesaplanan 2.500 + 400 = 2.900
  assert.deepEqual([deger(x, 'toplamMatrah'), deger(x, 'hesaplananKDV').slice(0, 1), deger(x, 'toplamKDV')], [['35000.00'], ['2900.00'], ['2900.00']]);
  // İndirim 108 = 6.000; oranlara göre dağılım %20 bedel 30.000 KDV 6.000
  assert.match(x, /<indirim><indirimTuru>108<\/indirimTuru><vergi>6000.00<\/vergi><\/indirim>/);
  assert.match(x, /<indirilecekKDVOD><indirimTuru>108<\/indirimTuru><oran>20<\/oran><bedel>30000.00<\/bedel><KDVTutari>6000.00<\/KDVTutari><\/indirilecekKDVOD>/);
  // 2.900 − 6.000 = −3.100 → ödenecek 0, devreden 3.100
  assert.deepEqual([deger(x, 'odenmesiGerekenKDV'), deger(x, 'sonrakiDonemeDevredenKDV'), deger(x, 'teslimVeHizmetleriTeskilEdenBedelAylik'), deger(x, 'krediKarti')],
    [['0.00'], ['3100.00'], ['35000.00'], ['0.00']]);
  // Ek: fatura bazında satır (e-Fatura = 1; tarih GGAAYYYY; satıcının beyan ettiği 400)
  assert.match(x, /<kismiTevkifatUygulananEk><vkn>9876543217<\/vkn><unvan>Plaza Yönetimi A.Ş.<\/unvan><faturaTuru>[12]<\/faturaTuru><faturaBelgeTarihi>10112026<\/faturaBelgeTarihi><seriSiraNo>[A-Z0-9]{16}<\/seriSiraNo><kismiTevkifatUygulananIslemTuru>612<\/kismiTevkifatUygulananIslemTuru><matrah>20000.00<\/matrah><oran>20<\/oran><hesaplananKDV>4000.00<\/hesaplananKDV><tevkifatOrani>9\/10<\/tevkifatOrani><vergi>400.00<\/vergi><\/kismiTevkifatUygulananEk>/);
  assert.deepEqual(b.ozet, { toplamMatrah: 3_500_000n, hesaplananKdv: 290_000n, indirimler: 600_000n, odenecek: 0n, sonrakiDevreden: 310_000n });
  assert.ok(b.uyarilar.some(u => /Kredi kartıyla/.test(u)));
  assert.equal(b.dosyaAdi, 'KDV1_1234567890_202611.xml');
  // Dosya ISO-8859-9: "Ş" 0xDE, "ğ" 0xF0; geri okununca aynı metin
  assert.ok(b.bayt.includes(0xde) && b.bayt.includes(0xf0));
  assert.equal(iso88599Oku(b.bayt), x);
  semayaUygun(b.bayt);
});

ornek(['vergi.beyanname', 'tevkifat', 'KDVK-9'], 'KDV1: tevkifatlı alışta tevkif edilen kısım 109, kalanı 108; dağılım tablosu boş bırakılır', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo, defter } = ortam({ telefon: '+90 216 555 12 34' });
  const musteri = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '4567890128' }, mert, simdi);
  const temizlikci = cariAc(depo, { tur: 'tedarikci', unvan: 'Pırıl Temizlik', vergiNo: '1234567890' }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-10-05', kalemler: [kalem(1_000_000n)] }, mert, simdi); // KDV 2.000
  // Alış temizlik 20.000 + 4.000 KDV; alıcı 3.600'ü tevkif eder (2 No.lu), satıcıya 400
  alisFaturasiKaydet(depo, defter, { no: 'PRL2026000000009', cariKodu: temizlikci.kod, tarih: '2026-10-06', kalemler: [kalem(2_000_000n, { aciklama: 'Temizlik', hesap: '770', tevkifatIsTuru: 'temizlik' })] }, mert, simdi);
  const b = kdv1Hazirla(depo, '2026-10', { krediKarti: 250_000n });
  // 108 = 4.000 − 3.600 = 400; 109 = 3.600; toplam 4.000; 2.000 − 4.000 → devreden 2.000
  assert.match(b.xml, /<indirimler><indirim><indirimTuru>108<\/indirimTuru><vergi>400.00<\/vergi><\/indirim><indirim><indirimTuru>109<\/indirimTuru><vergi>3600.00<\/vergi><\/indirim><\/indirimler><indirimlerToplami>4000.00<\/indirimlerToplami>/);
  assert.doesNotMatch(b.xml, /indirilecekKDVOD/);
  assert.deepEqual(deger(b.xml, 'sonrakiDonemeDevredenKDV'), ['2000.00']);
  assert.deepEqual(deger(b.xml, 'krediKarti'), ['2500.00']);
  assert.ok(!b.uyarilar.some(u => /Kredi kartıyla/.test(u)));
  semayaUygun(b.bayt);
});

ornek(['vergi.beyanname', 'vergi.kdv', 'KDVK'], 'KDV1: işlemsiz ay "beyanımYok"; şahıs firması TC kimlikle; eksik telefon ve bilinmeyen vergi dairesi reddedilir', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo } = ortam({ telefon: '05325551234', vergiNo: '10000000146', hukukiYapi: 'sahis', unvan: 'Ali Kaya', defterTuru: 'isletme', eDefter: false } as any);
  const b = kdv1Hazirla(depo, '2026-09');
  assert.match(b.xml, /<beyanimYok><\/beyanimYok>/);
  assert.match(b.xml, /<mukellef><soyadi>Kaya<\/soyadi><adi>Ali<\/adi><tcKimlikNo>10000000146<\/tcKimlikNo><alanKodu>532<\/alanKodu><telNo>5551234<\/telNo><\/mukellef>/);
  semayaUygun(b.bayt);
  const t = ortam({ telefon: undefined });
  assert.throws(() => kdv1Hazirla(t.depo, '2026-09'), hata('ALAN'));
  const v = ortam({ telefon: '2165551234', vergiDairesi: 'Uydurma' });
  assert.throws(() => kdv1Hazirla(v.depo, '2026-09'), hata('ALAN'));
});

ornek(['vergi.beyanname', 'TEVKIFAT_ORANLARI'], 'yardımcılar: vergi dairesi kodu, tutar biçimi, ISO-8859-9, ZIP paketi; tevkifat kodları tabloyla aynı', () => {
  assert.equal(vergiDairesiKodu('Kadıköy V.D.').kod, '034272');
  assert.equal(vergiDairesiKodu('BEŞİKTAŞ VERGİ DAİRESİ MÜDÜRLÜĞÜ').kod, '034251');
  assert.equal(vergiDairesiKodu('034251').kod, '034251');
  assert.equal(vergiDairesiKodu('yok böyle').kod, undefined);
  assert.deepEqual([tutarYaz(0n), tutarYaz(5n), tutarYaz(123_456_789n)], ['0.00', '0.05', '1234567.89']);
  assert.throws(() => tutarYaz(-1n), hata('BEYAN'));
  const i = iso88599('İĞŞıöç€');
  assert.deepEqual([...i.bayt], [0xdd, 0xd0, 0xde, 0xfd, 0xf6, 0xe7, 0x3f]);
  assert.deepEqual(i.eksik, ['€']);
  const p = beyannamePaketi([{ ad: 'KDV1_1234567890_202611.xml', bayt: iso88599('<a>Şş</a>').bayt }]);
  assert.equal(iso88599Oku(zipAc(p).get('KDV1_1234567890_202611.xml')!), '<a>Şş</a>');
  assert.throws(() => beyannamePaketi([{ ad: 'KDV1_şirket.xml', bayt: new Uint8Array() }]), hata('PAKET'));
  // Her tevkifat iş türünün KDV1 kodu var ve GİB'in oranı bizim tablomuzla aynı
  for (const [isTuru, pay] of TEVKIFAT_ORANLARI.gecerli('2026-11-30').deger) {
    assert.equal(KDV1_TEVKIFAT_KODLARI.get(isTuru)?.oran, `${pay}/10`, isTuru);
  }
});
