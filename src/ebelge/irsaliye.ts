import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Firma } from '../kartlar/firma.ts';
import type { Cari } from '../kartlar/cari.ts';
import type { SatisBelgesi } from '../satis/siparis.ts';
import { e, t, xmlOku, bul, hepsi, metin, type XmlDugum } from './xml.ts';
import { ublTutar } from './ubl.ts';

/**
 * e-İrsaliye belgesi (hizmet: satis.siparis-irsaliye, ebelge.gonder-al; VUK GT 509 V.4, UBL-TR 1.2.1 DespatchAdvice).
 *
 * Kaynak: GİB UBL-TR 1.2.1 paketi (Irsaliye-Ornek1.xml) ve e-Fatura paketi şematron kuralları
 * (UBL-TR_Common_Schematron.xml, UBL-TR_Codelist.xml; ebelge.gib.gov.tr, okundu 2026-12-09). irsaliyeDogrula bu
 * kuralları birebir uygular, böylece entegratöre gitmeden önce GİB'in reddedeceği belge yakalanır.
 *
 * GİB kuralları (şematrondan):
 * - Numara: 3 harf/rakam + yıl + 9 hane (IRS2026000000001). ETTN UUID. CustomizationID TR1.2 ya da TR1.2.1.
 * - Senaryo: TEMELIRSALIYE (HKSIRSALIYE, IDISIRSALIYE özel). Tip: SEVK ya da MATBUDAN (MATBUDAN'da kâğıt irsaliyenin no ve tarihi zorunlu).
 * - Fiili sevk tarihi ve saati zorunlu (Shipment/Delivery/Despatch).
 * - Teslim adresi zorunlu: ilçe, il, ülke ve 5 haneli posta kodu (il kodu 01-81 ile başlar).
 * - Ya şoför (ad, soyad, TCKN) ya da taşıyıcı firma bulunmalı; şoför varsa araç plakası zorunlu.
 *   Plaka biçimi: il kodu + harf + rakam (34ABC123), yabancı plaka ayrı şema adıyla.
 * - Her satırda sıra no, teslim miktarı ve birim kodu, mal adı.
 * - Taraflarda VKN (10 hane, unvan zorunlu) ya da TCKN (11 hane, ad soyad zorunlu), ikisi birden olamaz.
 */
export interface Sofor { ad: string; soyad: string; tckn: string }
export interface SevkBilgisi {
  /** Mal kendi aracımızla gidiyorsa şoför(ler) ve plaka; taşıma firmasıyla gidiyorsa taşıyıcı. En az biri zorunlu. */
  soforler?: Sofor[];
  plaka?: string;
  /** Yabancı plaka mı (şema adı YABANCIPLAKA) */
  yabanciPlaka?: boolean;
  dorsePlakalari?: string[];
  tasiyici?: { vkn: string; unvan: string; il?: string; ilce?: string };
  /** Malın teslim edileceği adres (alıcının adresinden farklı olabilir: şube, şantiye) */
  teslimAdresi: { adres?: string; ilce: string; il: string; postaKodu: string; ulke?: string };
  /** Fiili sevk saati (SS:DD:ss), Türkiye saati */
  sevkSaati: string;
  /** Sipariş numarası ve tarihi (varsa) */
  siparis?: { no: string; tarih: string };
}

