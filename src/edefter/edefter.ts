import { URUN } from '../urun.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { smmOku } from '../belge/smm.ts';
import { mustahsilOku } from '../belge/mustahsil.ts';
import { createHash, randomUUID } from 'node:crypto';
import { ayristir, elemanlar, hepsiAltta, ilk, imzaDogrula, metinOf, nitelik, turkiyeZamani, xadesImzala, yerelAd, type MaliMuhur } from './imza.ts';
import { DefterHatasi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { bakiyeleriCikar } from '../cekirdek/bakiyeler.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku, type Firma } from '../kartlar/firma.ts';
import { e as eleman, t as metinEl, xmlOku, type XmlDugum } from '../ebelge/xml.ts';
import { cariler } from '../kartlar/cari.ts';
import { nakitHesaplar } from '../kartlar/nakit.ts';
import { stokDurumu, miktarYaz, type StokKarti } from '../stok/stok.ts';

import { eDefterBeratSonGunu, type SureUzatma } from '../vergi/takvim.ts';
import { bilanco } from '../rapor/maliTablolar.ts';
import { faturaOku } from '../belge/fatura.ts';
import { sertifikaOzeti } from './kart.ts';

/**
 * e-Defter (hizmet: vergi.edefter; VUK 242 no.lu Genel Tebliğ, e-Defter Uygulama Kılavuzu, XBRL GL).
 *
 * Akış: dönem kapanır (kilit) → ön kontroller → yevmiye ve büyük defter XBRL GL belgeleri üretilir → mali mühürle imzalanır →
 * GİB'e yüklenip berat alınır → GİB'in imzaladığı berat saklanır. İmzalama ve yükleme dışarıdaki bağlayıcıdadır
 * (MaliMuhur, EDefterGonderici arayüzleri); burada belge ve kontrol üretilir.
 *
 * GİB YAZILIM UYUMLULUK ONAYI ŞARTTIR (edefter.gov.tr "Yazılım Uyumluluk Başvurusu", okundu 2026-12-09): e-Defter oluşturan
 * mükellefler uyumluluk onayı almış yazılım kullanmak zorundadır. Yazılım üreticisi GİB'e (Yeni Ziraat Mah. Etlik Cad. No:16
 * Dışkapı/Ankara) yazılı başvurur: dilekçe, yazılımın adı ve sürümü, ticari amaçlı olduğu, e-Defter Yazılım Geliştirici
 * Taahhütnamesi, Yazılım Uyumluluk Tanıtım Raporu. Uygun bulunursa Uyumluluk Test Aracı (uygtest.edefter.gov.tr) açılır;
 * test planı e-Defter Yazılım Uyumluluk Onay Kılavuzu'nda (15.01.2026 güncel) ve envanter defteri senaryolarını da içerir.
 * Onaya kadar program e-Defteri GİB'e gönderemez: EDEFTER_UYUMLULUK.onayli false iken edefterGonder reddeder.
 *
 * Büyük defter (kebir) dosyası 2025'ten itibaren GİB'e yüklenmez, yalnız oluşturulup mükellefçe saklanır
 * (edefter.gov.tr duyurusu 03.01.2025, e-Defter GT 4.4.1-e). Yevmiye dosyası ve beratlar yüklenir.
 * Envanter defteri e-Defter olarak isteğe bağlıdır (duyurular 13.10.2025, 06.05.2026, 25.05.2026); başvuru e-Defter
 * uygulamasından yapılır ve yevmiye/kebirle aynı yazılım ve sürümle oluşturulmalıdır.
 *
 * XBRL GL belgeleri GİB e-Defter Paketi'ne (06.05.2026; örnek Y, K, E dosyaları ve schematron kuralları) göre üretilir ve
 * edefterDogrula ile yerelde denetlenir. GİB Uyumluluk Test Aracı'ndan geçene kadar "gibOnayli" false döner.
 *
 * Kurallar: yevmiye madde numaraları ardışık ve boşluksuz; her satırda belge türü, numarası ve tarihi (fatura, çek, makbuz,
 * diğer + açıklama); dönem hesap bakiyeleri dengede; dönem kilitli. Berat yükleme süresi vergi takviminden (e-Defter berat yükleme).
 */
export type BelgeTuru = 'invoice' | 'check' | 'voucher' | 'receipt' | 'other';
/** Başka programdan aktarılan alt hesap adları (anahtar: hesap kodu) ve fişlerin özgün belge bilgisi (anahtar: 10 haneli fiş no). */
export const HESAP_ADI_KARTI = 'hesap-adi', GECIS_BELGE_KARTI = 'gecis-belge';
export interface EDefterSatiri { yevmiyeNo: number; tarih: string; aciklama: string; belgeTuru: BelgeTuru; belgeNo: string; belgeTarihi: string; belgeAciklama?: string; hesap: string; hesapAdi: string; borc: bigint; alacak: bigint }

export interface OnKontrol { gecti: boolean; hatalar: string[]; uyarilar: string[] }

const donemAraligi = (donem: string) => {
  if (!/^\d{4}-\d{2}$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const [y, a] = donem.split('-').map(Number);
  return { bas: `${donem}-01`, bit: `${donem}-${String(new Date(Date.UTC(y!, a!, 0)).getUTCDate()).padStart(2, '0')}` };
};

/** Fişin kaynak belgesinden e-Defter belge türünü çıkarır. */
export function belgeTuru(depo: TamDepo, f: Fis): { tur: BelgeTuru; no: string; tarih: string; aciklama?: string } {
  // Başka programın e-Defter'inden aktarılan fişin belge bilgisi olduğu gibi korunur (genel.gecis).
  const aktarilan = depo.kart<{ tur: BelgeTuru; no: string; tarih: string; aciklama?: string }>(GECIS_BELGE_KARTI, String(f.yevmiyeNo).padStart(10, '0'));
  if (aktarilan) return { tur: aktarilan.tur, no: aktarilan.no, tarih: aktarilan.tarih, ...(aktarilan.aciklama ? { aciklama: aktarilan.aciklama } : {}) };
  const kb = f.kaynakBelge ?? '';
  if (kb && faturaOku(depo, kb)) return { tur: 'invoice', no: kb, tarih: faturaOku(depo, kb)!.tarih };
  if (/^alis:/.test(kb)) return { tur: 'invoice', no: kb.split(':').at(-1)!, tarih: f.tarih };
  if (/^(CEK|ÇEK)/i.test(kb)) return { tur: 'check', no: kb, tarih: f.tarih };
  if (kb && smmOku(depo, kb)) return { tur: 'receipt', no: kb, tarih: smmOku(depo, kb)!.tarih, aciklama: 'Serbest meslek makbuzu' };
  if (kb && mustahsilOku(depo, kb)) return { tur: 'receipt', no: kb, tarih: mustahsilOku(depo, kb)!.tarih, aciklama: 'Müstahsil makbuzu' };
  return { tur: 'other', no: kb || `FIS-${f.yevmiyeNo}`, tarih: f.tarih, aciklama: kb ? 'Diğer belge' : 'Mahsup fişi' };
}

export function edefterSatirlari(depo: TamDepo, donem: string): EDefterSatiri[] {
  const { bas, bit } = donemAraligi(donem);
  return depo.fisler().filter(f => f.tarih >= bas && f.tarih <= bit).flatMap(f => {
    const b = belgeTuru(depo, f);
    return f.satirlar.map(s => ({ yevmiyeNo: f.yevmiyeNo, tarih: f.tarih, aciklama: f.aciklama, belgeTuru: b.tur, belgeNo: b.no, belgeTarihi: b.tarih, ...(b.aciklama ? { belgeAciklama: b.aciklama } : {}), hesap: s.hesap, hesapAdi: anaHesap(s.hesap)?.ad ?? s.hesap, borc: s.borc, alacak: s.alacak }));
  });
}

export function onKontrol(depo: TamDepo, donem: string): OnKontrol {
  const { bas, bit } = donemAraligi(donem);
  const hatalar: string[] = [], uyarilar: string[] = [];
  const f = firmaOku(depo);
  if (!f) hatalar.push('Firma kartı yok');
  else if (!f.eDefter) hatalar.push('Firma e-Defter kullanıcısı olarak işaretli değil');
  if (!depo.kilitliDonemler().has(donem)) hatalar.push(`${donem} dönemi kilitlenmeden e-Defter oluşturulmaz`);
  const fisler = depo.fisler();
  // Madde numaraları yıl başından sayılır: önceki bir ay açık kalıp kayıt alırsa gönderilmiş numaralar kayar.
  // Yılın kaydı olan ilk ayından bu döneme kadar her ay kilitli olmalı.
  const yil = donem.slice(0, 4);
  const ilkAy = fisler.filter(x => x.tarih.startsWith(`${yil}-`) && x.tarih < bas).map(x => x.tarih.slice(0, 7)).sort()[0];
  if (ilkAy) for (let a = Number(ilkAy.slice(5, 7)); a < Number(donem.slice(5, 7)); a++) {
    const d = `${yil}-${String(a).padStart(2, '0')}`;
    if (!depo.kilitliDonemler().has(d)) { hatalar.push(`${d} dönemi kilitlenmeden ${donem} e-Defteri oluşturulmaz; önceki aylar kapanmalı (yevmiye madde numaraları yıl boyunca müteselsil)`); break; }
  }
  const donemFis = fisler.filter(x => x.tarih >= bas && x.tarih <= bit);
  if (!donemFis.length) uyarilar.push('Dönemde kayıt yok; boş defter oluşturulacak');
  if (!bakiyeleriCikar(fisler, bas, bit).dengede) hatalar.push('Dönem hesap bakiyeleri dengede değil');
  // Tarih sırası: yevmiye numarası büyüdükçe tarih geri gitmemeli (VUK 215, 219)
  const sirali = [...fisler].sort((a, b) => a.yevmiyeNo - b.yevmiyeNo);
  for (let i = 1; i < sirali.length; i++) if (sirali[i]!.tarih < sirali[i - 1]!.tarih && sirali[i]!.tarih >= bas && sirali[i]!.tarih <= bit) uyarilar.push(`#${sirali[i]!.yevmiyeNo} tarihi önceki kayıttan geride; e-Defter madde sırası tarih sırasına göre yeniden numaralanır`);
  for (const x of donemFis) if (!x.kaynakBelge) uyarilar.push(`#${x.yevmiyeNo} kaynak belgesi yok; "diğer" belge türüyle yazılacak`);
  for (const x of edefterSatirlari(depo, donem)) if (!anaHesap(x.hesap)) hatalar.push(`#${x.yevmiyeNo}: ${x.hesap} hesap planında yok`);
  return { gecti: hatalar.length === 0, hatalar, uyarilar: [...new Set(uyarilar)] };
}

const tutar = (k: bigint) => { const m = k < 0n ? -k : k; return `${k < 0n ? '-' : ''}${m / 100n}.${String(m % 100n).padStart(2, '0')}`; };

/** Yazılımın GİB'e bildirilen kimliği: gl-bus:sourceApplication = "VKN/TCKN##Üretici##Uygulama##Sürüm". */
export interface YazilimKimligi { ureticiNo: string; uretici: string; uygulama: string; surum: string }

/** e-Defter belgesinin GİB şemasının zorunlu tuttuğu firma bilgileri eksik mi? */
export function firmaEksikleri(f: Firma): string[] {
  const h: string[] = [];
  if (!f.binaNo) h.push('Firma kartında bina numarası yok');
  if (!f.adres) h.push('Firma kartında cadde/sokak adresi yok');
  if (!f.il) h.push('Firma kartında il yok');
  if (!f.postaKodu) h.push('Firma kartında posta kodu yok');
  if (!f.telefon) h.push('Firma kartında telefon yok');
  if (!f.eposta) h.push('Firma kartında e-posta yok');
  if (!f.nace) h.push('Firma kartında NACE faaliyet kodu yok');
  if (!f.musavir?.ad || !f.musavir.sozlesme) h.push('Firma kartında mali müşavir adı ve sözleşme bilgisi yok');
  return h;
}

const GERCEK_KISI = ['sahis', 'serbest-meslek', 'adi-ortaklik', 'kollektif'];
const stoklarHepsi = (depo: TamDepo) => depo.kartlar<StokKarti>('stok');

/** Alt hesap adı: cari unvanı, kasa/banka adı; bulunamazsa ana hesap adı ve kod. */
function hesapAdlari(depo: TamDepo): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of cariler(depo, true)) { if (c.alacakHesabi) m.set(c.alacakHesabi, c.unvan); if (c.borcHesabi) m.set(c.borcHesabi, c.unvan); }
  for (const n of nakitHesaplar(depo, true)) m.set(n.hesap, n.ad);
  for (const k of stoklarHepsi(depo)) if (!m.has(k.stokHesabi)) m.set(k.stokHesabi, k.ad);
  // Başka programdan aktarılan hesap planındaki adlar boşlukları doldurur (genel.gecis): alt hesap adı geçişte değişmesin.
  for (const h of depo.kartlar<{ kod: string; ad: string }>(HESAP_ADI_KARTI)) if (!m.has(h.kod)) m.set(h.kod, h.ad);
  return m;
}

