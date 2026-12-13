import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { personelEkle, personelGuncelle, personelCikis, bordroKaydet } from '../src/bordro/bordro.ts';
import { stopajKaydet } from '../src/vergi/muhtasar.ts';
import { muhsgkHazirla, sgkSicilParcala } from '../src/vergi/muhsgk.ts';
import { iseGirisXml, istenCikisXml, bildirgeSuresi } from '../src/bordro/sgkBildirge.ts';

// Muhtasar ve prim hizmet beyannamesi (MUHSGK_22) ve SGK işe giriş/çıkış dosyaları. Rakamlar elle hesaplandı (2026 asgari brüt 33.030 TL).
const XMLLINT = spawnSync('xmllint', ['--version']).status === 0;
function semayaUygun(bayt: Uint8Array) {
  const d = join(mkdtempSync(join(tmpdir(), 'ebyn-')), 'b.xml');
  writeFileSync(d, bayt);
  const r = spawnSync('xmllint', ['--noout', '--schema', join(import.meta.dirname, 'veri', 'ebyn', 'MUHSGK_22.xsd'), d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
const deger = (xml: string, ad: string) => [...xml.matchAll(new RegExp(`<${ad}>([^<]*)</${ad}>`, 'g'))].map(m => m[1]);

test('SGK işyeri sicil numarası parçaları (26 hane)', () => {
  const p = sgkSicilParcala('2 5123 01 01 0123456 034 01 55 000');
  assert.deepEqual(p, { mahiyet: '2', iskolu: '5123', yeniUnite: '01', eskiUnite: '01', siraNo: '0123456', il: '034', ilce: '01', kontrol: '55', araci: '000', sicil21: '251230101012345603401' });
  assert.throws(() => sgkSicilParcala('123'), hata('ALAN'));
});

function kur() {
  const o = ortam({ telefon: '0216 555 12 34', sgkSicil: '25123010101234560340155000' });
  const { depo } = o;
  const a = personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2026-01-01', brut: 3_303_000n }, mert);
  const b = personelEkle(depo, { ad: 'Ali Rıza Demir', tckn: '12345678950', giris: '2026-03-10', brut: 6_606_000n }, mert);
  personelGuncelle(depo, a.kod, { meslekKodu: '5223.08' }, mert);
  personelGuncelle(depo, b.kod, { meslekKodu: '2411.04', soyad: 'Demir' }, mert);
  const ev = cariAc(depo, { tur: 'tedarikci', unvan: 'Hasan Kaya', vergiNo: '10000000078', adres: 'Bağdat Cd. 5', il: 'İstanbul', ilce: 'Maltepe' }, mert, simdi);
  return { ...o, a, b, ev };
}

ornek(['vergi.muhtasar', 'vergi.beyanname', 'genel.bordro', 'MUHSGK'], 'MUHSGK: ücretliler (asgari ve diğer, ay içinde giriş), kira stopajı, damga 302, SGK satırları; şemaya uyar', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo, defter, a, b, ev } = kur();
  stopajKaydet(depo, { tarih: '2026-03-05', tur: 'kira-isyeri', aliciAd: 'Hasan Kaya', aliciVkn: ev.vergiNo!, brut: 2_000_000n, stopaj: 400_000n, muhtasarKodu: '041', belgeTuru: '5' });
  bordroKaydet(depo, defter, '2026-03', mm);
  const m = muhsgkHazirla(depo, '2026-03');
  const x = m.xml;
  semayaUygun(m.bayt);
  assert.equal(m.dosyaAdi, 'MUHSGK_1234567890_202603.xml');
  assert.match(x, /<beyanname kodVer="MUHSGK_22" /);
  assert.match(x, /<donem><tip>aylik<\/tip><yil>2026<\/yil><ay>3<\/ay><\/donem>/);
  // Ayşe: tam ay asgari ücret 33.030; GV ve damga asgari ücret istisnasıyla sıfır → 011
  // Ali: 10-31 Mart = 22 gün; 66.060 × 22/30 = 48.444,00; SGK %14 6.782,16 + işsizlik %1 484,44 → GV matrahı 41.177,40;
  //   GV %15 6.176,61 − asgari istisna (24.222 brüt → matrah 20.588,70, %15 3.088,31) = 3.088,30;
  //   damga 48.444 × 7,59‰ = 367,69 − 24.222 × 7,59‰ = 183,84 → 183,85 → 012
  assert.match(x, /<matrahBildirimi><turKodu>011<\/turKodu><gayrisafiTutar>33030.00<\/gayrisafiTutar><kesintiTutari>0.00<\/kesintiTutari><\/matrahBildirimi>/);
  assert.match(x, /<matrahBildirimi><turKodu>012<\/turKodu><gayrisafiTutar>48444.00<\/gayrisafiTutar><kesintiTutari>3088.30<\/kesintiTutari><\/matrahBildirimi>/);
  assert.match(x, /<matrahBildirimi><turKodu>041<\/turKodu><gayrisafiTutar>20000.00<\/gayrisafiTutar><kesintiTutari>4000.00<\/kesintiTutari><\/matrahBildirimi>/);
  assert.match(x, /<matrahBildirimi><turKodu>302<\/turKodu><gayrisafiTutar>81474.00<\/gayrisafiTutar><kesintiTutari>183.85<\/kesintiTutari><\/matrahBildirimi>/);
  // Toplamlar 302 hariç: 33.030 + 48.444 + 20.000 = 101.474; kesinti 3.088,30 + 4.000 = 7.088,30
  assert.deepEqual(deger(x, 'toplamGayrisafiTutar'), ['101474.00']);
  assert.deepEqual(deger(x, 'toplamKesintiTutari'), ['7088.30']);
  assert.deepEqual(deger(x, 'odenecek'), ['7088.30']);
  assert.deepEqual(deger(x, 'odenecekDamgaVergisi'), ['183.85']);
  assert.deepEqual(deger(x, 'tevkifatDamgaVergisi'), ['183.85']);
  // Kira ödemesi: gerçek kişi, adres cari kartından
  assert.match(x, /<odemeBildirimi><soyadi>Kaya<\/soyadi><adi>Hasan<\/adi><adres>Bağdat Cd. 5 Maltepe İstanbul<\/adres><tcKimlikNo>10000000078<\/tcKimlikNo><turKodu>041<\/turKodu><gayrisafiTutar>20000.00<\/gayrisafiTutar><odemeTur>5<\/odemeTur><odemeTarih>05032026<\/odemeTarih><kesintiTutari>4000.00<\/kesintiTutari><\/odemeBildirimi>/);
  // İşçi sayısı: 000 bir asgari ücretli, 001 bir diğer
  assert.match(x, /<calisanBilgileri><calisanBilgisi>000<\/calisanBilgisi><toplamCalisan>1<\/toplamCalisan>/);
  assert.match(x, /<calisanBilgileri><calisanBilgisi>001<\/calisanBilgisi><toplamCalisan>1<\/toplamCalisan><gelirVergisiMatrahi>41177.40<\/gelirVergisiMatrahi><auIstisnaGV>3088.31<\/auIstisnaGV><gelirVergisiKesintisi>3088.30<\/gelirVergisiKesintisi><auIstisnaDV>183.84<\/auIstisnaDV><damgaVergisiKesintisi>183.85<\/damgaVergisiKesintisi>/);
  // SGK: sicilin parçaları, ad/soyad, gün, giriş günü, meslek kodu
  const sgk = [...x.matchAll(/<sgkCalisanBilgisi>(.*?)<\/sgkCalisanBilgisi>/g)].map(r => r[1]!);
  assert.equal(sgk.length, 2);
  assert.match(sgk[0]!, /^<belgeMahiyet>A<\/belgeMahiyet><belgeTuru>01<\/belgeTuru><kanun>05510<\/kanun><isyeriYeniSubeKod>01<\/isyeriYeniSubeKod><isyeriEskiSubeKod>01<\/isyeriEskiSubeKod><isyeriSiraNo>0123456<\/isyeriSiraNo><isyeriIlKod>034<\/isyeriIlKod><isyeriAraciSiraNo>000<\/isyeriAraciSiraNo><tckno>10000000146<\/tckno><ad>Ayşe<\/ad><soyad>Yılmaz<\/soyad><gun>30<\/gun><hakEdilenUcret>33030.00<\/hakEdilenUcret>/);
  assert.match(sgk[1]!, /<ad>Ali Rıza<\/ad><soyad>Demir<\/soyad><gun>22<\/gun><hakEdilenUcret>48444.00<\/hakEdilenUcret><iseGirisGun>10<\/iseGirisGun><iseGirisAy>03<\/iseGirisAy><meslekKod>2411.04<\/meslekKod>/);
  assert.match(sgk[1]!, /<ilgiliDonemGvMatrah>41177.40<\/ilgiliDonemGvMatrah><hgv>6176.61<\/hgv><aUIstisnaGV>3088.31<\/aUIstisnaGV><gvKesinti>3088.30<\/gvKesinti><aUIstisnaDV>183.84<\/aUIstisnaDV><damgaVKesinti>183.85<\/damgaVKesinti>$/);
  assert.ok(m.uyarilar.some(u => u.includes('Ayşe Yılmaz: soyadı "Yılmaz"')));
  assert.equal(m.ozet.odenecek, 708_830n + 18_385n);
});

test('MUHSGK: eksik gün nedeni ve işten çıkış; nedeni olmayan çıkış ve adresi olmayan alıcı reddedilir', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo, defter, a, b } = kur();
  personelCikis(depo, b.kod, '2026-04-15', '3', mert);
  bordroKaydet(depo, defter, '2026-03', mm);
  bordroKaydet(depo, defter, '2026-04', mm, { [a.kod]: { gun: 25, eksikGunNedeni: '21' } });
  const m = muhsgkHazirla(depo, '2026-04');
  semayaUygun(m.bayt);
  const sgk = [...m.xml.matchAll(/<sgkCalisanBilgisi>(.*?)<\/sgkCalisanBilgisi>/g)].map(r => r[1]!);
  assert.match(sgk[0]!, /<gun>25<\/gun>.*<eksikGunSayisi>5<\/eksikGunSayisi><eksikGunNedeni>21<\/eksikGunNedeni>/);
  // Ali 1-15 Nisan: 15 gün, çıkış günü/ayı ve neden (3 istifa); kısmi ayda eksik gün yazılmaz
  assert.match(sgk[1]!, /<gun>15<\/gun>.*<istenCikisGun>15<\/istenCikisGun><istenCikisAy>04<\/istenCikisAy><istenCikisNedeni>3<\/istenCikisNedeni><meslekKod>/);
  assert.doesNotMatch(sgk[1]!, /eksikGun/);
  assert.throws(() => personelCikis(depo, a.kod, '2026-05-01', '99', mert), hata('ALAN'));

  // Adresi olmayan alıcıya stopajlı ödeme: dosya hazırlanmaz, hangi kayıt olduğu söylenir
  const { depo: d2, defter: f2 } = kur();
  stopajKaydet(d2, { tarih: '2026-03-05', tur: 'serbest-meslek', aliciAd: 'Av. Deniz Ak', brut: 1_000_000n, stopaj: 200_000n });
  bordroKaydet(d2, f2, '2026-03', mm);
  assert.throws(() => muhsgkHazirla(d2, '2026-03'), (e: any) => e.kod === 'ALAN' && /adresi zorunlu: Av\. Deniz Ak/.test(e.message));
});