export interface IrsaliyeSecenek { ettn: string; saat: string; senaryo?: 'TEMELIRSALIYE'; tip?: 'SEVK' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BELGE_NO = /^[A-Z0-9]{3}20[0-9]{2}[0-9]{9}$/;
const PLAKA = /^(0[1-9]|[1-7][0-9]|8[01])[A-Z]+[0-9]+$/;
const YABANCI_PLAKA = /^[A-Z0-9_-]+$/;
const POSTA_KODU = /^((0[1-9])|([1-7][0-9])|(8[0-1]))[0-9]{3}$/;
/** Plakayı GİB biçimine getirir: boşluk ve tire atılır, büyük harf (Türkçe İ/ı dahil). */
export const plakaDuzelt = (p: string) => p.toLocaleUpperCase('tr-TR').replace(/[\s-]/g, '').replace(/İ/g, 'I');

/** Taraf (VKN ise unvan, TCKN ise ad soyad). Adres alıcı kartından. */
function taraf(ad: string, vkn: string, unvan: string, adres: { adres?: string | undefined; il?: string | undefined; ilce?: string | undefined; postaKodu?: string | undefined; ulke?: string | undefined }, vergiDairesi?: string) {
  const tckn = vkn.length === 11;
  const kisi = tckn ? unvan.trim().split(/\s+/) : null;
  return e(ad, null, e('cac:Party', null,
    e('cac:PartyIdentification', null, t('cbc:ID', vkn, { schemeID: tckn ? 'TCKN' : 'VKN' })),
    kisi ? '' : e('cac:PartyName', null, t('cbc:Name', unvan)),
    e('cac:PostalAddress', null, t('cbc:StreetName', adres.adres ?? '-'), t('cbc:CitySubdivisionName', adres.ilce ?? '-'), t('cbc:CityName', adres.il ?? '-'),
      adres.postaKodu ? t('cbc:PostalZone', adres.postaKodu) : '', e('cac:Country', null, t('cbc:Name', adres.ulke ?? 'Türkiye'))),
    vergiDairesi ? e('cac:PartyTaxScheme', null, e('cac:TaxScheme', null, t('cbc:Name', vergiDairesi))) : '',
    kisi ? e('cac:Person', null, t('cbc:FirstName', kisi.length > 1 ? kisi.slice(0, -1).join(' ') : kisi[0]), t('cbc:FamilyName', kisi.length > 1 ? kisi.at(-1) : '-')) : '',
  ));
}

/** Sevk edilmiş satış irsaliyesinden imzasız UBL-TR DespatchAdvice üretir. Üretilen belge irsaliyeDogrula'dan geçmezse hata verir. */
export function eIrsaliyeUret(irs: SatisBelgesi, firma: Firma, alici: Cari, sevk: SevkBilgisi, s: IrsaliyeSecenek): string {
  if (irs.tur !== 'irsaliye') throw new DefterHatasi('IRSALIYE', `${irs.no} irsaliye değil`);
  if (irs.durum === 'iptal') throw new DefterHatasi('IPTAL', `${irs.no} iptal edilmiş; e-İrsaliye düzenlenemez`);
  if (!irs.sevkTarihi) throw new DefterHatasi('IRSALIYE', 'Fiili sevk tarihi yok');
  if (!alici.vergiNo) throw new DefterHatasi('IRSALIYE', `${alici.unvan} için VKN/TCKN girilmeli`);
  if (!UUID.test(s.ettn)) throw new DefterHatasi('IRSALIYE', 'ETTN UUID biçiminde olmalı');
  const soforler = sevk.soforler ?? [];
  const plaka = sevk.plaka ? plakaDuzelt(sevk.plaka) : undefined;
  const pb = 'TRY';
  const deger = irs.kalemler.reduce((a, k) => a + satirTutari(k.miktar, k.birimFiyat), 0n);
  const satirlar = irs.kalemler.map((k, i) => e('cac:DespatchLine', null,
    t('cbc:ID', i + 1),
    t('cbc:DeliveredQuantity', k.miktar, { unitCode: k.birim }),
    irs.kaynakKalemleri?.[i] !== undefined ? e('cac:OrderLineReference', null, t('cbc:LineID', (irs.kaynakKalemleri[i]! + 1))) : e('cac:OrderLineReference', null, t('cbc:LineID', i + 1)),
    e('cac:Item', null, t('cbc:Name', k.aciklama), k.stokKodu ? e('cac:SellersItemIdentification', null, t('cbc:ID', k.stokKodu)) : ''),
    // Satır değeri bilgi amaçlıdır (GİB örneğindeki gibi Shipment/GoodsItem/InvoiceLine altında); irsaliye vergi taşımaz.
    e('cac:Shipment', null, t('cbc:ID', ''), e('cac:GoodsItem', null, e('cac:InvoiceLine', null,
      t('cbc:ID', ''), t('cbc:InvoicedQuantity', '0'), t('cbc:LineExtensionAmount', ublTutar(satirTutari(k.miktar, k.birimFiyat)), { currencyID: pb }),
      e('cac:Item', null, t('cbc:Name', '')), e('cac:Price', null, t('cbc:PriceAmount', ublTutar(k.birimFiyat), { currencyID: pb }))))),
  ));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>' + e('DespatchAdvice', {
    xmlns: 'urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2',
    'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  },
    t('cbc:UBLVersionID', '2.1'), t('cbc:CustomizationID', 'TR1.2.1'), t('cbc:ProfileID', s.senaryo ?? 'TEMELIRSALIYE'), t('cbc:ID', irs.no),
    t('cbc:CopyIndicator', 'false'), t('cbc:UUID', s.ettn), t('cbc:IssueDate', irs.tarih), t('cbc:IssueTime', s.saat),
    t('cbc:DespatchAdviceTypeCode', s.tip ?? 'SEVK'), irs.not ? t('cbc:Note', irs.not) : '',
    sevk.siparis ? e('cac:OrderReference', null, t('cbc:ID', sevk.siparis.no), t('cbc:IssueDate', sevk.siparis.tarih)) : '',
    taraf('cac:DespatchSupplierParty', firma.vergiNo, firma.unvan, { adres: firma.adres, il: firma.il, ilce: firma.ilce, postaKodu: firma.postaKodu }, firma.vergiDairesi),
    taraf('cac:DeliveryCustomerParty', alici.vergiNo, alici.unvan, { adres: alici.adres, il: alici.il, ilce: alici.ilce, ulke: alici.ulke }, alici.vergiDairesi),
    e('cac:Shipment', null,
      t('cbc:ID', ''),
      e('cac:GoodsItem', null, t('cbc:ValueAmount', ublTutar(deger), { currencyID: pb })),
      soforler.length || plaka ? e('cac:ShipmentStage', null,
        plaka ? e('cac:TransportMeans', null, e('cac:RoadTransport', null, t('cbc:LicensePlateID', plaka, { schemeID: sevk.yabanciPlaka ? 'YABANCIPLAKA' : 'PLAKA' }))) : '',
        ...soforler.map(d => e('cac:DriverPerson', null, t('cbc:FirstName', d.ad), t('cbc:FamilyName', d.soyad), t('cbc:Title', 'Şoför'), t('cbc:NationalityID', d.tckn))),
      ) : '',
      e('cac:Delivery', null,
        e('cac:DeliveryAddress', null, t('cbc:StreetName', sevk.teslimAdresi.adres ?? '-'), t('cbc:CitySubdivisionName', sevk.teslimAdresi.ilce), t('cbc:CityName', sevk.teslimAdresi.il),
          t('cbc:PostalZone', sevk.teslimAdresi.postaKodu), e('cac:Country', null, t('cbc:Name', sevk.teslimAdresi.ulke ?? 'Türkiye'))),
        sevk.tasiyici ? e('cac:CarrierParty', null,
          e('cac:PartyIdentification', null, t('cbc:ID', sevk.tasiyici.vkn, { schemeID: sevk.tasiyici.vkn.length === 11 ? 'TCKN' : 'VKN' })),
          e('cac:PartyName', null, t('cbc:Name', sevk.tasiyici.unvan)),
          e('cac:PostalAddress', null, t('cbc:CitySubdivisionName', sevk.tasiyici.ilce ?? '-'), t('cbc:CityName', sevk.tasiyici.il ?? '-'), e('cac:Country', null, t('cbc:Name', 'Türkiye')))) : '',
        e('cac:Despatch', null, t('cbc:ActualDespatchDate', irs.sevkTarihi), t('cbc:ActualDespatchTime', sevk.sevkSaati)),
      ),
      sevk.dorsePlakalari?.length ? e('cac:TransportHandlingUnit', null, ...sevk.dorsePlakalari.map(p => e('cac:TransportEquipment', null, t('cbc:ID', plakaDuzelt(p), { schemeID: 'DORSEPLAKA' })))) : '',
    ),
    ...satirlar,
  );
  const h = irsaliyeDogrula(xml);
  if (h.length) throw new DefterHatasi('IRSALIYE', `e-İrsaliye GİB kurallarına uymuyor: ${h.join('; ')}`);
  return xml;
}

