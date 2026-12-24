import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { fazlaMesaiTutari, type FazlaMesaiGirdisi } from './tazminat.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import { BORDRO, BORDRO_EKLERI, SGK_BILDIRIM } from '../cekirdek/kurallar.ts';
import { tlYaz } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { ibanGecerli, tcknGecerli } from '../kartlar/kimlik.ts';
import { gelirVergisi } from '../vergi/hesaplayici.ts';
import { stopajKaydet } from '../vergi/muhtasar.ts';
import { ayinIzinleri } from './izin.ts';
import { avansMahsupPlani, avansMahsupYaz } from './avans.ts';
import { ayEkle, uygunluk6111, uygunlukEngelli, type TesvikUygunlugu } from './tesvikKurallari.ts';

/**
 * Bordro (hizmet: genel.bordro; GVK 61-63, 103, 23/18; 5510 s.K. 80-82; DVK). Brütten nete aylık ücret hesabı:
 *  SGK işçi primi ve işsizlik sigortası brütün (tavanla sınırlı) yüzdesi; gelir vergisi kümülatif matrah üzerinden ücret tarifesiyle;
 *  asgari ücrete isabet eden gelir ve damga vergisi istisnası (GVK 23/18, DVK 9 no.lu tablo); işveren primi ve hazine indirimi.
 * Sonuç muhasebeye 770 / 335-360-361 fişiyle, muhtasara stopaj kaydıyla geçer. Bütün oranlar BORDRO ve GELIR_VERGISI_TARIFESI
 * tablolarından okunur. Kapsam ve SGK teşvikleri (5510 dışındaki teşvikler) araştırma 13'te; burada yalnız 5 puanlık / 2 puanlık
 * hazine indirimi var.
 */
export interface Personel {
  kod: string; ad: string; tckn: string; giris: string; cikis?: string; brut: Kurus; imalat?: boolean; engelli?: boolean;
  /** İnşaat, tarım ve balıkçılıkta işe giriş bildirgesi en geç işe başlanan gün verilir (diğerlerinde bir gün önce). */
  sektor?: 'insaat' | 'tarim' | 'balikcilik';
  /** SGK'ya işe giriş ve işten ayrılış bildirgesinin verildiği gün (kullanıcı işaretler; e-Bildirge bağlantısı yok). */
  sgkGiris?: string; sgkCikis?: string;
  /** SGK bildirgeleri için (hizmet: genel.bordro). Ad ve soyad ayrı; verilmezse `ad`ın son kelimesi soyad sayılır. */
  soyad?: string;
  /** İŞKUR meslek kodu "9999.99" (işe giriş, işten ayrılış ve hizmet bildiriminde). */
  meslekKodu?: string;
  /** SGK belge türü (MUHSGK kod listesi, varsayılan "01" tüm sigorta kolları). */
  belgeTuru?: string;
  /** Düzenlemeye esas kanun (teşvik) kodu, 5 hane. Varsayılan "05510" (5 puanlık hazine indirimi; bordro bunu uygular). */
  kanun?: string;
  /** İşten ayrılış nedeni kodu (SGK/MUHSGK listesi, ör. "4" işverence fesih, "3" istifa). Çıkışta zorunlu. */
  cikisNedeni?: string;
  /** İşe giriş bildirgesi ek bilgileri (SGK 4A toplu XML). */
  ogrenim?: number; mezuniyetYili?: number; mezuniyetBolumu?: string; gorev?: number; eskiHukumlu?: boolean; sigortaKolu?: number; csgbIskolu?: number;
  /** SGK teşvik uygunluğu için (hizmet: bordro.tesvik, src/bordro/tesvik.ts). Kullanıcı işaretler; program SGK'ya sormaz. */
  dogumTarihi?: string; cinsiyet?: 'K' | 'E';
  /** İşe alındığı tarihten önceki 6 ayda hiçbir işyerinden prim ve hizmet belgesinde kayıtlı değil (6111 şartı). */
  issizAltiAy?: boolean;
  /** İŞKUR'a kayıtlı işsizler arasından işe alındı. */
  iskurKayitli?: boolean;
  /** İşe alındığı meslekte belge: mesleki yeterlik belgesi ya da mesleki ve teknik eğitim / İŞKUR işgücü yetiştirme kursu. */
  meslekiBelge?: 'yeterlik' | 'teknik';
  /** Bu kişi için 6111 desteğinden daha önce (başka işyerinde de) yararlanıldı. */
  tesvik6111Kullanildi?: boolean;
  /** İlave istihdam şartının sağlandığını kullanıcı / müşavir onayladı (işe girişten önceki 6 ayın bordrosu Denk'te yoksa). */
  ilaveIstihdam?: boolean;
  /** Yer altı işlerinde çalışıyor (yıllık izin dört gün fazla, 4857 md. 53). */
  yeralti?: boolean;
  /** Engellilik derecesi (sağlık kurulu raporu): 1 (%80+), 2 (%60-79), 3 (%40-59). GVK 31 indirimi bordroda uygulanır. */
  engellilikDerecesi?: 1 | 2 | 3;
  /** Emekli olup çalışıyor: SGDP (belge türü 02), işsizlik primi ve hazine indirimi yok. */
  emekli?: boolean;
  /** BES otomatik katılım kesintisi yapılır (45 yaş altı zorunlu katılım; cayan kişide kaldırılır). */
  bes?: boolean;
  /** Maaş haczi: icra dairesinin bildirdiği borç. Aylık kesinti net ücretin `oran` yüzdesi (İİK 83; nafaka dışında en çok 25). */
  icra?: { daire: string; dosyaNo: string; kalan: Kurus; oran?: number; nafaka?: boolean };
  /** Kimlik ve iletişim; ödeme listesi için IBAN. */
  iban?: string; telefon?: string; adres?: string; uyruk?: string;
  /** İş yerindeki görev ve departman (SGK `gorev` kodundan ayrı, serbest metin). */
  gorevAdi?: string; departman?: string;
  /** Ücret anlaşması: brüt ya da net (net anlaşmada brüt, nettenBrute ile bulunup kaydedilir). */
  ucretTuru?: 'brut' | 'net';
  sozlesme?: 'belirsiz' | 'belirli' | 'kismi';
  /**
   * Yıl içinde Denk'e geçilen personelin önceki aylardan devreden kümülatif gelir vergisi matrahı (eski bordro pusulasındaki
   * "kümülatif matrah"). `donem` devrin son ayı (YYYY-AA). Asgari ücret istisnasının kümülatifi verilmezse o aylar tam ay sayılarak hesaplanır.
   */
  kumulatifDevir?: { donem: string; matrah: Kurus; asgariMatrah?: Kurus };
}

