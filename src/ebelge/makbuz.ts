import { DefterHatasi } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { Firma } from '../kartlar/firma.ts';
import type { Cari } from '../kartlar/cari.ts';
import type { Smm } from '../belge/smm.ts';
import type { Mustahsil } from '../belge/mustahsil.ts';
import { e, t, xmlOku, bul, hepsi, metin } from './xml.ts';
import { ublTutar, ublOku } from './ubl.ts';
import { BELGE_NO } from './irsaliye.ts';

/**
 * e-Serbest Meslek Makbuzu (e-SMM) ve e-Müstahsil Makbuzu (e-MM) UBL-TR belgeleri (hizmet: belge.smm, belge.mustahsil;
 * VUK GT 509 V.5). İkisi de e-Arşiv altyapısıyla, özel entegratör üzerinden GİB'e raporlanır; alıcıya posta kutusuyla gitmez.
 *
 * e-MM kaynağı: GİB "UBL-TR Müstahsil Makbuzu Kılavuzu" V1.1 (22.05.2026, ebelge.gib.gov.tr, okundu 2026-12-09):
 *   kök CreditNote, CustomizationID TR1.2.1, ProfileID EARSIVBELGE, CreditNoteTypeCode MUSTAHSILMAKBUZ;
 *   düzenleyen (alan) AccountingSupplierParty, çiftçi AccountingCustomerParty; kesintiler TaxTotal altında,
 *   gelir vergisi kesintisi vergi kodu 0003. 05.11.2026'dan itibaren SMS doğrulaması: çiftçinin Contact/Telephone,
 *   Contact/Name = "SMS", Contact/ID = SMS kodu; düzenleyenin Contact/OtherCommunication/ChannelCode name="SMS_PROVIDER"
 *   alanında SMS hizmeti aldığı uygulamanın adı, Value alanında onun VKN'si.
 * e-SMM: GİB ayrı UBL kılavuzu yayımlamadı; entegratörlerin kabul ettiği yapı kök Invoice, ProfileID EARSIVBELGE,
 *   InvoiceTypeCode SERBESTMESLEKMAKBUZU; KDV 0015, gelir vergisi kesintisi 0003 TaxTotal altında; ödenecek tutar
 *   brüt + KDV - stopaj (karekod kılavuzu V1.0 e-SMM alanları: brutucret, kdvtutari, gvstopaj, netucret, tahsilat).
 *   Kesin yapı entegratör test ortamında doğrulanacak (dogrulandi:false).
 *
 * Diğer e-MM kesinti kodları (UBL-TR kod listesi): 8001 borsa tescil ücreti, 9040 mera fonu. SGK prim kesintisinin
 * GİB kod listesinde kodu yok; entegratör örneklerinde "SGK_PRIM" görülüyor, test ortamında doğrulanacak.
 */
export const VERGI_KODU = { gvStopaj: '0003', kdv: '0015', borsaTescil: '8001', meraFonu: '9040', sgkPrim: 'SGK_PRIM' } as const;
/** SMS doğrulamasının zorunlu olduğu ilk gün (GİB e-MM duyurusu, 22.05.2026) */
export const EMM_SMS_BASLANGIC = '2026-11-05';

export interface SmsDogrulama {
  /** Çiftçinin SMS gönderilen cep telefonu (5xxxxxxxxx) */
  telefon: string;
  /** Çiftçinin telefonuna gelen kod */
  kod: string;
  /** SMS'i gönderen hizmetin adı ve VKN'si */
  saglayici: { ad: string; vkn: string };
}