/** miktar (ondalık metin) × birim fiyat (kuruş), kuruşa yuvarlanır */
function satirTutari(miktar: string, birimFiyat: bigint): bigint {
  const [tam, kes = ''] = miktar.split('.');
  const m = BigInt(tam!) * 10_000n + BigInt((kes + '0000').slice(0, 4));
  return (m * birimFiyat + 5_000n) / 10_000n;
}

const bos = (s: string | undefined) => !s || !s.trim();

function tarafKontrol(p: XmlDugum | undefined, ad: string, h: string[]) {
  if (!p) { h.push(`${ad} yok`); return; }
  const kimlikler = hepsi(p, 'PartyIdentification').map(x => bul(x, 'ID')).filter((x): x is XmlDugum => !!x);
  const vkn = kimlikler.filter(x => x.nitelik.schemeID === 'VKN'), tckn = kimlikler.filter(x => x.nitelik.schemeID === 'TCKN');
  if (vkn.length + tckn.length !== 1) h.push(`${ad}: tek bir VKN ya da TCKN olmalı`);
  for (const v of vkn) if (v.metin.trim().length !== 10) h.push(`${ad}: VKN 10 hane olmalı`);
  for (const v of tckn) if (v.metin.trim().length !== 11) h.push(`${ad}: TCKN 11 hane olmalı`);
  if (vkn.length && bos(metin(p, 'PartyName/Name'))) h.push(`${ad}: VKN'li tarafta unvan zorunlu`);
  if (tckn.length && (bos(metin(p, 'Person/FirstName')) || bos(metin(p, 'Person/FamilyName')))) h.push(`${ad}: TCKN'li tarafta ad ve soyad zorunlu`);
}