/**
 * Yevmiye madde numaraları: hesap dönemi (takvim yılı) boyunca müteselsil, tarih sırasıyla (VUK 215, 219; e-Defter yevmiye
 * şeması "entryNumberCounter müteselsil", "tarihe göre sıralı"). Programın fiş numarası gl-cor:entryNumber olarak korunur.
 */
export function maddeNumaralari(depo: TamDepo, yil: number): Map<number, number> {
  // Aynı gün içinde açılış fişi ilk, yıl sonu kapanış fişleri son madde olur (src/defter/kapanis.ts).
  const sira = (f: { kaynakBelge?: string }) => f.kaynakBelge?.startsWith('ACILIS') ? 0 : f.kaynakBelge?.startsWith('KAPANIS-') ? 2 : 1;
  const fisler = depo.fisler().filter(f => f.tarih.startsWith(`${yil}-`)).sort((a, b) => a.tarih.localeCompare(b.tarih) || sira(a) - sira(b) || a.yevmiyeNo - b.yevmiyeNo);
  // Yıl ortasında başka programdan geçildiyse o yılın ilk maddeleri eski programdadır; numara oradan sürer (genel.gecis).
  const devir = devirMaddeNo(depo, yil);
  return new Map(fisler.map((f, i) => [f.yevmiyeNo, devir + i + 1]));
}

/** Yıl ortası geçişte önceki programın o yıl verdiği son yevmiye madde numarası (yoksa 0). src/gecis/gecis.ts yazar. */
export const DEVIR_KARTI = 'edefter-devir';
export interface MaddeDeviri { yil: number; sonMaddeNo: number; gecisTarihi: string; kaynak: string; yazan: string; zaman: string }
export const devirMaddeNo = (depo: TamDepo, yil: number) => depo.kart<MaddeDeviri>(DEVIR_KARTI, String(yil))?.sonMaddeNo ?? 0;