const PER = 'personel', BORDRO_KART = 'bordro';
export const personeller = (depo: TamDepo) => depo.kartlar<Personel>(PER);
export function personelEkle(depo: TamDepo, p: Omit<Personel, 'kod'>, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Personeli işletme sahibi veya mali müşavir ekler');
  if (!tcknGecerli(p.tckn)) throw new DefterHatasi('VKN', 'T.C. kimlik numarası geçersiz');
  if (personeller(depo).some(x => x.tckn === p.tckn && !x.cikis)) throw new DefterHatasi('MUKERRER', 'Bu kişi zaten çalışıyor');
  // Bordro tabloları yalnız Denk'in hesapladığı yıllardan başlar. Eski yıllarda işe girmiş (devralınan) personelin bugünkü ücreti
  // tablodaki ilk yılın asgari ücretiyle denetlenir; yoksa 2020'de girmiş biri hiç eklenemiyordu.
  const ilk = BORDRO.tumu()[0]!.baslangic;
  const asgari = BORDRO.gecerli(p.giris < ilk ? ilk : p.giris).deger.asgariBrut;
  if (p.brut < asgari && p.sozlesme !== 'kismi') throw new DefterHatasi('TUTAR', 'Brüt ücret asgari ücretin altında olamaz (tam süreli çalışma)');
  personelAlanKontrol(p);
  const k: Personel = { ...p, kod: `P${String(depo.seriSonraki('personel')).padStart(4, '0')}` };
  depo.kartYaz(PER, k.kod, k);
  return k;
}

function personelAlanKontrol(p: Partial<Personel>) {
  if (p.iban !== undefined && !ibanGecerli(p.iban)) throw new DefterHatasi('ALAN', 'IBAN geçersiz');
  if (p.engellilikDerecesi !== undefined && ![1, 2, 3].includes(p.engellilikDerecesi)) throw new DefterHatasi('ALAN', 'Engellilik derecesi 1, 2 ya da 3');
  if (p.icra) {
    const o = p.icra.oran ?? 25;
    if (!p.icra.daire?.trim() || !p.icra.dosyaNo?.trim()) throw new DefterHatasi('ALAN', 'İcra dairesi ve dosya numarası gerekli');
    if (!(o > 0 && o <= (p.icra.nafaka ? 100 : 25))) throw new DefterHatasi('ALAN', 'Maaş haczi nafaka dışında net ücretin en çok dörtte biri (İİK 83)');
    if (p.icra.kalan < 0n) throw new DefterHatasi('TUTAR', 'İcra borcu eksi olamaz');
  }
  if (p.kumulatifDevir && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.kumulatifDevir.donem) || p.kumulatifDevir.matrah < 0n)) throw new DefterHatasi('ALAN', 'Kümülatif matrah devri: dönem YYYY-AA, tutar eksi olamaz');
}

/** Devreden kümülatif matrahlar (yalnız aynı yıl ve devrin son ayından sonraki ilk Denk bordrosu için). */
export function devirMatrahi(p: Personel, donem: string): { kumulatifMatrah: Kurus; kumulatifAsgariMatrah: Kurus } | undefined {
  const d = p.kumulatifDevir;
  if (!d || d.donem.slice(0, 4) !== donem.slice(0, 4) || d.donem >= donem) return undefined;
  if (d.asgariMatrah !== undefined) return { kumulatifMatrah: d.matrah, kumulatifAsgariMatrah: d.asgariMatrah };
  // Asgari ücret istisnasının kümülatifi: işe girişten (ya da ocaktan) devrin son ayına kadar her ay tam asgari ücret matrahı
  let a = 0n;
  const ilkAy = p.giris.slice(0, 4) === donem.slice(0, 4) ? Number(p.giris.slice(5, 7)) : 1;
  for (let ay = ilkAy; ay <= Number(d.donem.slice(5, 7)); ay++) {
    const t = `${donem.slice(0, 4)}-${String(ay).padStart(2, '0')}-15`, b = BORDRO.gecerli(t).deger;
    a += b.asgariBrut - yuzde(b.asgariBrut, b.sgkIsci) - yuzde(b.asgariBrut, b.issizlikIsci);
  }
  return { kumulatifMatrah: d.matrah, kumulatifAsgariMatrah: a };
}