/**
 * GİB şematronunun DespatchAdvice kurallarını uygular (UBL-TR_Common_Schematron: DespatchAdviceTypeCodeCheck, InvoiceIDCheck,
 * CustomizationIDCheck, ProfileIDTypeDespatchAdvice, DespatchDateCheck, DespatchTimeCheck, DespatchAddressCheck,
 * DespatchCarrierDriverCheck, LicensePlateIDCheck, LicensePlateIDSchemeIDCheck, TransportEquipmentIDSchemeIDCheck,
 * DeliveredQuantityCheck, ItemNameCheck, DespatchLineIdCheck, UUIDCheck, PartyIdentification* kuralları). Hata listesi döner.
 */
export function irsaliyeDogrula(xml: string): string[] {
  const d = xmlOku(xml), h: string[] = [];
  if (d.ad !== 'DespatchAdvice') return [`DespatchAdvice belgesi değil: ${d.ad}`];
  const tip = metin(d, 'DespatchAdviceTypeCode') ?? '';
  if (!['SEVK', 'MATBUDAN'].includes(tip)) h.push(`Geçersiz irsaliye tipi: ${tip}`);
  if (tip === 'MATBUDAN' && !hepsi(d, 'AdditionalDocumentReference').some(r => !bos(metin(r, 'ID')) && !bos(metin(r, 'IssueDate')))) h.push('MATBUDAN irsaliyede kâğıt irsaliyenin no ve tarihi zorunlu');
  if (!BELGE_NO.test(metin(d, 'ID') ?? '')) h.push(`Belge numarası GİB biçiminde değil (ABC2026000000001): ${metin(d, 'ID')}`);
  if (!['TR1.2', 'TR1.2.1'].includes(metin(d, 'CustomizationID') ?? '')) h.push('CustomizationID TR1.2 ya da TR1.2.1 olmalı');
  if (!['TEMELIRSALIYE', 'HKSIRSALIYE', 'IDISIRSALIYE'].includes(metin(d, 'ProfileID') ?? '')) h.push(`Geçersiz senaryo: ${metin(d, 'ProfileID')}`);
  if (!UUID.test(metin(d, 'UUID') ?? '')) h.push('ETTN UUID biçiminde değil');
  const sev = bul(d, 'Shipment');
  const tarih = metin(sev, 'Delivery/Despatch/ActualDespatchDate');
  if (bos(tarih) || !/^\d{4}-(0?[1-9]|1[012])-(0?[1-9]|[12][0-9]|3[01])$/.test(tarih!)) h.push('Fiili sevk tarihi yok ya da hatalı');
  if (bos(metin(sev, 'Delivery/Despatch/ActualDespatchTime'))) h.push('Fiili sevk saati yok');
  const ad = bul(sev, 'Delivery/DeliveryAddress');
  if (bos(metin(ad, 'CitySubdivisionName'))) h.push('Teslim adresinde ilçe yok');
  if (bos(metin(ad, 'CityName'))) h.push('Teslim adresinde il yok');
  if (bos(metin(ad, 'Country/Name'))) h.push('Teslim adresinde ülke yok');
  if (!POSTA_KODU.test(metin(ad, 'PostalZone') ?? '')) h.push(`Teslim adresinin posta kodu hatalı: ${metin(ad, 'PostalZone') ?? 'yok'}`);
  const soforler = hepsi(bul(sev, 'ShipmentStage'), 'DriverPerson');
  const tasiyici = bul(sev, 'Delivery/CarrierParty');
  if (!soforler.length && !tasiyici) h.push('Şoför ya da taşıyıcı firma bilgisi zorunlu');
  for (const s of soforler) {
    if (bos(metin(s, 'FirstName')) || bos(metin(s, 'FamilyName'))) h.push('Şoförün adı ve soyadı zorunlu');
    if (bos(metin(s, 'NationalityID'))) h.push('Şoförün T.C. kimlik numarası zorunlu');
  }
  const plakalar = hepsi(bul(sev, 'ShipmentStage/TransportMeans/RoadTransport'), 'LicensePlateID');
  if (soforler.length && !plakalar.some(p => ['PLAKA', 'YABANCIPLAKA'].includes(p.nitelik.schemeID ?? '') && !bos(p.metin))) h.push('Şoför yazıldıysa araç plakası zorunlu');
  for (const p of plakalar) {
    const sema = p.nitelik.schemeID ?? '', v = p.metin.trim();
    if (!['PLAKA', 'YABANCIPLAKA'].includes(sema)) h.push(`Geçersiz plaka şeması: ${sema}`);
    if (sema === 'PLAKA' && !PLAKA.test(v)) h.push(`Plaka biçimi hatalı (34ABC123 gibi): ${v}`);
    if (sema === 'YABANCIPLAKA' && !YABANCI_PLAKA.test(v)) h.push(`Yabancı plaka biçimi hatalı: ${v}`);
  }
  for (const te of hepsi(bul(sev, 'TransportHandlingUnit'), 'TransportEquipment')) {
    const i = bul(te, 'ID'); const sema = i?.nitelik.schemeID ?? '', v = i?.metin.trim() ?? '';
    if (!['DORSE', 'DORSEPLAKA', 'YABANCIDORSE', 'YABANCIDORSEPLAKA'].includes(sema)) h.push(`Geçersiz dorse şeması: ${sema}`);
    else if (sema.startsWith('YABANCI') ? !YABANCI_PLAKA.test(v) : !PLAKA.test(v)) h.push(`Dorse plakası hatalı: ${v}`);
  }
  if (tasiyici) {
    const i = bul(tasiyici, 'PartyIdentification/ID');
    if (i?.nitelik.schemeID === 'VKN' && i.metin.trim().length !== 10) h.push('Taşıyıcı VKN 10 hane olmalı');
    if (i?.nitelik.schemeID === 'TCKN' && i.metin.trim().length !== 11) h.push('Taşıyıcı TCKN 11 hane olmalı');
  }
  tarafKontrol(bul(d, 'DespatchSupplierParty/Party'), 'Gönderici', h);
  tarafKontrol(bul(d, 'DeliveryCustomerParty/Party'), 'Alıcı', h);
  const satirlar = hepsi(d, 'DespatchLine');
  if (!satirlar.length) h.push('İrsaliyede en az bir satır olmalı');
  for (const s of satirlar) {
    const no = metin(s, 'ID');
    if (bos(no) || Number.isNaN(Number(no))) h.push('Satır sıra numarası sayı olmalı');
    const m = bul(s, 'DeliveredQuantity');
    if (bos(m?.metin)) h.push(`Satır ${no}: teslim miktarı yok`);
    if (bos(m?.nitelik.unitCode)) h.push(`Satır ${no}: birim kodu yok`);
    if (bos(metin(s, 'Item/Name'))) h.push(`Satır ${no}: mal adı yok`);
  }
  return h;
}