const NS_EDEFTER = { 'xmlns:ds': 'http://www.w3.org/2000/09/xmldsig#', 'xmlns:xades': 'http://uri.etsi.org/01903/v1.3.2#', 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance' };
const NS_XBRL = {
  'xmlns:gl-bus': 'http://www.xbrl.org/int/gl/bus/2006-10-25', 'xmlns:gl-cor': 'http://www.xbrl.org/int/gl/cor/2006-10-25',
  'xmlns:gl-muc': 'http://www.xbrl.org/int/gl/muc/2006-10-25', 'xmlns:gl-plt': 'http://www.xbrl.org/int/gl/plt/2006-10-25',
  'xmlns:iso4217': 'http://www.xbrl.org/2003/iso4217', 'xmlns:iso639': 'http://www.xbrl.org/2005/iso639', 'xmlns:link': 'http://www.xbrl.org/2003/linkbase',
  'xmlns:xbrli': 'http://www.xbrl.org/2003/instance', 'xmlns:xlink': 'http://www.w3.org/1999/xlink',
  'xsi:schemaLocation': 'http://www.xbrl.org/int/gl/plt/2006-10-25 ../xsd/2006-10-25/plt/case-c-b/gl-plt-2006-10-25.xsd',
};

/** Ortak çatı: xbrli:xbrl, bağlam, birimler, documentInfo ve entityInformation. */
function cati(f: Firma, ctx: string, g: { entriesType: string; uniqueID: string; olusturma: string; bas: string; bit: string; aciklama: string; uygulama: YazilimKimligi; olusturan: string }, govde: string[], kok: 'edefter:defter' | 'envanter:defter' | 'edefter:berat' | 'envanter:berat', ek: { segment?: string; sonEk?: string } = {}): string {
  const c = { contextRef: ctx };
  const tl = (ad: string, v: string) => metinEl(ad, v, c);
  const yil = g.bas.slice(0, 4);
  const gercek = GERCEK_KISI.includes(f.hukukiYapi);
  const docInfo = eleman('gl-cor:documentInfo', null,
    tl('gl-cor:entriesType', g.entriesType), tl('gl-cor:uniqueID', g.uniqueID), tl('gl-cor:language', 'iso639:tr'),
    tl('gl-cor:creationDate', g.olusturma), tl('gl-bus:creator', g.olusturan), tl('gl-cor:entriesComment', g.aciklama),
    tl('gl-cor:periodCoveredStart', g.bas), tl('gl-cor:periodCoveredEnd', g.bit),
    tl('gl-bus:sourceApplication', `${g.uygulama.ureticiNo}##${g.uygulama.uretici}##${g.uygulama.uygulama}##${g.uygulama.surum}`));
  const entity = eleman('gl-cor:entityInformation', null,
    eleman('gl-bus:entityPhoneNumber', null, tl('gl-bus:phoneNumberDescription', 'main'), tl('gl-bus:phoneNumber', f.telefon ?? '')),
    eleman('gl-bus:entityEmailAddressStructure', null, tl('gl-bus:entityEmailAddress', f.eposta ?? '')),
    eleman('gl-bus:organizationIdentifiers', null, tl('gl-bus:organizationIdentifier', f.unvan), tl('gl-bus:organizationDescription', gercek ? 'Adı Soyadı' : 'Kurum Unvanı')),
    eleman('gl-bus:organizationAddress', null, tl('gl-bus:organizationBuildingNumber', f.binaNo ?? ''), tl('gl-bus:organizationAddressStreet', f.adres ?? ''),
      tl('gl-bus:organizationAddressCity', f.il ?? ''), tl('gl-bus:organizationAddressZipOrPostalCode', f.postaKodu ?? ''), tl('gl-bus:organizationAddressCountry', 'Türkiye')),
    eleman('gl-bus:entityWebSite', null, tl('gl-bus:webSiteURL', f.webSitesi ?? '')),
    tl('gl-bus:businessDescription', f.nace ?? ''),
    tl('gl-bus:fiscalYearStart', `${yil}-01-01`), tl('gl-bus:fiscalYearEnd', `${yil}-12-31`),
    eleman('gl-bus:accountantInformation', null, tl('gl-bus:accountantName', f.musavir?.ad ?? ''), tl('gl-bus:accountantEngagementTypeDescription', f.musavir?.sozlesme ?? '')));
  const xbrl = eleman('xbrli:xbrl', NS_XBRL,
    eleman('link:schemaRef', { 'xlink:href': '../xsd/2006-10-25/plt/case-c-b/gl-plt-2006-10-25.xsd', 'xlink:type': 'simple' }),
    eleman('xbrli:context', { id: ctx }, eleman('xbrli:entity', null, metinEl('xbrli:identifier', f.vergiNo, { scheme: 'http://www.gib.gov.tr' }), ek.segment ? eleman('xbrli:segment', null, ek.segment) : ''), eleman('xbrli:period', null, metinEl('xbrli:instant', g.olusturma))),
    eleman('xbrli:unit', { id: 'try' }, metinEl('xbrli:measure', 'iso4217:TRY')),
    eleman('xbrli:unit', { id: 'countable' }, metinEl('xbrli:measure', 'xbrli:pure')),
    eleman('gl-cor:accountingEntries', null, docInfo, entity, ...govde));
  const kokNs = kok.startsWith('envanter:') ? { 'xmlns:envanter': 'http://www.edefter.gov.tr', 'xmlns:edefter': 'http://www.edefter.gov.tr' } : { 'xmlns:edefter': 'http://www.edefter.gov.tr' };
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + eleman(kok, { ...kokNs, ...NS_EDEFTER, 'xsi:schemaLocation': 'http://www.edefter.gov.tr ../xsd/edefter.xsd' }, xbrl, ek.sonEk ?? '');
}

/** e-Defter dosya adı: VKN-YYYYAA-TÜR-PARÇA.xml (GİB örnek paketi: 1234567808-201804-Y-000000.xml). */
export const edefterDosyaAdi = (vergiNo: string, donem: string, tur: 'Y' | 'K' | 'E' | 'YB' | 'KB' | 'EB', parca = 0) => `${vergiNo}-${donem.replace('-', '')}-${tur}-${String(parca).padStart(6, '0')}.xml`;

/**
 * Yevmiye ('Y') ya da büyük defter ('K') belgesi, GİB e-Defter Paketi'ndeki örnek dosyalar ve schematron kurallarına göre
 * (edefter_yevmiye.sch, edefter_kebir.sch; paket 06.05.2026, kullanıcının tarayıcısıyla edefter.gov.tr'den okundu 2026-12-09).
 * İmza (ds:Signature, XAdES) mali mühür bağlayıcısında eklenir; imzasız belge şemanın imza kuralları dışındaki her kuralına uyar.
 * gibOnayli: GİB Uyumluluk Test Aracı'ndan geçene kadar false.
 */
export function xbrlGlUret(depo: TamDepo, donem: string, tur: 'Y' | 'K', zaman = new Date(), uygulama: YazilimKimligi | undefined = EDEFTER_UYUMLULUK.yazilim, parca?: EDefterParcasi): { xml: string; ozet: string; maddeSayisi: number; dosyaAdi: string; gibOnayli: false } {
  const k = onKontrol(depo, donem);
  if (!k.gecti) throw new DefterHatasi('EDEFTER', k.hatalar.join('; '));
  if (!uygulama) throw new DefterHatasi('EDEFTER', 'Yazılım kimliği (üretici ve sürüm) tanımlı değil; uyumluluk başvurusunda belirlenir');
  const f = firmaOku(depo)!;
  const eksik = firmaEksikleri(f);
  if (eksik.length) throw new DefterHatasi('EDEFTER', eksik.join('; '));
  const ay = donemAraligi(donem);
  if (parca && (parca.bas < ay.bas || parca.bit > ay.bit || parca.bas > parca.bit)) throw new DefterHatasi('EDEFTER', `Parça tarihleri ${donem} dönemi içinde olmalı`);
  const { bas, bit } = parca ?? ay;
  const yil = Number(donem.slice(0, 4));
  const madde = maddeNumaralari(depo, yil);
  const adlar = hesapAdlari(depo);
  const ayinSatirlari = edefterSatirlari(depo, donem).filter(s => s.borc || s.alacak)
    .sort((a, b) => madde.get(a.yevmiyeNo)! - madde.get(b.yevmiyeNo)!);
  // Satır numarası dosya (parça) boyunca 1'den müteselsil; kebirde aynı satırın yevmiyedeki numarası taşınır.
  // Madde numarası (entryNumberCounter) yıl boyunca sürer, parçalarda da kaldığı yerden devam eder.
  const satirlar = parca ? ayinSatirlari.filter(s => s.tarih >= bas && s.tarih <= bit) : ayinSatirlari;
  const satirNo = new Map(satirlar.map((s, i) => [s, i + 1]));
  const ctx = tur === 'Y' ? 'journal_context' : 'ledger_context';
  const c = { contextRef: ctx };
  const tl = (ad: string, v: string) => metinEl(ad, v, c);
  const para = (ad: string, k: bigint) => metinEl(ad, tutar(k), { ...c, decimals: 'INF', unitRef: 'try' });
  const sayac = (ad: string, n: number) => metinEl(ad, String(n), { ...c, decimals: 'INF', unitRef: 'countable' });
  const fisNo = (n: number) => String(n).padStart(6, '0');
  const hesapEl = (h: string) => {
    const ana = h.slice(0, 3), anaAd = anaHesap(ana)?.ad ?? ana;
    return eleman('gl-cor:account', null, tl('gl-cor:accountMainID', ana), tl('gl-cor:accountMainDescription', anaAd),
      h.length > 3 ? eleman('gl-cor:accountSub', null, tl('gl-cor:accountSubDescription', adlar.get(h) ?? `${anaAd} ${h}`), tl('gl-cor:accountSubID', h)) : '');
  };
  const detay = (s: EDefterSatiri) => eleman('gl-cor:entryDetail', null,
    tl('gl-cor:lineNumber', String(satirNo.get(s))), sayac('gl-cor:lineNumberCounter', madde.get(s.yevmiyeNo)!),
    hesapEl(s.hesap), para('gl-cor:amount', s.borc || s.alacak), tl('gl-cor:debitCreditCode', s.borc ? 'D' : 'C'),
    tl('gl-cor:postingDate', s.tarih), tl('gl-cor:documentReference', fisNo(s.yevmiyeNo)), tl('gl-cor:detailComment', s.aciklama),
    tl('gl-cor:documentType', s.belgeTuru), s.belgeTuru === 'other' ? tl('gl-cor:documentTypeDescription', s.belgeAciklama ?? 'Diğer belge') : '',
    tl('gl-cor:documentNumber', s.belgeNo), tl('gl-cor:documentDate', s.belgeTarihi));
  let basliklar: string[];
  const fisler = [...new Set(satirlar.map(s => s.yevmiyeNo))];
  if (tur === 'Y') {
    basliklar = fisler.map(n => {
      const g = satirlar.filter(s => s.yevmiyeNo === n);
      return eleman('gl-cor:entryHeader', null,
        tl('gl-cor:enteredBy', URUN.ad), tl('gl-cor:enteredDate', g[0]!.tarih), tl('gl-cor:entryNumber', fisNo(n)), tl('gl-cor:entryComment', g[0]!.aciklama),
        para('gl-bus:totalDebit', g.reduce((a, s) => a + s.borc, 0n)), para('gl-bus:totalCredit', g.reduce((a, s) => a + s.alacak, 0n)),
        sayac('gl-cor:entryNumberCounter', madde.get(n)!), ...g.map(detay));
    });
  } else {
    // Her hesap (alt hesap varsa alt hesap) ayrı başlık; ana hesap numarasına göre sıralı; başlıkta net bakiye (biri 0).
    const hesaplar = [...new Set(satirlar.map(s => s.hesap))].sort((a, b) => a.slice(0, 3).localeCompare(b.slice(0, 3)) || a.localeCompare(b));
    basliklar = hesaplar.map(h => {
      const g = satirlar.filter(s => s.hesap === h);
      const net = g.reduce((a, s) => a + s.borc - s.alacak, 0n);
      return eleman('gl-cor:entryHeader', null, para('gl-bus:totalDebit', net > 0n ? net : 0n), para('gl-bus:totalCredit', net < 0n ? -net : 0n), ...g.map(detay));
    });
  }
  const xml = cati(f, ctx, {
    entriesType: tur === 'Y' ? 'journal' : 'ledger', uniqueID: `${tur === 'Y' ? 'YEV' : 'KEB'}${donem.replace('-', '')}${String(parca?.no || 1).padStart(6, '0')}`,
    olusturma: turkiyeGunu(zaman) < bit ? bit : turkiyeGunu(zaman), bas, bit,
    aciklama: `${bas} - ${bit} arası ${f.unvan} ${tur === 'Y' ? 'yevmiye defteri' : 'büyük defter'}`, uygulama, olusturan: URUN.ad,
  }, basliklar, 'edefter:defter');
  return { xml, ozet: createHash('sha256').update(xml).digest('hex'), maddeSayisi: fisler.length, dosyaAdi: edefterDosyaAdi(f.vergiNo, donem, tur, parca?.no ?? 0), gibOnayli: false };
}

/** Parça: dönemin bir gün aralığı. no 0 = bölünmemiş tek dosya; bölünmüşse 1, 2, 3… */
export interface EDefterParcasi { no: number; bas: string; bit: string }

/**
 * Parça sınırı (bayt, imzasız XML): ticari yazılımların uyguladığı 200 MB (64 bit). GİB kılavuzundaki kesin sınır ve
 * parça numaralandırması GİB e-Defter Paketi'nden doğrulanacak (docs/SORULACAKLAR.md: edefter-parca).
 */
export const EDEFTER_PARCA_SINIRI = 200 * 1024 * 1024;

/**
 * Ayın defterini boyut sınırına göre gün aralıklarına böler. Bir yevmiye maddesi ve bir gün iki parçaya bölünmez; her
 * parça bir sonraki günden başlar, ilk parça ayın ilk günü, son parça ayın son günü biter (boş günler komşu parçaya katılır).
 * Sınırı aşmayan ay tek parçadır (no 0, dosya adı -000000). Tek bir gün sınırı aşarsa açık hata verilir.
 * Yevmiye ve büyük defterin parçaları aynı gün aralıklarını (dolayısıyla aynı maddeleri ve satır numaralarını) kapsar.
 */
export function edefterParcalari(depo: TamDepo, donem: string, zaman = new Date(), uygulama: YazilimKimligi | undefined = EDEFTER_UYUMLULUK.yazilim, sinir = EDEFTER_PARCA_SINIRI): EDefterParcasi[] {
  const { bas, bit } = donemAraligi(donem);
  const boyut = (p?: EDefterParcasi) => Math.max(...(['Y', 'K'] as const).map(t => Buffer.byteLength(xbrlGlUret(depo, donem, t, zaman, uygulama, p).xml, 'utf8')));
  if (boyut() <= sinir) return [{ no: 0, bas, bit }];
  const gunler = [...new Set(edefterSatirlari(depo, donem).filter(s => s.borc || s.alacak).map(s => s.tarih))].sort();
  const parcalar: EDefterParcasi[] = [];
  let i = 0;
  while (i < gunler.length) {
    // En az bir gün; sığdığı kadar gün eklenir (her deneme gerçek XML boyutuyla ölçülür, ikili arama).
    let lo = i, hi = gunler.length - 1;
    const pb = parcalar.length ? gunSonra(parcalar.at(-1)!.bit) : bas;
    const sigar = (j: number) => boyut({ no: parcalar.length + 1, bas: pb, bit: j === gunler.length - 1 ? bit : gunler[j]! }) <= sinir;
    if (!sigar(i)) throw new DefterHatasi('EDEFTER', `${gunler[i]} günü tek başına parça sınırını aşıyor; GİB'e sorulmalı`);
    while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (sigar(m)) lo = m; else hi = m - 1; }
    parcalar.push({ no: parcalar.length + 1, bas: pb, bit: lo === gunler.length - 1 ? bit : gunler[lo]! });
    i = lo + 1;
  }
  return parcalar;
}