export const MESLEK_KODU = /^\d{4}\.\d{2}$/;
/** SGK işten ayrılış nedeni kodları (GİB MUHSGK_22_Kodlar.xml istenCikisNedeni; SGK ile ortak liste). */
export const CIKIS_NEDENLERI: Readonly<Record<string, string>> = {
  '1': 'Deneme süreli iş sözleşmesinin işverence feshi', '2': 'Deneme süreli iş sözleşmesinin işçi tarafından feshi',
  '3': 'Belirsiz süreli iş sözleşmesinin işçi tarafından feshi (istifa)', '4': 'Belirsiz süreli iş sözleşmesinin işveren tarafından feshi',
  '5': 'Belirli süreli iş sözleşmesinin sona ermesi', '8': 'Emeklilik (yaşlılık) veya toptan ödeme', '9': 'Malulen emeklilik', '10': 'Ölüm',
  '11': 'İş kazası sonucu ölüm', '12': 'Askerlik', '13': 'Kadın işçinin evlenmesi', '14': 'Emeklilik için yaş dışında diğer şartların tamamlanması',
  '15': 'Toplu işçi çıkarma', '16': 'Nakil', '17': 'İşyerinin kapanması', '18': 'İşin sona ermesi', '19': 'Mevsim bitimi', '20': 'Kampanya bitimi',
  '21': 'Statü değişikliği', '22': 'Diğer nedenler', '23': 'İşçi tarafından zorunlu nedenle fesih', '24': 'İşçi tarafından sağlık nedeniyle fesih',
  '25': 'İşçi tarafından işverenin ahlak ve iyi niyet kurallarına aykırı davranışı nedeniyle fesih', '26': 'Disiplin kurulu kararı ile fesih',
  '27': 'İşveren tarafından zorunlu nedenlerle ve tutukluluk nedeniyle fesih', '28': 'İşveren tarafından sağlık nedeni ile fesih',
  '29': 'İşveren tarafından işçinin ahlak ve iyi niyet kurallarına aykırı davranışı nedeniyle fesih', '30': 'Vize süresinin bitimi',
  '32': '4046 s.K. 21. maddeye göre özelleştirme nedeniyle fesih', '33': 'Gazeteci tarafından sözleşmenin feshi',
  '34': 'İşyerinin devri, işin veya işyerinin niteliğinin değişmesi nedeniyle fesih', '35': 'Devlet memurluğuna geçiş', '38': 'Doğum nedeniyle işten ayrılma',
};