export interface MakbuzSecenek { ettn: string; saat: string; gonderimSekli?: 'ELEKTRONIK' | 'KAGIT' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NS = (kok: string) => ({
  xmlns: `urn:oasis:names:specification:ubl:schema:xsd:${kok}-2`,
  'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
});
const tl = (ad: string, k: Kurus) => t(ad, ublTutar(k), { currencyID: 'TRY' });

interface TarafBilgisi { kimlik: string; unvan: string; adres?: string | undefined; il?: string | undefined; ilce?: string | undefined; postaKodu?: string | undefined; ulke?: string | undefined; vergiDairesi?: string | undefined; iletisim?: string }
function taraf(ad: string, p: TarafBilgisi) {
  const tckn = p.kimlik.length === 11;
  const kisi = tckn ? p.unvan.trim().split(/\s+/) : null;
  return e(ad, null, e('cac:Party', null,
    e('cac:PartyIdentification', null, t('cbc:ID', p.kimlik, { schemeID: tckn ? 'TCKN' : 'VKN' })),
    kisi ? '' : e('cac:PartyName', null, t('cbc:Name', p.unvan)),
    e('cac:PostalAddress', null, t('cbc:StreetName', p.adres ?? '-'), t('cbc:CitySubdivisionName', p.ilce ?? '-'), t('cbc:CityName', p.il ?? '-'),
      p.postaKodu ? t('cbc:PostalZone', p.postaKodu) : '', e('cac:Country', null, t('cbc:Name', p.ulke ?? 'Türkiye'))),
    p.vergiDairesi ? e('cac:PartyTaxScheme', null, e('cac:TaxScheme', null, t('cbc:Name', p.vergiDairesi))) : '',
    p.iletisim ?? '',
    kisi ? e('cac:Person', null, t('cbc:FirstName', kisi.length > 1 ? kisi.slice(0, -1).join(' ') : kisi[0]), t('cbc:FamilyName', kisi.length > 1 ? kisi.at(-1) : '-')) : '',
  ));
}

const altVergi = (matrah: Kurus, tutar: Kurus, oran: string | undefined, kod: string, ad: string, sira: number) => e('cac:TaxSubtotal', null,
  tl('cbc:TaxableAmount', matrah), tl('cbc:TaxAmount', tutar), t('cbc:CalculationSequenceNumeric', sira), oran !== undefined ? t('cbc:Percent', oran) : '',
  e('cac:TaxCategory', null, e('cac:TaxScheme', null, t('cbc:Name', ad), t('cbc:TaxTypeCode', kod))));

function ortakKontrol(s: MakbuzSecenek, no: string) {
  if (!UUID.test(s.ettn)) throw new DefterHatasi('MAKBUZ', 'ETTN UUID biçiminde olmalı');
  if (!BELGE_NO.test(no)) throw new DefterHatasi('MAKBUZ', `Makbuz numarası GİB biçiminde değil: ${no}`);
}

/** Serbest meslek makbuzundan imzasız e-SMM (UBL Invoice) üretir. */
export function eSmmUret(m: Smm, firma: Firma, alici: Cari, s: MakbuzSecenek): string {
  ortakKontrol(s, m.no);
  const kdvOrani = m.kdvOrani ?? (m.brut ? (m.kdv * 100n + m.brut / 2n) / m.brut : 0n);
  const stopajOrani = m.stopajOrani ?? (m.stopaj ? Number((m.stopaj * 100n + m.brut / 2n) / m.brut) : 0);
  const vergiler = [
    altVergi(m.brut, m.kdv, kdvOrani.toString(), VERGI_KODU.kdv, 'KDV', 1),
    ...(m.stopaj ? [altVergi(m.brut, m.stopaj, String(stopajOrani), VERGI_KODU.gvStopaj, 'GV STOPAJI', 2)] : []),
  ];
  const odenecek = m.brut + m.kdv - m.stopaj;
  const xml = '<?xml version="1.0" encoding="UTF-8"?>' + e('Invoice', NS('Invoice'),
    t('cbc:UBLVersionID', '2.1'), t('cbc:CustomizationID', 'TR1.2.1'), t('cbc:ProfileID', 'EARSIVBELGE'), t('cbc:ID', m.no), t('cbc:CopyIndicator', 'false'),
    t('cbc:UUID', s.ettn), t('cbc:IssueDate', m.tarih), t('cbc:IssueTime', s.saat), t('cbc:InvoiceTypeCode', 'SERBESTMESLEKMAKBUZU'),
    t('cbc:DocumentCurrencyCode', 'TRY'), t('cbc:LineCountNumeric', 1),
    e('cac:AdditionalDocumentReference', null, t('cbc:ID', s.gonderimSekli ?? 'ELEKTRONIK'), t('cbc:IssueDate', m.tarih), t('cbc:DocumentTypeCode', 'SEND_TYPE')),
    taraf('cac:AccountingSupplierParty', { kimlik: firma.vergiNo, unvan: firma.unvan, adres: firma.adres, il: firma.il, ilce: firma.ilce, postaKodu: firma.postaKodu, vergiDairesi: firma.vergiDairesi }),
    taraf('cac:AccountingCustomerParty', { kimlik: alici.vergiNo ?? '11111111111', unvan: alici.unvan, adres: alici.adres, il: alici.il, ilce: alici.ilce, ulke: alici.ulke, vergiDairesi: alici.vergiDairesi }),
    e('cac:TaxTotal', null, tl('cbc:TaxAmount', m.kdv + m.stopaj), ...vergiler),
    e('cac:LegalMonetaryTotal', null, tl('cbc:LineExtensionAmount', m.brut), tl('cbc:TaxExclusiveAmount', m.brut), tl('cbc:TaxInclusiveAmount', m.brut + m.kdv), tl('cbc:PayableAmount', odenecek)),
    e('cac:InvoiceLine', null, t('cbc:ID', 1), t('cbc:InvoicedQuantity', '1', { unitCode: 'C62' }), tl('cbc:LineExtensionAmount', m.brut),
      e('cac:TaxTotal', null, tl('cbc:TaxAmount', m.kdv + m.stopaj), ...vergiler),
      e('cac:Item', null, t('cbc:Name', m.aciklama)), e('cac:Price', null, tl('cbc:PriceAmount', m.brut))),
  );
  const h = makbuzDogrula(xml);
  if (h.length) throw new DefterHatasi('MAKBUZ', `e-SMM kurallara uymuyor: ${h.join('; ')}`);
  return xml;
}

/** Müstahsil makbuzundan imzasız e-MM (UBL CreditNote) üretir. 05.11.2026'dan itibaren SMS doğrulaması zorunlu. */
export function eMmUret(m: Mustahsil, firma: Firma, ciftci: Cari, sms: SmsDogrulama | undefined, s: MakbuzSecenek): string {
  ortakKontrol(s, m.no);
  if (m.tarih >= EMM_SMS_BASLANGIC && !sms) throw new DefterHatasi('SMS', `${EMM_SMS_BASLANGIC} tarihinden itibaren e-Müstahsil makbuzunda çiftçinin telefonuna giden SMS kodu zorunlu`);
  if (sms && !/^5\d{9}$/.test(sms.telefon.replace(/\D/g, '').replace(/^(90|0)/, ''))) throw new DefterHatasi('SMS', 'Çiftçinin cep telefonu 5xx xxx xx xx biçiminde olmalı');
  if (sms && (!sms.kod.trim() || !sms.saglayici.ad.trim() || !/^\d{10}$/.test(sms.saglayici.vkn))) throw new DefterHatasi('SMS', 'SMS kodu ve SMS hizmeti veren uygulamanın adı ile 10 haneli VKN\'si zorunlu');
  // Kalem bazında kesinti: her kalem kendi payı; yuvarlama farkı son kaleme.
  let kalan = m.stopaj;
  const kalemStopaj = m.kalemler.map((k, i) => {
    const v = i === m.kalemler.length - 1 ? kalan : oranla(k.tutar, BigInt(m.stopajOrani * 100), 10_000n);
    kalan -= v; return v;
  });
  const kesintiler = m.stopaj + m.meraFonu + m.borsaTescilUcreti + m.sgkPrim;
  const toplamVergiler = [
    ...(m.stopaj ? [altVergi(m.brut, m.stopaj, String(m.stopajOrani), VERGI_KODU.gvStopaj, 'GELİR VERGİSİ STOPAJI', 1)] : []),
    ...(m.meraFonu ? [altVergi(m.brut, m.meraFonu, undefined, VERGI_KODU.meraFonu, 'MERA FONU', 2)] : []),
    ...(m.borsaTescilUcreti ? [altVergi(m.brut, m.borsaTescilUcreti, undefined, VERGI_KODU.borsaTescil, 'BORSA TESCİL ÜCRETİ', 3)] : []),
    ...(m.sgkPrim ? [altVergi(m.brut, m.sgkPrim, undefined, VERGI_KODU.sgkPrim, 'SGK PRİM KESİNTİSİ', 4)] : []),
  ];
  const tel = sms?.telefon.replace(/\D/g, '').replace(/^(90|0)/, '');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>' + e('CreditNote', NS('CreditNote'),
    t('cbc:UBLVersionID', '2.1'), t('cbc:CustomizationID', 'TR1.2.1'), t('cbc:ProfileID', 'EARSIVBELGE'), t('cbc:ID', m.no), t('cbc:CopyIndicator', 'false'),
    t('cbc:UUID', s.ettn), t('cbc:IssueDate', m.tarih), t('cbc:IssueTime', s.saat), t('cbc:CreditNoteTypeCode', 'MUSTAHSILMAKBUZ'),
    t('cbc:DocumentCurrencyCode', 'TRY'), t('cbc:LineCountNumeric', m.kalemler.length),
    e('cac:AdditionalDocumentReference', null, t('cbc:ID', s.gonderimSekli ?? 'ELEKTRONIK'), t('cbc:IssueDate', m.tarih), t('cbc:DocumentTypeCode', 'SEND_TYPE')),
    taraf('cac:AccountingSupplierParty', { kimlik: firma.vergiNo, unvan: firma.unvan, adres: firma.adres, il: firma.il, ilce: firma.ilce, postaKodu: firma.postaKodu, vergiDairesi: firma.vergiDairesi,
      ...(sms ? { iletisim: e('cac:Contact', null, e('cac:OtherCommunication', null, t('cbc:ChannelCode', sms.saglayici.ad, { name: 'SMS_PROVIDER' }), t('cbc:Value', sms.saglayici.vkn))) } : {}) }),
    taraf('cac:AccountingCustomerParty', { kimlik: m.tckn, unvan: m.ciftci, adres: ciftci.adres, il: ciftci.il, ilce: ciftci.ilce,
      ...(sms ? { iletisim: e('cac:Contact', null, t('cbc:ID', sms.kod.trim()), t('cbc:Name', 'SMS'), t('cbc:Telephone', tel)) } : {}) }),
    e('cac:TaxTotal', null, tl('cbc:TaxAmount', kesintiler), ...toplamVergiler),
    e('cac:LegalMonetaryTotal', null, tl('cbc:LineExtensionAmount', m.brut), tl('cbc:TaxExclusiveAmount', m.brut), tl('cbc:TaxInclusiveAmount', m.brut - kesintiler), tl('cbc:PayableAmount', m.net)),
    ...m.kalemler.map((k, i) => e('cac:CreditNoteLine', null, t('cbc:ID', i + 1), t('cbc:CreditedQuantity', k.miktar, { unitCode: k.birim }), tl('cbc:LineExtensionAmount', k.tutar),
      e('cac:TaxTotal', null, tl('cbc:TaxAmount', kalemStopaj[i]!), altVergi(k.tutar, kalemStopaj[i]!, String(m.stopajOrani), VERGI_KODU.gvStopaj, 'GELİR VERGİSİ STOPAJI', 1)),
      e('cac:Item', null, t('cbc:Name', k.aciklama)), e('cac:Price', null, tl('cbc:PriceAmount', k.birimFiyat)))),
  );
  const h = makbuzDogrula(xml);
  if (h.length) throw new DefterHatasi('MAKBUZ', `e-MM kurallara uymuyor: ${h.join('; ')}`);
  return xml;
}