const gunSonra = (g: string) => new Date(Date.parse(`${g}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * e-Envanter defteri (GİB paketi envanter_defter.sch, örnek 1234567808-202601-E-000000.xml): entriesType 'assets', uniqueID
 * ENV..., başlangıç ve bitiş aynı gün (envanter günü). Her hesap bakiyesi bir satır; stoklu mallar miktarıyla (gl-bus:measurable).
 */
export function envanterXml(depo: TamDepo, tarih: string, zaman = new Date(), uygulama: YazilimKimligi | undefined = EDEFTER_UYUMLULUK.yazilim): { xml: string; ozet: string; dosyaAdi: string; gibOnayli: false } {
  if (!uygulama) throw new DefterHatasi('EDEFTER', 'Yazılım kimliği tanımlı değil');
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const eksik = firmaEksikleri(f);
  if (eksik.length) throw new DefterHatasi('EDEFTER', eksik.join('; '));
  const ctx = 'inventory_context', c = { contextRef: ctx };
  const tl = (ad: string, v: string) => metinEl(ad, v, c);
  const adlar = hesapAdlari(depo);
  const m = bakiyeleriCikar(depo.fisler(), '0000-01-01', tarih, 99);
  const stokHesaplari = new Map<string, ReturnType<typeof stoklarHepsi>>();
  for (const s of stoklarHepsi(depo)) stokHesaplari.set(s.stokHesabi, [...(stokHesaplari.get(s.stokHesabi) ?? []), s]);
  let satir = 0;
  const detay = (h: string, tutarK: bigint, aciklama: string, olcu?: { kod: string; ad: string; miktar: string; birim: string }) => eleman('gl-cor:entryDetail', null,
    tl('gl-cor:lineNumber', String(++satir)), metinEl('gl-cor:lineNumberCounter', String(satir), { ...c, decimals: 'INF', unitRef: 'countable' }),
    eleman('gl-cor:account', null, tl('gl-cor:accountMainID', h.slice(0, 3)), tl('gl-cor:accountMainDescription', anaHesap(h.slice(0, 3))?.ad ?? h.slice(0, 3)),
      h.length > 3 ? eleman('gl-cor:accountSub', null, tl('gl-cor:accountSubDescription', adlar.get(h) ?? h), tl('gl-cor:accountSubID', h)) : ''),
    metinEl('gl-cor:amount', tutar(tutarK), { ...c, decimals: 'INF', unitRef: 'try' }), tl('gl-cor:detailComment', aciklama),
    olcu ? eleman('gl-bus:measurable', null, tl('gl-bus:measurableID', olcu.kod), tl('gl-bus:measurableDescription', olcu.ad),
      metinEl('gl-bus:measurableQuantity', olcu.miktar, { ...c, decimals: 'INF', unitRef: 'countable' }), tl('gl-bus:measurableUnitOfMeasure', olcu.birim)) : '');
  const detaylar = m.satirlar.filter(s => s.borcBakiye || s.alacakBakiye).flatMap(s => {
    const bakiye = s.borcBakiye || s.alacakBakiye;
    const yon = s.borcBakiye ? 'borç bakiyesi' : 'alacak bakiyesi';
    const mallar = stokHesaplari.get(s.hesap);
    if (mallar) {
      const kalemler = mallar.map(k => ({ k, d: stokDurumu(depo, k.kod, tarih) })).filter(x => x.d.miktar > 0n);
      const toplam = kalemler.reduce((a, x) => a + x.d.tutar, 0n);
      if (kalemler.length && toplam === bakiye) return kalemler.map(x => detay(s.hesap, x.d.tutar, `${x.k.ad} stok mevcudu`, { kod: x.k.kod, ad: x.k.ad, miktar: miktarYaz(x.d.miktar), birim: x.k.birim }));
    }
    return [detay(s.hesap, bakiye, `${s.ad} ${yon}`)];
  });
  const govde = [eleman('gl-cor:entryHeader', null, tl('gl-cor:enteredBy', URUN.ad), tl('gl-cor:enteredDate', tarih), tl('gl-cor:entryNumber', '0001'),
    tl('gl-cor:entryComment', `${tarih} envanteri`), metinEl('gl-cor:entryNumberCounter', '1', { ...c, decimals: 'INF', unitRef: 'countable' }), ...detaylar)];
  const donem = tarih.slice(0, 7);
  const olusturma = turkiyeGunu(zaman) < tarih ? tarih : turkiyeGunu(zaman);
  const xml = cati(f, ctx, { entriesType: 'assets', uniqueID: `ENV${donem.replace('-', '')}000001`, olusturma, bas: tarih, bit: tarih,
    aciklama: `${tarih.slice(0, 4)}-01-01 / ${tarih.slice(0, 4)}-12-31 hesap dönemi envanteri`, uygulama, olusturan: URUN.ad }, govde, 'envanter:defter');
  return { xml, ozet: createHash('sha256').update(xml).digest('hex'), dosyaAdi: edefterDosyaAdi(f.vergiNo, donem, 'E'), gibOnayli: false };
}

/**
 * GİB schematron kurallarının imza dışındaki temel olanlarının yerel karşılığı (edefter_yevmiye.sch, edefter_kebir.sch,
 * envanter_defter.sch). Gönderimden önce her belge buradan geçer; tam doğrulama GİB Uyumluluk Test Aracı'ndadır.
 */
export function edefterDogrula(xml: string, tur: 'Y' | 'K' | 'E', dosyaAdi?: string): string[] {
  const h: string[] = [];
  const kok = xmlOku(xml);
  const bul = (d: XmlDugum, ad: string): XmlDugum | undefined => d.cocuk.find(x => x.ad === ad);
  const hepsi = (d: XmlDugum, ad: string): XmlDugum[] => d.cocuk.filter(x => x.ad === ad);
  const metin = (d: XmlDugum | undefined, ad: string) => (d ? bul(d, ad)?.metin.trim() : undefined);
  if (kok.ad !== 'defter') h.push('Ana eleman defter olmalı');
  const xbrl = bul(kok, 'xbrl');
  if (!xbrl) return [...h, 'xbrli:xbrl yok'];
  for (const z of ['context', 'unit', 'accountingEntries']) if (!bul(xbrl, z)) h.push(`xbrli:${z} zorunlu`);
  const vkn = bul(bul(bul(xbrl, 'context') ?? { ad: '', nitelik: {}, cocuk: [], metin: '' }, 'entity') ?? { ad: '', nitelik: {}, cocuk: [], metin: '' }, 'identifier')?.metin.trim() ?? '';
  if (!/^\d{10,11}$/.test(vkn)) h.push('identifier 10 haneli VKN ya da 11 haneli TCKN olmalı');
  if (dosyaAdi && !dosyaAdi.startsWith(vkn + '-')) h.push('Dosya adındaki VKN/TCKN ile identifier aynı olmalı');
  const ae = bul(xbrl, 'accountingEntries');
  if (!ae) return h;
  const di = bul(ae, 'documentInfo'), ei = bul(ae, 'entityInformation');
  if (!di) h.push('documentInfo zorunlu'); if (!ei) h.push('entityInformation zorunlu');
  const beklenen = { Y: ['journal', 'YEV'], K: ['ledger', 'KEB'], E: ['assets', 'ENV'] }[tur];
  if (metin(di, 'entriesType') !== beklenen[0]) h.push(`entriesType '${beklenen[0]}' olmalı`);
  const uid = metin(di, 'uniqueID') ?? '';
  if (!uid.startsWith(beklenen[1]!) || uid.length !== 15) h.push(`uniqueID ${beklenen[1]} ile başlamalı ve 15 karakter olmalı`);
  const pb = metin(di, 'periodCoveredStart') ?? '', pe = metin(di, 'periodCoveredEnd') ?? '', cd = metin(di, 'creationDate') ?? '';
  if (!pb || !pe || !cd) h.push('creationDate, periodCoveredStart ve periodCoveredEnd zorunlu');
  if (tur === 'E' ? pe !== pb : pe < pb || pb.slice(0, 7) !== pe.slice(0, 7)) h.push('Dönem başı ve sonu kurala uymuyor');
  if (cd < pe) h.push('creationDate dönem sonundan önce olamaz');
  if (uid.slice(3, 9) !== pb.slice(0, 7).replace('-', '')) h.push('uniqueID dönemi periodCoveredStart ile aynı olmalı');
  if (!metin(di, 'sourceApplication')) h.push('sourceApplication zorunlu');
  if (ei) {
    if (!metin(bul(ei, 'entityPhoneNumber'), 'phoneNumber')) h.push('Telefon zorunlu');
    if (!metin(bul(ei, 'entityEmailAddressStructure'), 'entityEmailAddress')) h.push('E-posta zorunlu');
    const oi = hepsi(ei, 'organizationIdentifiers').filter(o => ['Kurum Unvanı', 'Adı Soyadı'].includes(metin(o, 'organizationDescription') ?? ''));
    if (oi.length !== 1 || (metin(oi[0], 'organizationIdentifier') ?? '').length < 2) h.push("'Kurum Unvanı' ya da 'Adı Soyadı' olan tek organizationIdentifiers olmalı");
    const ad = bul(ei, 'organizationAddress');
    for (const z of ['organizationBuildingNumber', 'organizationAddressStreet', 'organizationAddressCity', 'organizationAddressZipOrPostalCode', 'organizationAddressCountry']) if (!ad || !bul(ad, z)) h.push(`${z} zorunlu`);
    if (!bul(ei, 'entityWebSite') || !bul(bul(ei, 'entityWebSite')!, 'webSiteURL')) h.push('entityWebSite/webSiteURL zorunlu');
    if (!metin(ei, 'businessDescription')) h.push('businessDescription (NACE) zorunlu');
    if (!(metin(ei, 'fiscalYearEnd')! > metin(ei, 'fiscalYearStart')!)) h.push('fiscalYearEnd fiscalYearStart\'tan büyük olmalı');
    const ac = bul(ei, 'accountantInformation');
    if (!metin(ac, 'accountantName') || !metin(ac, 'accountantEngagementTypeDescription')) h.push('Mali müşavir adı ve sözleşme açıklaması zorunlu');
  }
  const kurus = (s: string) => { if (!/^-?\d+(\.\d{1,2})?$/.test(s)) { h.push(`Tutar en fazla 2 ondalık olmalı: ${s}`); return 0n; } const [t, k = ''] = s.split('.'); return BigInt(t!) * 100n + (t!.startsWith('-') ? -1n : 1n) * BigInt((k + '00').slice(0, 2)); };
  const basliklar = hepsi(ae, 'entryHeader');
  if (!basliklar.length) h.push('En az bir entryHeader olmalı');
  let oncekiMadde = 0, oncekiTarih = '', oncekiSatir = 0, oncekiAna = '';
  for (const b of basliklar) {
    const dd = hepsi(b, 'entryDetail');
    if (dd.length < (tur === 'Y' ? 2 : 1)) h.push(`entryHeader en az ${tur === 'Y' ? 2 : 1} entryDetail içermeli`);
    const top = (kod: string) => dd.filter(d => metin(d, 'debitCreditCode') === kod).reduce((a, d) => a + kurus(metin(d, 'amount') ?? '0'), 0n);
    for (const d of dd) {
      const hs = bul(d, 'account');
      const ana = metin(hs, 'accountMainID') ?? '';
      if (ana.length < 3) h.push('accountMainID en az 3 karakter');
      if (!metin(hs, 'accountMainDescription')) h.push('accountMainDescription zorunlu');
      const alt = hs && bul(hs, 'accountSub');
      if (alt && (!metin(alt, 'accountSubID')?.startsWith(ana) || !metin(alt, 'accountSubDescription'))) h.push('accountSubID ana hesapla başlamalı, açıklaması olmalı');
      const tt = metin(d, 'amount');
      if (!tt || kurus(tt) <= 0n) h.push('amount 0\'dan büyük olmalı');
      const dt = metin(d, 'documentType');
      if (dt === 'other' && !metin(d, 'documentTypeDescription')) h.push('other belge türünde documentTypeDescription zorunlu');
      if (dt && ['other', 'invoice', 'check'].includes(dt) && (!metin(d, 'documentNumber') || !metin(d, 'documentDate'))) h.push(`${dt} belgesinde numara ve tarih zorunlu`);
      if (tur !== 'E') { if (!metin(d, 'debitCreditCode') || !metin(d, 'postingDate')) h.push('debitCreditCode ve postingDate zorunlu'); }
    }
    if (tur === 'Y') {
      const td = kurus(metin(b, 'totalDebit') ?? ''), tc = kurus(metin(b, 'totalCredit') ?? '');
      if (td !== tc) h.push('totalDebit totalCredit\'e eşit olmalı');
      if (td !== top('D') || tc !== top('C')) h.push('Başlık toplamları satırlarla tutmalı');
      const madde = Number(metin(b, 'entryNumberCounter'));
      if (oncekiMadde && madde !== oncekiMadde + 1) h.push(`entryNumberCounter müteselsil değil: ${oncekiMadde} → ${madde}`);
      oncekiMadde = madde;
      const tarih = metin(b, 'enteredDate') ?? '';
      if (tarih < oncekiTarih) h.push('Yevmiye tarihe göre sıralı olmalı');
      if (tarih < pb || tarih > pe) h.push('enteredDate dönem içinde olmalı');
      oncekiTarih = tarih;
      for (const d of dd) {
        if (Number(metin(d, 'lineNumberCounter')) !== madde) h.push('lineNumberCounter madde numarasına eşit olmalı');
        if (metin(d, 'postingDate') !== tarih) h.push('postingDate enteredDate\'e eşit olmalı');
        if (metin(d, 'documentReference') !== metin(b, 'entryNumber')) h.push('documentReference entryNumber\'a eşit olmalı');
        const sn = Number(metin(d, 'lineNumber'));
        if (sn !== oncekiSatir + 1) h.push('lineNumber müteselsil olmalı');
        oncekiSatir = sn;
      }
    } else if (tur === 'K') {
      const td = kurus(metin(b, 'totalDebit') ?? ''), tc = kurus(metin(b, 'totalCredit') ?? '');
      if (td < 0n || tc < 0n || (td !== 0n && tc !== 0n)) h.push('Kebir başlığında toplamlardan biri 0 olmalı, negatif olamaz');
      if (td - tc !== top('D') - top('C')) h.push('Kebir başlık bakiyesi satırlarla tutmalı');
      const anaH = new Set(dd.map(d => metin(bul(d, 'account'), 'accountMainID'))), altH = new Set(dd.map(d => { const a = bul(d, 'account'); return a && bul(a, 'accountSub') ? metin(bul(a, 'accountSub'), 'accountSubID') : ''; }));
      if (anaH.size !== 1 || altH.size !== 1) h.push('Kebir başlığında tek hesap olmalı');
      const ana = [...anaH][0] ?? '';
      if (ana < oncekiAna) h.push('Kebirde hesaplar ana hesap numarasına göre sıralı olmalı');
      oncekiAna = ana;
      let lc = 0;
      for (const d of dd) { const v = Number(metin(d, 'lineNumberCounter')); if (v < lc) h.push('Kebirde lineNumberCounter artan olmalı'); lc = v; const p = metin(d, 'postingDate') ?? ''; if (p < pb || p > pe) h.push('postingDate dönem içinde olmalı'); }
    } else {
      for (const d of dd) { const m = bul(d, 'measurable'); if (m && !metin(m, 'measurableID')) h.push('measurableID zorunlu'); }
    }
  }
  if (tur === 'K') {
    const anahtarlar = basliklar.map(b => { const a = bul(hepsi(b, 'entryDetail')[0] ?? { ad: '', nitelik: {}, cocuk: [], metin: '' }, 'account'); return `${metin(a, 'accountMainID')}|${a && bul(a, 'accountSub') ? metin(bul(a, 'accountSub'), 'accountSubID') : ''}`; });
    if (new Set(anahtarlar).size !== anahtarlar.length) h.push('Aynı hesap tek entryHeader içinde olmalı');
  }
  return [...new Set(h)];
}

// ── İmza, yükleme, berat ──
export type { MaliMuhur } from './imza.ts';
/** GİB'e gidecek ve GİB'den dönen dosya. */
export interface EDefterDosyasi { dosyaAdi: string; xml: string }
/**
 * GİB'e berat yükleme bağlayıcısı (e-Defter uygulaması ya da entegratör). Yalnız imzalı beratlar yüklenir; yevmiye ve
 * büyük defterin kendisi 2025'ten beri yüklenmez (duyuru 03.01.2025), yerelde edefterDizini altında saklanır.
 * GİB her beratı kendi mührüyle onaylayıp (XAdES CounterSignature) "GIB-" önekli dosya olarak geri verir.
 */
export interface EDefterGonderici { yukle(paket: { donem: string; beratlar: EDefterDosyasi[] }): Promise<{ gibBeratlari: EDefterDosyasi[]; zaman: string }> }

/** Beratın vergi detayı: bu ana hesapların dönem içi borç ve alacak toplamları, bu sırayla 10 satır (edefter_berat.sch). */
const VERGI_DETAYI = ['391', '191', '600', '601', '602'] as const;
const kurusOku = (s: string) => { const [t, k = ''] = s.trim().split('.'); return BigInt(t!) * 100n + BigInt((k + '00').slice(0, 2)); };

/**
 * İmzalı yevmiye (Y), büyük defter (K) ya da envanter (E) belgesinden imzasız berat (YB, KB, EB) üretir. GİB paketi
 * örnekleri ve edefter_berat.sch / envanter_berat.sch kurallarına göre:
 * - segment: numberOfEntries (yevmiye ve envanterde madde sayısı), uniqueID (beratın UUID'i), measurableQuantity (defter
 *   dosyasının MB cinsinden boyutu, 2 hane; örnekte 65.875 bayt = 0.06)
 * - documentInfo defterdekiyle aynı (entriesType, YEV/KEB/ENV kimliği, dönem); creationDate berat günü
 * - Y ve K beratında vergi detayı (391, 191, 600, 601, 602 borç/alacak); E beratında detay yok
 * - kökte defterin imza değeri (ds:SignatureValue), ardından beratın kendi imzası (xadesImzala ile eklenir).
 * Kural kaynakları: e-Defter Paketi 06.05.2026, kullanıcının tarayıcısıyla edefter.gov.tr'den okundu 2026-12-09.
 */
export function beratUret(depo: TamDepo, imzaliDefter: string, dosyaAdi: string, zaman = new Date()): EDefterDosyasi {
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const b = ayristir(imzaliDefter);
  const imza = imzaDogrula(imzaliDefter);
  if (!imza.gecerli) throw new DefterHatasi('IMZA', `Defter imzası geçersiz: ${imza.hatalar.join('; ')}`);
  const xbrl = ilk(b.kok, 'xbrl'), di = ilk(xbrl, 'accountingEntries', 'documentInfo');
  const al = (ad: string) => metinOf(ilk(di, ad)).trim();
  const tur = al('entriesType') as 'journal' | 'ledger' | 'assets';
  if (!['journal', 'ledger', 'assets'].includes(tur)) throw new DefterHatasi('EDEFTER', `Bilinmeyen defter türü: ${tur}`);
  const vkn = metinOf(ilk(xbrl, 'context', 'entity', 'identifier')).trim();
  if (vkn !== f.vergiNo) throw new DefterHatasi('EDEFTER', 'Defterdeki vergi numarası firmayla aynı değil');
  const [ureticiNo = '', uretici = '', uygulama = '', surum = ''] = al('sourceApplication').split('##');
  const bas = al('periodCoveredStart'), bit = al('periodCoveredEnd');
  const gun = turkiyeZamani(zaman).slice(0, 10);
  const ctx = tur === 'journal' ? 'journal_context' : tur === 'ledger' ? 'ledger_context' : 'assets_context';
  const c = { contextRef: ctx };
  const tl = (ad: string, v: string) => metinEl(ad, v, c);
  const sayac = (ad: string, v: string) => metinEl(ad, v, { ...c, unitRef: 'countable' });
  const basliklar = elemanlar(ilk(xbrl, 'accountingEntries')!, 'entryHeader');
  let govde: string[] = [];
  if (tur !== 'assets') {
    const toplam = new Map<string, bigint>();
    for (const bh of basliklar) for (const d of elemanlar(bh, 'entryDetail')) {
      const ana = metinOf(ilk(d, 'account', 'accountMainID')).trim();
      if (!(VERGI_DETAYI as readonly string[]).includes(ana)) continue;
      const anahtar = ana + metinOf(ilk(d, 'debitCreditCode')).trim();
      toplam.set(anahtar, (toplam.get(anahtar) ?? 0n) + kurusOku(metinOf(ilk(d, 'amount'))));
    }
    let no = 0;
    const satirlar = VERGI_DETAYI.flatMap(h => (['D', 'C'] as const).map(y => eleman('gl-cor:entryDetail', null,
      tl('gl-cor:lineNumber', String(++no)),
      eleman('gl-cor:account', null, tl('gl-cor:accountMainID', h), tl('gl-cor:accountMainDescription', anaHesap(h)?.ad ?? h)),
      metinEl('gl-cor:amount', tutar(toplam.get(h + y) ?? 0n), { ...c, decimals: 'INF', unitRef: 'try' }), tl('gl-cor:debitCreditCode', y),
      eleman('gl-cor:xbrlInfo', null, tl('gl-cor:xbrlInclude', 'period_change')))));
    govde = [eleman('gl-cor:entryHeader', null, tl('gl-cor:qualifierEntry', 'standard'), ...satirlar)];
  }
  const boyut = (Buffer.byteLength(imzaliDefter, 'utf8') / 1048576).toFixed(2);
  const segment = (tur !== 'ledger' ? sayac('gl-bus:numberOfEntries', String(basliklar.length)) : '') + tl('gl-cor:uniqueID', randomUUID()) + sayac('gl-bus:measurableQuantity', boyut);
  const adi = { journal: 'yevmiye defteri', ledger: 'büyük defter', assets: 'envanter defteri' }[tur];
  const xml = cati(f, ctx, {
    entriesType: tur, uniqueID: al('uniqueID'), olusturma: gun < bit ? bit : gun, bas, bit,
    aciklama: `${bas} - ${bit} arası ${f.unvan} ${adi} beratı`, uygulama: { ureticiNo, uretici, uygulama, surum }, olusturan: al('creator') || URUN.ad,
  }, govde, tur === 'assets' ? 'envanter:berat' : 'edefter:berat', { segment, sonEk: metinEl('ds:SignatureValue', imza.imzaDegeri!) });
  const ek = tur === 'journal' ? 'YB' : tur === 'ledger' ? 'KB' : 'EB';
  const beratAdi = dosyaAdi.replace(/-(Y|K|E)-(\d{6})\.xml$/, `-${ek}-$2.xml`);
  if (beratAdi === dosyaAdi) throw new DefterHatasi('EDEFTER', `Defter dosya adı tanınmadı: ${dosyaAdi}`);
  return { dosyaAdi: beratAdi, xml };
}

/** edefter_berat.sch ve envanter_berat.sch kurallarının yerel karşılığı (imza yapısı dahil). Boş dizi: kurallara uyuyor. */
export function beratDogrula(xml: string, dosyaAdi?: string): string[] {
  const h: string[] = [];
  let b: ReturnType<typeof ayristir>;
  try { b = ayristir(xml); } catch (e) { return [(e as Error).message]; }
  if (yerelAd(b.kok.ad) !== 'berat') return ['Ana eleman berat olmalı'];
  const xbrl = ilk(b.kok, 'xbrl');
  if (!xbrl) return ['xbrli:xbrl yok'];
  const di = ilk(xbrl, 'accountingEntries', 'documentInfo');
  const tur = metinOf(ilk(di, 'entriesType')).trim();
  const ent = ilk(xbrl, 'context', 'entity'), seg = ilk(ent, 'segment');
  const vkn = metinOf(ilk(ent, 'identifier')).trim();
  if (!/^\d{10,11}$/.test(vkn)) h.push('identifier 10 haneli VKN ya da 11 haneli TCKN olmalı');
  if (dosyaAdi && !dosyaAdi.includes(vkn + '-')) h.push('Dosya adındaki VKN/TCKN ile identifier aynı olmalı');
  if (tur === 'ledger' && ilk(seg, 'numberOfEntries')) h.push('numberOfEntries yalnız yevmiye beratında bulunabilir');
  if (tur === 'journal' && !ilk(seg, 'numberOfEntries')) h.push('Yevmiye beratında numberOfEntries zorunlu');
  if (!/^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/.test(metinOf(ilk(seg, 'uniqueID')).trim())) h.push('segment uniqueID UUID olmalı');
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(metinOf(ilk(seg, 'measurableQuantity')).trim())) h.push('measurableQuantity zorunlu, en çok 2 ondalık');
  for (const e of hepsiAltta(b.kok)) { const d = nitelik(e, 'decimals'); if (d !== undefined && d !== 'INF') h.push("decimals nitelikleri 'INF' olmalı"); }
  const onek = { journal: 'YEV', ledger: 'KEB', assets: 'ENV' }[tur];
  if (!onek) h.push(`entriesType journal, ledger ya da assets olmalı (${tur})`);
  const uid = metinOf(ilk(di, 'uniqueID')).trim(), bas = metinOf(ilk(di, 'periodCoveredStart')).trim(), bit = metinOf(ilk(di, 'periodCoveredEnd')).trim(), olus = metinOf(ilk(di, 'creationDate')).trim();
  if (onek && !uid.startsWith(onek)) h.push(`documentInfo uniqueID ${onek} ile başlamalı`);
  if (uid.length !== 15) h.push('documentInfo uniqueID 15 karakter olmalı');
  if (!uid.includes(bas.slice(0, 4) + bas.slice(5, 7))) h.push('uniqueID dönemi periodCoveredStart ile aynı olmalı');
  if (bas.slice(0, 7) !== bit.slice(0, 7)) h.push('periodCoveredStart ve End aynı yıl ve ayda olmalı');
  if (tur === 'assets' && bas !== bit) h.push('Envanter beratında periodCoveredStart ve End eşit olmalı');
  if (!(olus >= bit)) h.push('creationDate periodCoveredEnd ile aynı ya da sonra olmalı');
  if (!metinOf(ilk(di, 'sourceApplication')).trim()) h.push('sourceApplication zorunlu');
  if (dosyaAdi && !dosyaAdi.includes(`-${bas.slice(0, 4)}${bas.slice(5, 7)}-`)) h.push('Dosya adındaki dönem periodCoveredStart ile aynı olmalı');
  const ae = ilk(xbrl, 'accountingEntries');
  if (!ae) h.push('gl-cor:accountingEntries zorunlu');
  const basliklar = ae ? elemanlar(ae, 'entryHeader') : [];
  if (tur === 'assets' && basliklar.length) h.push('Envanter beratında entryHeader olmamalı');
  if (tur !== 'assets') {
    if (basliklar.length !== 1) h.push('Vergi detayı için tek entryHeader olmalı');
    const bh = basliklar[0];
    if (bh) {
      if (metinOf(ilk(bh, 'qualifierEntry')).trim() !== 'standard') h.push("qualifierEntry 'standard' olmalı");
      const dl = elemanlar(bh, 'entryDetail');
      if (dl.length !== 10) h.push('Vergi detayında 10 entryDetail olmalı');
      for (const kod of VERGI_DETAYI) for (const y of ['D', 'C']) if (dl.filter(d => metinOf(ilk(d, 'account', 'accountMainID')).trim() === kod && metinOf(ilk(d, 'debitCreditCode')).trim() === y).length !== 1) h.push(`${kod} ${y} satırı tam bir kez olmalı`);
      dl.forEach((d, i) => {
        if (Number(metinOf(ilk(d, 'lineNumber'))) !== i + 1) h.push('lineNumber 1den başlayıp müteselsil olmalı');
        if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(metinOf(ilk(d, 'amount')).trim())) h.push('Vergi detayı tutarı negatif olamaz, en çok 2 ondalık');
        if (metinOf(ilk(d, 'xbrlInfo', 'xbrlInclude')).trim() !== 'period_change') h.push("xbrlInclude 'period_change' olmalı");
      });
    }
  }
  if (!elemanlar(b.kok).some(e => yerelAd(e.ad) === 'SignatureValue')) h.push('Kökte defterin ds:SignatureValue değeri zorunlu');
  const imza = elemanlar(b.kok).filter(e => yerelAd(e.ad) === 'Signature').at(-1);
  if (!imza) h.push('Berat imzası (ds:Signature) yok');
  else {
    if (!nitelik(ilk(imza, 'SignatureValue') ?? b.kok, 'Id')) h.push('ds:SignatureValue Id niteliği taşımalı');
    // Bozuk imzada eksik eleman çökertmemeli; eksiklik imzaDogrula'dan da hata olarak gelir.
    const si = ilk(imza, 'SignedInfo');
    if (!si || elemanlar(si, 'Reference').filter(r => nitelik(r, 'URI') === '').length !== 1) h.push('URI="" olan tek ds:Reference olmalı');
    if (!ilk(imza, 'KeyInfo', 'X509Data', 'X509Certificate')) h.push('ds:X509Certificate zorunlu');
    const ssp = ilk(imza, 'Object', 'QualifyingProperties', 'SignedProperties', 'SignedSignatureProperties');
    if (!ilk(ssp, 'SigningTime')) h.push('xades:SigningTime zorunlu');
    if (!ilk(ssp, 'SigningCertificate')) h.push('xades:SigningCertificate zorunlu');
    const sm = ilk(si, 'SignatureMethod');
    if ((sm ? nitelik(sm, 'Algorithm') ?? '' : '').endsWith('sha1')) h.push('Özet algoritması sha1 olmamalı');
    const d = imzaDogrula(xml);
    if (!d.gecerli) h.push(...d.hatalar.map(x => `İmza: ${x}`));
  }
  return [...new Set(h)];
}

export type EDefterDurumu = 'olusturuldu' | 'imzalandi' | 'berat-alindi';
export interface EDefterKaydi {
  donem: string; durum: EDefterDurumu; yevmiyeOzet: string; kebirOzet: string; olusturan: string; zaman: string; sonGun: string;
  berat?: { zaman: string; yevmiyeOzet: string; kebirOzet: string };
  /** Bölünmüş defterde her parçanın aralığı ve özetleri (ilk parçanınkiler yukarıda da durur) */
  parcalar?: { no: number; bas: string; bit: string; yevmiyeOzet: string; kebirOzet: string; berat?: { yevmiyeOzet: string; kebirOzet: string } }[];
  /** Bu dönemin defteri ve beratı başka programda oluşturuldu, Denk'e aktarıldı (genel.gecis): Denk yeniden göndermez. */
  disProgram?: string;
}
const KART = 'edefter';
export const edefterKaydi = (depo: TamDepo, donem: string) => depo.kart<EDefterKaydi>(KART, donem);

/** Berat yükleme son günü (aylık ya da geçici vergi dönemi tercihine göre; sirkülerle uzatmalar verilebilir). */
export function beratSonGunu(f: Pick<Firma, 'hukukiYapi' | 'eDefterYukleme'>, donem: string, uzatmalar: SureUzatma[] = []): string {
  try { return eDefterBeratSonGunu(f, donem, uzatmalar).sonGun; } catch (e) { throw new DefterHatasi('TAKVIM', (e as Error).message); }
}

/**
 * GİB yazılım uyumluluk onayı durumu. Onay alınınca GİB'in ilan ettiği yazılım adı, sürüm ve onay tarihi buraya yazılır;
 * her yeni sürüm için test senaryoları yeniden tamamlanır (kılavuz 15.01.2026).
 */
export const EDEFTER_UYUMLULUK: { onayli: boolean; surum?: string; onayTarihi?: string; yazilim?: YazilimKimligi; kaynak: string } = {
  onayli: false,
  kaynak: 'https://www.edefter.gov.tr/edefteryazilimuyumlulukbasvurusu.html (okundu 2026-12-09)',
};

/** Yerel saklama dizini: kılavuz 2.2 (15.01.2026) standart ağaç VKN/HESAP DÖNEMİ/AY. */
export function edefterDizini(vergiNo: string, donem: string): string {
  if (!/^\d{10,11}$/.test(vergiNo)) throw new DefterHatasi('VKN', 'Vergi numarası 10 ya da 11 hane olmalı');
  donemAraligi(donem);
  return `${vergiNo}/${donem.slice(0, 4)}/${donem.slice(5, 7)}`;
}

/**
 * Envanter defteri içeriği (VUK 183-188): hesap dönemi sonu bilanço ve hesap bazında kalanlar. e-Envanter defterinin GİB XML
 * şeması (e-Defter Paketi 06.05.2026) henüz indirilip karşılaştırılmadı; bu yüzden yalnız içerik üretilir, XML gibOnayli değildir.
 */
export function envanterDefteri(depo: TamDepo, yil: number) {
  const bit = `${yil}-12-31`;
  const fisler = depo.fisler();
  const m = bakiyeleriCikar(fisler, '0000-01-01', bit, 99);
  const kalanlar = m.satirlar.filter(s => s.borcBakiye || s.alacakBakiye).map(s => ({ hesap: s.hesap, ad: s.ad, borc: s.borcBakiye, alacak: s.alacakBakiye }));
  return { yil, tarih: bit, bilanco: bilanco(fisler, bit), kalanlar, gibOnayli: false as const };
}

/**
 * Dönemi oluşturur, mali mühürle imzalar, beratları üretip imzalar ve GİB'e yükler. Mali müşavir ya da işletme sahibi yapar;
 * aynı dönem iki kez gönderilmez. Akış (e-Defter Paketi): Y ve K imzalanır → imza değerleri YB ve KB beratına yazılır →
 * beratlar imzalanır → GİB'e yüklenir → GİB'in onay mührü eklenmiş beratlar (GIB-...) döner ve saklanır.
 * dosyalar: yerelde saklanacak imzalı defterler, imzalı beratlarımız ve GİB beratları (edefterDizini altında, 10 yıl).
 */
export async function edefterGonder(depo: TamDepo, donem: string, muhur: MaliMuhur, gonderici: EDefterGonderici, kim: Kullanici, zaman = new Date(), uyumluluk: { onayli: boolean; yazilim?: YazilimKimligi; /** yalnız deneme için: parça sınırı */ parcaSiniri?: number } = EDEFTER_UYUMLULUK): Promise<EDefterKaydi & { dosyalar: EDefterDosyasi[] }> {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'e-Defteri mali müşavir ya da işletme sahibi gönderir');
  if (!uyumluluk.onayli) throw new DefterHatasi('UYUMLULUK', 'GİB yazılım uyumluluk onayı alınmadan e-Defter gönderilemez');
  if (edefterKaydi(depo, donem)?.durum === 'berat-alindi') throw new DefterHatasi('TEKRAR', `${donem} beratı zaten alındı`);
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  // Mühür bu firmaya ait ve imza anında geçerli olmalı; aksi hâlde GİB beratı reddeder ya da başkası adına imza atılır.
  const so = sertifikaOzeti({ kimlik: '', etiket: '', der: Buffer.from(muhur.sertifika).toString('hex') }, zaman);
  if (so.vergiNo && so.vergiNo !== f.vergiNo) throw new DefterHatasi('MUHUR', `Mali mühür sertifikası başka bir vergi numarasına ait (${so.vergiNo}); firma ${f.vergiNo}`);
  if (so.suresiGecmis) throw new DefterHatasi('MUHUR', `Mali mühür sertifikası imza zamanında geçerli değil (${so.gecerlilikBas.slice(0, 10)} - ${so.gecerlilikBit.slice(0, 10)})`);
  const uretilen = edefterParcalari(depo, donem, zaman, uyumluluk.yazilim, uyumluluk.parcaSiniri).map(p => ({ p, y: xbrlGlUret(depo, donem, 'Y', zaman, uyumluluk.yazilim, p), k: xbrlGlUret(depo, donem, 'K', zaman, uyumluluk.yazilim, p) }));
  const hatalar = uretilen.flatMap(({ y, k }) => [...edefterDogrula(y.xml, 'Y', y.dosyaAdi), ...edefterDogrula(k.xml, 'K', k.dosyaAdi)]);
  if (hatalar.length) throw new DefterHatasi('EDEFTER', `GİB kurallarına uymuyor: ${hatalar.join('; ')}`);
  const bolunmus = uretilen.length > 1;
  const kayit: EDefterKaydi = {
    donem, durum: 'olusturuldu', yevmiyeOzet: uretilen[0]!.y.ozet, kebirOzet: uretilen[0]!.k.ozet, olusturan: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString(), sonGun: beratSonGunu(f, donem),
    ...(bolunmus ? { parcalar: uretilen.map(({ p, y, k }) => ({ no: p.no, bas: p.bas, bit: p.bit, yevmiyeOzet: y.ozet, kebirOzet: k.ozet })) } : {}),
  };
  depo.kartYaz(KART, donem, kayit);
  const imzali: EDefterDosyasi[] = [], beratlar: EDefterDosyasi[] = [];
  for (const { y, k } of uretilen) {
    const iy = await xadesImzala(y.xml, muhur, zaman), ik = await xadesImzala(k.xml, muhur, zaman);
    imzali.push({ dosyaAdi: y.dosyaAdi, xml: iy }, { dosyaAdi: k.dosyaAdi, xml: ik });
    const yb = beratUret(depo, iy, y.dosyaAdi, zaman), kb = beratUret(depo, ik, k.dosyaAdi, zaman);
    beratlar.push({ dosyaAdi: yb.dosyaAdi, xml: await xadesImzala(yb.xml, muhur, zaman) }, { dosyaAdi: kb.dosyaAdi, xml: await xadesImzala(kb.xml, muhur, zaman) });
  }
  const bh = beratlar.flatMap(b => beratDogrula(b.xml, b.dosyaAdi).map(x => `${b.dosyaAdi}: ${x}`));
  if (bh.length) throw new DefterHatasi('EDEFTER', `Berat GİB kurallarına uymuyor: ${bh.join('; ')}`);
  depo.kartYaz(KART, donem, { ...kayit, durum: 'imzalandi' });
  const b = await gonderici.yukle({ donem, beratlar });
  // GİB beratı bizim imzamızı içermeli (GİB onay mührünü karşı imza olarak ekler).
  const gib = beratlar.map(br => {
    const deger = imzaDogrula(br.xml).imzaDegeri!;
    const g = b.gibBeratlari.find(x => x.dosyaAdi === `GIB-${br.dosyaAdi}`) ?? b.gibBeratlari.find(x => x.xml.includes(deger));
    if (!g || !g.xml.replace(/\s/g, '').includes(deger)) throw new DefterHatasi('BERAT', `${br.dosyaAdi} için GİB beratı dönmedi ya da bizim imzamızı içermiyor`);
    return g;
  });
  const oz = (x: string) => createHash('sha256').update(x).digest('hex');
  const son: EDefterKaydi = {
    ...kayit, durum: 'berat-alindi', berat: { zaman: b.zaman, yevmiyeOzet: oz(gib[0]!.xml), kebirOzet: oz(gib[1]!.xml) },
    ...(kayit.parcalar ? { parcalar: kayit.parcalar.map((p, i) => ({ ...p, berat: { yevmiyeOzet: oz(gib[2 * i]!.xml), kebirOzet: oz(gib[2 * i + 1]!.xml) } })) } : {}),
  };
  const maddeSayisi = uretilen.reduce((a, u) => a + u.y.maddeSayisi, 0);
  depo.islemde(() => {
    depo.kartYaz(KART, donem, son);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: son.olusturan, islem: 'e-Defter berat', ayrinti: `${donem} yevmiye ${maddeSayisi} madde${bolunmus ? `, ${uretilen.length} parça` : ''}` });
  });
  const dosyalar = [...imzali, ...beratlar, ...gib];
  return { ...son, dosyalar };
}