/** Personelin SGK bilgilerini günceller (meslek kodu, belge türü, kanun, ad/soyad ayrımı, işe giriş ek bilgileri). */
export function personelGuncelle(depo: TamDepo, kod: string, alanlar: Partial<Omit<Personel, 'kod' | 'tckn' | 'giris' | 'cikis' | 'cikisNedeni'>>, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Personeli işletme sahibi veya mali müşavir düzenler');
  const p = depo.kart<Personel>(PER, kod);
  if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${kod}`);
  if (alanlar.meslekKodu !== undefined && !MESLEK_KODU.test(alanlar.meslekKodu)) throw new DefterHatasi('ALAN', 'Meslek kodu "9999.99" biçiminde olmalı (İŞKUR meslek listesi)');
  if (alanlar.belgeTuru !== undefined && !/^\d{2}$/.test(alanlar.belgeTuru)) throw new DefterHatasi('ALAN', 'Belge türü 2 hane olmalı (ör. 01)');
  if (alanlar.kanun !== undefined && !/^\d{5}$/.test(alanlar.kanun)) throw new DefterHatasi('ALAN', 'Kanun kodu 5 hane olmalı (ör. 05510)');
  if (alanlar.ogrenim !== undefined && !(Number.isInteger(alanlar.ogrenim) && alanlar.ogrenim >= 0 && alanlar.ogrenim <= 7)) throw new DefterHatasi('ALAN', 'Öğrenim kodu 0-7');
  if (alanlar.gorev !== undefined && !(Number.isInteger(alanlar.gorev) && alanlar.gorev >= 1 && alanlar.gorev <= 6)) throw new DefterHatasi('ALAN', 'Görev kodu 1-6');
  if (alanlar.brut !== undefined) throw new DefterHatasi('ALAN', 'Ücret değişikliği bu yoldan yapılmaz');
  if (alanlar.dogumTarihi !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(alanlar.dogumTarihi) && alanlar.dogumTarihi < p.giris)) throw new DefterHatasi('ALAN', 'Doğum tarihi YYYY-AA-GG olmalı ve işe girişten önce olmalı');
  if (alanlar.cinsiyet !== undefined && alanlar.cinsiyet !== 'K' && alanlar.cinsiyet !== 'E') throw new DefterHatasi('ALAN', 'Cinsiyet K ya da E');
  if (alanlar.meslekiBelge !== undefined && alanlar.meslekiBelge !== 'yeterlik' && alanlar.meslekiBelge !== 'teknik') throw new DefterHatasi('ALAN', 'Mesleki belge: yeterlik ya da teknik');
  personelAlanKontrol(alanlar);
  const y: Personel = { ...p, ...alanlar };
  depo.kartYaz(PER, kod, y);
  return y;
}

/** İşten çıkış: tarih ve SGK ayrılış nedeni. Çıkış bildirgesi 10 gün içinde verilir (5510 s.K. 9). */
export function personelCikis(depo: TamDepo, kod: string, tarih: string, neden: string, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Çıkışı işletme sahibi veya mali müşavir yapar');
  const p = depo.kart<Personel>(PER, kod);
  if (!p) throw new DefterHatasi('PERSONEL', `Personel yok: ${kod}`);
  if (p.cikis) throw new DefterHatasi('TEKRAR', `${p.ad} ${p.cikis} tarihinde çıkmış`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || tarih < p.giris) throw new DefterHatasi('TARIH', 'Çıkış tarihi işe girişten önce olamaz');
  if (!CIKIS_NEDENLERI[neden]) throw new DefterHatasi('ALAN', `İşten ayrılış nedeni kodu tanınmadı: ${neden}`);
  const y: Personel = { ...p, cikis: tarih, cikisNedeni: neden };
  depo.kartYaz(PER, kod, y);
  return y;
}

export interface BordroGirdisi {
  brut: Kurus; gun?: number; kumulatifMatrah?: Kurus; kumulatifAsgariMatrah?: Kurus; ek?: Kurus; yemekNakit?: Kurus; imalat?: boolean; tarih: string;
  /** Uygulanan SGK teşviki (uygunluğu tesvik.ts denetler). 06111: kalan işveren hissesinin tamamı; 14857: alt sınır üzerinden kalan işveren hissesi. */
  tesvik?: '06111' | '14857';
  /** GVK 31 engellilik indirimi derecesi. */
  engellilik?: 1 | 2 | 3;
  /** Emekli çalışan: SGDP. */
  emekli?: boolean;
}
export interface BordroSatiri {
  brut: Kurus; sgkMatrahi: Kurus; sgkIsci: Kurus; issizlikIsci: Kurus; gvMatrahi: Kurus; hesaplananGv: Kurus; asgariGvIstisnasi: Kurus; gv: Kurus;
  hesaplananDamga: Kurus; asgariDamgaIstisnasi: Kurus; damga: Kurus; net: Kurus;
  sgkIsveren: Kurus; issizlikIsveren: Kurus; hazineIndirimi: Kurus; isverenMaliyeti: Kurus;
  /** 81/ı indirimi dışındaki SGK teşviki (Fon ya da Hazine karşılar; gider yazılmaz). */
  tesvikIndirimi?: Kurus; tesvikKanun?: '06111' | '14857';
  /** GV matrahından düşülen engellilik indirimi. */
  engellilikIndirimi?: Kurus;
  yeniKumulatifMatrah: Kurus; yeniKumulatifAsgariMatrah: Kurus; notlar: string[];
}

const yuzde = (t: Kurus, oran: number) => oranla(t, BigInt(Math.round(oran * 100)), 10_000n);
const binde = (t: Kurus, b: string) => { const [x, y = ''] = b.split('.'); return oranla(t, BigInt(x!) * 100n + BigInt(y.padEnd(2, '0').slice(0, 2)), 100_000n); };

/** Bir ayın bordrosu. `gun` 30 üzerinden çalışılan gün (eksik gün), kümülatif matrahlar yılbaşından önceki aylarınki. */
export function bordroHesapla(g: BordroGirdisi): BordroSatiri {
  const p = BORDRO.gecerli(g.tarih).deger;
  const yil = Number(g.tarih.slice(0, 4));
  const gun = g.gun ?? 30;
  if (gun < 0 || gun > 30) throw new DefterHatasi('GUN', 'Gün 0-30 arası olmalı');
  const notlar: string[] = [];
  // Nakit yemek bedeli: gelir vergisi (GVK 23/8) ve SGK (5510 md. 80) istisnaları ayrı tutarlarla hesaplanır.
  const asan = (gunluk: Kurus) => { const ist = BigInt(gun) * gunluk, y = g.yemekNakit ?? 0n; return y > ist ? y - ist : 0n; };
  const yemekFazla = asan(p.yemekGunluk), sgkYemekFazla = asan(p.sgkYemekGunluk);
  if (yemekFazla) notlar.push('Nakit yemek bedelinin gelir vergisi istisnasını aşan kısmı ücrete eklendi');
  if (sgkYemekFazla) notlar.push('Nakit yemek bedelinin SGK istisnasını aşan kısmı prime esas kazanca eklendi');
  const esas = oranla(g.brut, BigInt(gun), 30n) + (g.ek ?? 0n);
  const brut = esas + yemekFazla, sgkBrut = esas + sgkYemekFazla;
  const tavan = oranla(p.asgariBrut * BigInt(p.tavanKat), BigInt(gun), 30n);
  const sgkMatrahi = sgkBrut < tavan ? sgkBrut : tavan;
  if (sgkBrut > tavan) notlar.push('SGK prime esas kazanç tavanı uygulandı');
  const ekk = BORDRO_EKLERI.gecerli(g.tarih).deger;
  const sgkIsci = yuzde(sgkMatrahi, g.emekli ? ekk.sgdpIsci : p.sgkIsci), issizlikIsci = g.emekli ? 0n : yuzde(sgkMatrahi, p.issizlikIsci);
  if (g.emekli) notlar.push('Emekli çalışan: sosyal güvenlik destek primi (işçi %7,5, işveren %24,75); işsizlik primi ve hazine indirimi yok');
  // Engellilik indirimi (GVK 31) ücretin gelir vergisi matrahından düşülür; matrah eksiye inmez
  const engelIst = g.engellilik ? ekk.engellilik[g.engellilik] : 0n;
  const hamMatrah = brut - sgkIsci - issizlikIsci;
  const engellilikIndirimi = engelIst > hamMatrah ? (hamMatrah > 0n ? hamMatrah : 0n) : engelIst;
  if (engellilikIndirimi) notlar.push(`${g.engellilik}. derece engellilik indirimi ${tlYaz(engellilikIndirimi)} TL gelir vergisi matrahından düşüldü`);
  const gvMatrahi = hamMatrah - engellilikIndirimi;
  const kum = g.kumulatifMatrah ?? 0n;
  const hesaplananGv = gelirVergisi(kum + gvMatrahi, yil, true).vergi - gelirVergisi(kum, yil, true).vergi;
  // Asgari ücret istisnası: aynı günlere isabet eden asgari ücretin GV matrahı üzerinden, kendi kümülatifiyle
  const asgariBrut = oranla(p.asgariBrut, BigInt(gun), 30n);
  const asgariMatrah = asgariBrut - yuzde(asgariBrut, p.sgkIsci) - yuzde(asgariBrut, p.issizlikIsci);
  const akum = g.kumulatifAsgariMatrah ?? 0n;
  const asgariGvIstisnasi = gelirVergisi(akum + asgariMatrah, yil, true).vergi - gelirVergisi(akum, yil, true).vergi;
  const gv = hesaplananGv > asgariGvIstisnasi ? hesaplananGv - asgariGvIstisnasi : 0n;
  const hesaplananDamga = binde(brut, p.damgaBinde), asgariDamgaIstisnasi = binde(asgariBrut, p.damgaBinde);
  const damga = hesaplananDamga > asgariDamgaIstisnasi ? hesaplananDamga - asgariDamgaIstisnasi : 0n;
  const net = brut - sgkIsci - issizlikIsci - gv - damga;
  const sgkIsveren = yuzde(sgkMatrahi, g.emekli ? ekk.sgdpIsveren : p.sgkIsveren), issizlikIsveren = g.emekli ? 0n : yuzde(sgkMatrahi, p.issizlikIsveren);
  const hazinePuan = g.emekli ? 0 : g.imalat ? p.imalatIndirimi : p.hazineIndirimi;
  const hazineIndirimi = yuzde(sgkMatrahi, hazinePuan);
  if (hazinePuan) notlar.push(`Hazine indirimi (${hazinePuan} puan) primlerin süresinde ödenmesi ve borç olmaması şartıyla`);
  // Teşvik 81/ı indiriminden sonra kalan işveren hissesine uygulanır (5510 md. 81/ı, 4447 geç. 10, 4857 md. 30)
  let tesvikIndirimi = 0n;
  if (g.emekli && g.tesvik) notlar.push('Emekli (SGDP) çalışanda 6111 ve 14857 teşviki uygulanmaz');
  else if (g.tesvik === '06111') {
    tesvikIndirimi = sgkIsveren - hazineIndirimi;
    notlar.push('6111 teşviki: kalan işveren hissesi İşsizlik Sigortası Fonundan karşılanır; Fonun karşıladığı tutar gider yazılmaz');
  } else if (g.tesvik === '14857') {
    const altSinir = oranla(p.asgariBrut, BigInt(gun), 30n);
    tesvikIndirimi = yuzde(sgkMatrahi < altSinir ? sgkMatrahi : altSinir, p.sgkIsveren - hazinePuan);
    notlar.push('14857 engelli teşviki: alt sınır üzerinden kalan işveren hissesi Hazineden karşılanır; Hazinenin karşıladığı tutar gider yazılmaz');
  }
  return {
    brut, sgkMatrahi, sgkIsci, issizlikIsci, gvMatrahi, hesaplananGv, asgariGvIstisnasi, gv, hesaplananDamga, asgariDamgaIstisnasi, damga, net,
    sgkIsveren, issizlikIsveren, hazineIndirimi, isverenMaliyeti: brut + sgkIsveren + issizlikIsveren - hazineIndirimi - tesvikIndirimi,
    ...(g.tesvik && !g.emekli ? { tesvikIndirimi, tesvikKanun: g.tesvik } : {}), ...(engellilikIndirimi ? { engellilikIndirimi } : {}),
    yeniKumulatifMatrah: kum + gvMatrahi, yeniKumulatifAsgariMatrah: akum + asgariMatrah, notlar,
  };
}

/** Netten brüte: istenen nete ulaşan brütü ikili aramayla bulur (kuruş hassasiyetinde). */
export function nettenBrute(net: Kurus, g: Omit<BordroGirdisi, 'brut'>): Kurus {
  let alt = net, ust = net * 2n;
  while (bordroHesapla({ ...g, brut: ust }).net < net) ust *= 2n;
  while (alt < ust) { const o = (alt + ust) / 2n; if (bordroHesapla({ ...g, brut: o }).net < net) alt = o + 1n; else ust = o; }
  return alt;
}

/** Ayın kişi başı ekleri. `eksikGunNedeni` SGK eksik gün nedeni kodu (MUHSGK listesi, ör. "21" diğer ücretsiz izin, "1" istirahat). */
export interface BordroEki {
  gun?: number; ek?: Kurus; yemekNakit?: Kurus; eksikGunNedeni?: string;
  /** Bu ay netten en çok bu kadar avans düşülsün (verilmezse açık avansın tamamı, net kadar; 0 ise hiç). avans.ts */
  avansKesintisi?: Kurus;
  /** Fazla çalışma ve genel tatil çalışması (tazminat.ts fazlaMesaiTutari); tutarı ek ödemeye eklenir. */
  fazlaMesai?: FazlaMesaiGirdisi;
}
/**
 * `avans`: net ücretten düşülen personel avansı. `bes` BES katkı payı, `icra` maaş haczi; ikisi de netten düşülür.
 * Ödenecek = s.net − avans − bes − icra.
 */
export interface BordroKisi { personel: string; ad: string; s: BordroSatiri; gun?: number; eksikGunNedeni?: string; prim?: Kurus; avans?: Kurus; fazlaMesai?: { saat: number; tutar: Kurus }; bes?: Kurus; icra?: Kurus }
export const odenecekNet = (r: BordroKisi) => r.s.net - (r.avans ?? 0n) - (r.bes ?? 0n) - (r.icra ?? 0n);
export interface AylikBordro { donem: string; satirlar: BordroKisi[]; yevmiyeNo: number }
export const bordrolar = (depo: TamDepo) => depo.kartlar<AylikBordro>(BORDRO_KART);
export const bordroOku = (depo: TamDepo, donem: string) => depo.kart<AylikBordro>(BORDRO_KART, donem);

/**
 * Ayın bordrosunu kaydetmeden hesaplar (önizleme): o ay çalışan personel, yılbaşından kümülatif matrahlarla.
 * bordroKaydet aynı hesabı kullanır; ekranda görülen ile deftere yazılan aynıdır.
 */
export function bordroOnizle(depo: TamDepo, donem: string, ekler: Record<string, BordroEki> = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const [y, a] = donem.split('-').map(Number);
  const sonGun = `${donem}-${String(new Date(Date.UTC(y!, a!, 0)).getUTCDate()).padStart(2, '0')}`;
  const aktif = personeller(depo).filter(p => p.giris <= sonGun && (!p.cikis || p.cikis >= `${donem}-01`));
  const onceki = bordrolar(depo).filter(b => b.donem.startsWith(`${y}-`) && b.donem < donem);
  const ilkGun = `${donem}-01`, ayGun = Number(sonGun.slice(8));
  const tesvikUyarilari: string[] = [], mesaiUyarilari: string[] = [];
  const satirlar = aktif.map(p => {
    const kum = onceki.flatMap(b => b.satirlar).filter(x => x.personel === p.kod);
    const son = kum.at(-1)?.s;
    // Ay içinde giren/çıkan: tam ay 30 gün (SGK), kısmi ayda fiilen çalışılan takvim günü (en çok 30); ekler gun verirse o geçerli
    const bas = p.giris > ilkGun ? p.giris : ilkGun, bit = p.cikis && p.cikis < sonGun ? p.cikis : sonGun;
    const fiili = Math.round((Date.parse(bit) - Date.parse(bas)) / 86_400_000) + 1;
    const varsayilanGun = fiili >= ayGun ? 30 : Math.min(fiili, 30);
    const { eksikGunNedeni: elleNeden, avansKesintisi: _avans, fazlaMesai, ...e } = ekler[p.kod] ?? {};
    let fm: ReturnType<typeof fazlaMesaiTutari> | undefined;
    if (fazlaMesai) {
      const onceSaat = kum.reduce((t, x) => t + (x.fazlaMesai?.saat ?? 0), 0);
      fm = fazlaMesaiTutari(p.brut, sonGun, { ...fazlaMesai, yilIcindeOnceki: fazlaMesai.yilIcindeOnceki ?? onceSaat });
      if (fm.toplam) e.ek = (e.ek ?? 0n) + fm.toplam;
      mesaiUyarilari.push(...fm.uyarilar.map(u => `${p.ad}: ${u}`));
    }
    const ekk = BORDRO_EKLERI.gecerli(sonGun).deger;
    // Kayıtlı ücretsiz izin, rapor ve devamsızlık günleri (izin.ts) ekranda elle gün girilmediyse prim gününden düşer
    const iz = ayinIzinleri(depo, donem, p);
    const izinliGun = e.gun === undefined && iz.eksikGun ? (iz.eksikGun >= fiili ? 0 : Math.max(0, varsayilanGun - iz.eksikGun)) : undefined;
    const gun = e.gun ?? izinliGun ?? varsayilanGun;
    const eksikGunNedeni = elleNeden ?? (e.gun === undefined ? iz.eksikGunNedeni : undefined);
    // Kanun kodu 06111 ya da 14857 seçiliyse teşvik ancak bu ay uygunsa uygulanır; değilse 05510 ile hesaplanır ve uyarılır
    let tesvik: '06111' | '14857' | undefined;
    if (p.kanun === '06111' || p.kanun === '14857') {
      const u: TesvikUygunlugu = p.kanun === '06111' ? uygunluk6111(p, sonGun, ilaveIstihdamDurumu(depo, p, aktif.length)) : uygunlukEngelli(p, sonGun);
      if (u.durum === 'uygun') tesvik = p.kanun;
      else tesvikUyarilari.push(`${p.ad}: ${p.kanun} teşviki bu ay uygulanmadı (${[...u.gerekce.slice(-1), ...u.eksik].join('; ')}); 05510 ile hesaplandı`);
    }
    const s = bordroHesapla({ brut: p.brut, tarih: sonGun, ...(p.imalat ? { imalat: true } : {}), ...(p.engellilikDerecesi ? { engellilik: p.engellilikDerecesi } : {}), ...(p.emekli ? { emekli: true } : {}), ...(son ? { kumulatifMatrah: son.yeniKumulatifMatrah, kumulatifAsgariMatrah: son.yeniKumulatifAsgariMatrah } : devirMatrahi(p, donem) ?? {}), ...e, gun, ...(tesvik ? { tesvik } : {}) });
    const bes = p.bes && s.brut > 0n ? oranla(s.sgkMatrahi, BigInt(Math.round(ekk.besOran * 100)), 10_000n) : 0n;
    // Maaş haczi: net ücretin oranı kadar (BES'ten sonra kalan nete göre), en çok kalan borç
    let icra = 0n;
    if (p.icra && p.icra.kalan > 0n && s.net > bes) { const t = oranla(s.net - bes, BigInt(Math.round((p.icra.oran ?? 25) * 100)), 10_000n); icra = t < p.icra.kalan ? t : p.icra.kalan; }
    const r: BordroKisi = { personel: p.kod, ad: p.ad, s, gun, ...(eksikGunNedeni ? { eksikGunNedeni } : {}), ...(e.ek ? { prim: e.ek } : {}), ...(fm?.toplam ? { fazlaMesai: { saat: (fazlaMesai!.fazlaCalismaSaat ?? 0) + (fazlaMesai!.fazlaSureSaat ?? 0), tutar: fm.toplam } } : {}), ...(bes ? { bes } : {}), ...(icra ? { icra } : {}) };
    return r;
  });
  // İşe giriş bildirgesi verildi işareti olmayan personel: bordro hesaplanır ama uyarılır.
  const sgkUyarilari = aktif.filter(p => !p.sgkGiris).map(p => `${p.ad}: işe giriş bildirgesinin SGK'ya verildiği işaretlenmemiş (son gün ${sgkSonGun(p, 'giris')})`);
  return { sonGun, aktif, satirlar, sgkUyarilari, tesvikUyarilari, mesaiUyarilari };
}