/** e-SMM ve e-MM belgesini kılavuz kurallarına göre denetler (numara, ETTN, senaryo, tip, taraflar, toplamlar, SMS). */
export function makbuzDogrula(xml: string): string[] {
  const d = xmlOku(xml), h: string[] = [];
  const smm = d.ad === 'Invoice', mm = d.ad === 'CreditNote';
  if (!smm && !mm) return [`Makbuz belgesi değil: ${d.ad}`];
  if (metin(d, 'ProfileID') !== 'EARSIVBELGE') h.push('Senaryo EARSIVBELGE olmalı');
  if (metin(d, 'CustomizationID') !== 'TR1.2.1') h.push('CustomizationID TR1.2.1 olmalı');
  if (smm && metin(d, 'InvoiceTypeCode') !== 'SERBESTMESLEKMAKBUZU') h.push('Tip SERBESTMESLEKMAKBUZU olmalı');
  if (mm && metin(d, 'CreditNoteTypeCode') !== 'MUSTAHSILMAKBUZ') h.push('Tip MUSTAHSILMAKBUZ olmalı');
  if (!BELGE_NO.test(metin(d, 'ID') ?? '')) h.push('Numara GİB biçiminde değil');
  if (!UUID.test(metin(d, 'UUID') ?? '')) h.push('ETTN UUID biçiminde değil');
  const musteri = bul(d, 'AccountingCustomerParty/Party');
  const mkimlik = bul(musteri, 'PartyIdentification/ID');
  if (mm) {
    if (mkimlik?.nitelik.schemeID !== 'TCKN' || mkimlik.metin.trim().length !== 11) h.push('Çiftçinin 11 haneli T.C. kimlik numarası zorunlu');
    if (!metin(musteri, 'Person/FirstName') || !metin(musteri, 'Person/FamilyName')) h.push('Çiftçinin adı ve soyadı zorunlu');
    if ((metin(d, 'IssueDate') ?? '') >= EMM_SMS_BASLANGIC) {
      if (metin(musteri, 'Contact/Name') !== 'SMS' || !metin(musteri, 'Contact/ID') || !metin(musteri, 'Contact/Telephone')) h.push('SMS doğrulaması (kod, telefon) eksik');
      const ileti = bul(d, 'AccountingSupplierParty/Party/Contact/OtherCommunication');
      if (bul(ileti, 'ChannelCode')?.nitelik.name !== 'SMS_PROVIDER' || !metin(ileti, 'Value')) h.push('SMS hizmet sağlayıcısı bilgisi eksik');
    }
  }
  const satirAdi = smm ? 'InvoiceLine' : 'CreditNoteLine';
  const satirlar = hepsi(d, satirAdi);
  if (!satirlar.length) h.push('En az bir kalem olmalı');
  for (const s of satirlar) if (!metin(s, 'Item/Name')) h.push(`Kalem ${metin(s, 'ID')}: açıklama yok`);
  try {
    const top = (yol: string) => ublOku(metin(d, `LegalMonetaryTotal/${yol}`));
    const satirToplam = satirlar.reduce((a, s) => a + ublOku(metin(s, 'LineExtensionAmount')), 0n);
    if (satirToplam !== top('LineExtensionAmount')) h.push('Kalem toplamı belge toplamıyla tutmuyor');
    const alt = hepsi(bul(d, 'TaxTotal'), 'TaxSubtotal').map(x => ({ kod: metin(x, 'TaxCategory/TaxScheme/TaxTypeCode'), tutar: ublOku(metin(x, 'TaxAmount')) }));
    const vergi = ublOku(metin(d, 'TaxTotal/TaxAmount'));
    if (alt.reduce((a, x) => a + x.tutar, 0n) !== vergi) h.push('Vergi alt toplamları toplam vergiyle tutmuyor');
    const kdv = alt.filter(x => x.kod === VERGI_KODU.kdv).reduce((a, x) => a + x.tutar, 0n);
    const kesinti = vergi - kdv;
    if (smm && top('PayableAmount') !== top('TaxExclusiveAmount') + kdv - kesinti) h.push('Ödenecek tutar brüt + KDV - stopaj ile tutmuyor');
    if (mm && kdv !== 0n) h.push('Müstahsil makbuzunda KDV olmaz');
    if (mm && top('PayableAmount') !== top('TaxExclusiveAmount') - kesinti) h.push('Ödenecek tutar brüt - kesintiler ile tutmuyor');
  } catch (x) { h.push(`Tutar okunamadı: ${(x as Error).message}`); }
  return h;
}