test('MUHSGK: SGK sicil numarası yoksa ücretli beyan hazırlanmaz', () => {
  const { depo, defter } = ortam({ telefon: '0216 555 12 34' });
  personelEkle(depo, { ad: 'Ayşe Yılmaz', tckn: '10000000146', giris: '2026-01-01', brut: 3_303_000n }, mert);
  bordroKaydet(depo, defter, '2026-03', mm);
  assert.throws(() => muhsgkHazirla(depo, '2026-03'), (e: any) => e.kod === 'ALAN' && /SGK işyeri sicil/.test(e.message));
});

ornek(['genel.bordro', 'SGK-5510'], 'SGK işe giriş ve işten ayrılış XML (4A toplu yükleme biçimi)', () => {
  const { depo, defter, a, b } = kur();
  const g = iseGirisXml(depo, [b.kod]);
  assert.equal(g.dosyaAdi, 'SGK_ISEGIRIS_1234567890_20260310.xml');
  assert.match(g.xml, /<SGK4AISEGIRIS><ISYERI ISYERISICIL="251230101012345603401" ISYERIARACINO="000" ISYERIUNVAN="Lezzet Durağı Gıda Ltd. Şti." ISYERIADRES="Moda Cd. 1 Kadıköy İstanbul"\/><SIGORTALILAR>/);
  assert.match(g.xml, /<SIGORTALI TCKNO="12345678950" AD="Ali Rıza" SOYAD="Demir" ISEGIRISTARIHI="2026-03-10" SIGORTAKOLU="0" OZURLUKODU="H" ESKIHUKUMLU="H" OGRENIMKODU="0" MEZUNIYETYILI="0" MEZUNIYETBOLUMU="" CSGBISKOLU="0" MESLEKKODU="2411.04" GOREVKODU="2"\/>/);
  assert.equal(bildirgeSuresi('giris', '2026-03-10'), '2026-03-09');
  assert.equal(bildirgeSuresi('cikis', '2026-04-15'), '2026-04-25');

  bordroKaydet(depo, defter, '2026-03', mm);
  personelCikis(depo, b.kod, '2026-04-15', '4', mert);
  const c = istenCikisXml(depo, [b.kod]);
  // Önceki dönem (Mart, 22 gün, 48.444) ve bulunduğumuz dönem (Nisan 1-15: 66.060 × 15/30 = 33.030; önizlemeden)
  assert.match(c.xml, /<SIGORTALI TCKNO="12345678950" AD="Ali Rıza" SOYAD="Demir" ISTENCIKISTARIHI="2026-04-15" MESLEKKODU="2411.04" ISTENAYRILISNEDENI="4" CSGBISKOLU="0" UCRETYUZDEUSULU="H"><ONCEKIDONEM BELGETURU="1" HAKEDILENUCRET="48444.00" PRIMIKRAMIYE="0.00" EKSIKGUNSAYISI="0" EKSIKGUNNEDENI="0"\/><BULUNDUGUMUZDONEM BELGETURU="1" HAKEDILENUCRET="33030.00" PRIMIKRAMIYE="0.00" EKSIKGUNSAYISI="0" EKSIKGUNNEDENI="0"\/><\/SIGORTALI>/);
  // Meslek kodu olmayan personel: dosya hazırlanmaz
  personelGuncelle(depo, a.kod, { soyad: 'Yılmaz' }, mert);
  const { depo: d2 } = kur();
  const y = personelEkle(d2, { ad: 'Can Er', tckn: '10000000214', giris: '2026-05-01', brut: 3_303_000n }, mert);
  assert.throws(() => iseGirisXml(d2, [y.kod]), hata('ALAN'));
});