/**
 * 6111 ilave istihdam şartı (4447 geç. 10/1): işe girişten önceki 6 ayın prim ve hizmet belgelerindeki sigortalı sayısı
 * ortalamasının üstünde çalıştırma. Ortalama Denk'teki bordrolardan bulunur; o 6 aydan önce de bordro varsa (firma Denk'i o
 * zamandan beri kullanıyor) bordrosu olmayan ay 0 kişi sayılır. Hiç veri yoksa kullanıcı onayı (ilaveIstihdam) geçerlidir.
 * Basitleştirme: bu ayın toplam sayısı ortalamanın üstündeyse sağlandı sayılır; kişi bazında sıralama SGK'nın hesabıdır (SMMM listesinde).
 */
export function ilaveIstihdamDurumu(depo: TamDepo, p: Personel, buAySayisi: number): boolean | undefined {
  const girisAy = p.giris.slice(0, 7);
  const aylar = [6, 5, 4, 3, 2, 1].map(n => ayEkle(`${girisAy}-01`, -n).slice(0, 7));
  const hepsi = bordrolar(depo);
  const eskiVeri = hepsi.some(b => b.donem < aylar[0]!);
  const sayilar = aylar.map(a => hepsi.find(b => b.donem === a)?.satirlar.filter(r => (r.gun ?? 30) > 0).length);
  if (sayilar.some(x => x === undefined) && !eskiVeri) return p.ilaveIstihdam;
  const ortalama = sayilar.reduce<number>((t, x) => t + (x ?? 0), 0) / 6;
  return buAySayisi > ortalama;
}