/** Gelen e-İrsaliyeyi okur (alış tarafında mal kabulü ve faturayla eşleştirme için). */
export function irsaliyeCoz(xml: string) {
  const d = xmlOku(xml);
  if (d.ad !== 'DespatchAdvice') throw new DefterHatasi('IRSALIYE', `DespatchAdvice belgesi değil: ${d.ad}`);
  const vkn = (p: XmlDugum | undefined) => hepsi(p, 'PartyIdentification').map(x => bul(x, 'ID')).find(x => ['VKN', 'TCKN'].includes(x?.nitelik.schemeID ?? ''))?.metin.trim() ?? '';
  const unvan = (p: XmlDugum | undefined) => metin(p, 'PartyName/Name') ?? [metin(p, 'Person/FirstName'), metin(p, 'Person/FamilyName')].filter(Boolean).join(' ');
  const g = bul(d, 'DespatchSupplierParty/Party'), a = bul(d, 'DeliveryCustomerParty/Party');
  return {
    ettn: metin(d, 'UUID') ?? '', no: metin(d, 'ID') ?? '', tarih: metin(d, 'IssueDate') ?? '', sevkTarihi: metin(d, 'Shipment/Delivery/Despatch/ActualDespatchDate') ?? '',
    gonderici: { vkn: vkn(g), unvan: unvan(g) }, alici: { vkn: vkn(a), unvan: unvan(a) },
    satirlar: hepsi(d, 'DespatchLine').map(s => ({ aciklama: metin(s, 'Item/Name') ?? '', miktar: metin(s, 'DeliveredQuantity') ?? '0', birim: bul(s, 'DeliveredQuantity')?.nitelik.unitCode ?? 'C62', stokKodu: metin(s, 'Item/SellersItemIdentification/ID') })),
  };
}