/**
 * SGK işe giriş ve işten ayrılış bekçisi (hizmet: bordro.sgk-bildirim; 5510 md. 8, 9, 102).
 * İşe giriş bildirgesi işe başlamadan en geç bir gün önce (inşaat, tarım, balıkçılıkta en geç başladığı gün), işten ayrılış
 * bildirgesi ayrılışı izleyen 10 gün içinde verilir. Geç ya da hiç verilmezse işe girişte sigortalı başına asgari ücret
 * tutarında idari para ceza doğar; 30 gün içinde kendiliğinden verilir ve ceza 15 günde ödenirse dörtte bire iner.
 * Program bildirgeyi SGK'ya göndermez; son günü söyler, verildi işareti konana kadar hatırlatır.
 */
export interface SgkBildirimDurumu { personel: string; ad: string; tur: 'giris' | 'cikis'; sonGun: string; verildi?: string; durum: 'bekliyor' | 'gecikti' | 'zamaninda' | 'gec-verildi'; ceza?: Kurus; metin: string }

export function sgkSonGun(p: Personel, tur: 'giris' | 'cikis'): string {
  const k = SGK_BILDIRIM.gecerli(tur === 'giris' ? p.giris : p.cikis!).deger;
  const ekle = (t: string, n: number) => new Date(Date.parse(t) + n * 86_400_000).toISOString().slice(0, 10);
  if (tur === 'cikis') return ekle(p.cikis!, k.ayrilisGun);
  return p.sektor && k.ayniGunSektorler.includes(p.sektor) ? p.giris : ekle(p.giris, -k.iseGirisOnceGun);
}

export function sgkBildirimleri(depo: TamDepo, bugun: string): SgkBildirimDurumu[] {
  const r: SgkBildirimDurumu[] = [];
  for (const p of personeller(depo)) for (const tur of ['giris', 'cikis'] as const) {
    if (tur === 'cikis' && !p.cikis) continue;
    const sonGun = sgkSonGun(p, tur), verildi = tur === 'giris' ? p.sgkGiris : p.sgkCikis;
    const durum = verildi ? (verildi <= sonGun ? 'zamaninda' : 'gec-verildi') : bugun > sonGun ? 'gecikti' : 'bekliyor';
    if (durum === 'zamaninda') continue;
    const tarih = tur === 'giris' ? p.giris : p.cikis!;
    // Asgari ücret tablosu olmayan eski yıllarda tahmini ceza yazılmaz (bildirim yine gösterilir)
    const cezaTablosu = BORDRO.tumu().some(k => k.baslangic <= tarih && (!k.bitis || tarih <= k.bitis));
    const ceza = tur === 'giris' && durum !== 'bekliyor' && cezaTablosu ? BORDRO.gecerli(tarih).deger.asgariBrut * BigInt(SGK_BILDIRIM.gecerli(tarih).deger.iseGirisCezaKat) : undefined;
    const ad = tur === 'giris' ? 'İşe giriş bildirgesi' : 'İşten ayrılış bildirgesi';
    const metin = durum === 'bekliyor' ? `${p.ad}: ${ad} en geç ${sonGun} günü SGK'ya verilmeli` :
      durum === 'gecikti' ? `${p.ad}: ${ad} süresi ${sonGun} günü doldu; hemen verin${ceza ? ` (ceza ${tlYaz(ceza)} TL; 30 gün içinde kendiliğinden verilir ve 15 günde ödenirse dörtte bire iner)` : ''}` :
      `${p.ad}: ${ad} ${verildi} günü geç verildi${ceza ? `; ${tlYaz(ceza)} TL idari para cezası gelebilir` : ''}`;
    r.push({ personel: p.kod, ad: p.ad, tur, sonGun, ...(verildi ? { verildi } : {}), durum, ...(ceza ? { ceza } : {}), metin });
  }
  return r.sort((a, b) => a.sonGun.localeCompare(b.sonGun));
}

/** Bildirgenin SGK'ya verildiğini işaretler. */
export function sgkBildirimiIsaretle(depo: TamDepo, kod: string, tur: 'giris' | 'cikis', tarih: string, kim: Kullanici): Personel {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'SGK bildirimini işletme sahibi veya mali müşavir işaretler');
  const p = depo.kart<Personel>(PER, kod);
  if (!p) throw new DefterHatasi('BULUNAMADI', `Personel yok: ${kod}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${tarih}`);
  if (tur === 'cikis' && !p.cikis) throw new DefterHatasi('CIKIS', 'Personelin çıkış tarihi yok');
  const y: Personel = { ...p, ...(tur === 'giris' ? { sgkGiris: tarih } : { sgkCikis: tarih }) };
  depo.kartYaz(PER, kod, y);
  return y;
}

/** Ayın bordrosunu hesaplar, tahakkuk fişini ve stopaj kayıtlarını yazar. Mali müşavir. */
export function bordroKaydet(depo: TamDepo, defter: Defter, donem: string, kim: Kullanici, ekler: Record<string, BordroEki> = {}): { bordro: AylikBordro; fis: Fis } {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Bordroyu mali müşavir kesinleştirir');
  if (depo.kart(BORDRO_KART, donem)) throw new DefterHatasi('TEKRAR', `${donem} bordrosu zaten var`);
  const { sonGun, aktif, satirlar } = bordroOnizle(depo, donem, ekler);
  if (!aktif.length) throw new DefterHatasi('PERSONEL', 'Bu ayda çalışan personel yok');
  // Bütün ay ücretsiz izinli (gün 0) personelin ödemesi yok: fişe ve muhtasara girmez, bordroda kümülatif için kalır
  const odenen = satirlar.filter(r => r.s.brut > 0n);
  if (!odenen.length) throw new DefterHatasi('PERSONEL', 'Bu ay ödenecek ücret yok');
  const top = (f: (s: BordroSatiri) => Kurus) => satirlar.reduce((x, r) => x + f(r.s), 0n);
  const brut = top(s => s.brut), isveren = top(s => s.sgkIsveren + s.issizlikIsveren - s.hazineIndirimi - (s.tesvikIndirimi ?? 0n));
  const sgk = top(s => s.sgkIsci + s.issizlikIsci) + isveren, vergi = top(s => s.gv + s.damga), net = top(s => s.net);
  // Personel avansı: açık avans net ücretten düşülür (avans.ts); 335'e kalan net, 196'ya avans
  const avansPlani = new Map(odenen.map(r => [r.personel, avansMahsupPlani(depo, r.personel, sonGun, r.s.net - (r.bes ?? 0n) - (r.icra ?? 0n), ekler[r.personel]?.avansKesintisi)]));
  for (const r of odenen) { const a = avansPlani.get(r.personel)!.toplam; if (a > 0n) r.avans = a; }
  const avansToplam = odenen.reduce((t, r) => t + (r.avans ?? 0n), 0n);
  const besToplam = odenen.reduce((t, r) => t + (r.bes ?? 0n), 0n), icraToplam = odenen.reduce((t, r) => t + (r.icra ?? 0n), 0n);
  const kesinti = avansToplam + besToplam + icraToplam;
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: sonGun, aciklama: `${donem} ücret tahakkuku (${odenen.length} kişi)`, kaynakBelge: `BORDRO-${donem}`, satirlar: [
      { hesap: '770', borc: brut + isveren, alacak: 0n, aciklama: 'Ücret ve işveren SGK payı' },
      ...(net - kesinti > 0n ? [{ hesap: '335', borc: 0n, alacak: net - kesinti, aciklama: 'Net ücretler' }] : []),
      ...(avansToplam > 0n ? [{ hesap: '196', borc: 0n, alacak: avansToplam, aciklama: 'Ücretten düşülen personel avansları' }] : []),
      ...(besToplam > 0n ? [{ hesap: '336', borc: 0n, alacak: besToplam, aciklama: 'BES katkı payı (emeklilik şirketine)' }] : []),
      ...(icraToplam > 0n ? [{ hesap: '336', borc: 0n, alacak: icraToplam, aciklama: 'Maaş haczi (icra dairesine)' }] : []),
      ...(vergi ? [{ hesap: '360', borc: 0n, alacak: vergi, aciklama: 'Ücret gelir ve damga vergisi' }] : []),
      { hesap: '361', borc: 0n, alacak: sgk, aciklama: 'SGK primleri' },
    ] }, kim);
    for (const r of odenen) { const p = aktif.find(x => x.kod === r.personel)!; stopajKaydet(depo, { tarih: sonGun, tur: 'ucret', aliciAd: p.ad, aliciVkn: p.tckn, brut: r.s.brut, stopaj: r.s.gv, damga: r.s.damga, yevmiyeNo: fis.yevmiyeNo }); }
    for (const r of odenen) avansMahsupYaz(depo, avansPlani.get(r.personel)!.kalemler, donem, fis.yevmiyeNo);
    for (const r of odenen) if (r.icra) { const p = depo.kart<Personel>(PER, r.personel)!; depo.kartYaz(PER, p.kod, { ...p, icra: { ...p.icra!, kalan: p.icra!.kalan - r.icra } }); }
    const b: AylikBordro = { donem, satirlar, yevmiyeNo: fis.yevmiyeNo };
    depo.kartYaz(BORDRO_KART, donem, b);
    return { bordro: b, fis };
  });
}
