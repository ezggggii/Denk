import { DefterHatasi } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { Fatura } from '../belge/fatura.ts';
import type { Firma } from '../kartlar/firma.ts';
import type { Cari } from '../kartlar/cari.ts';
import { e, t, xmlOku, bul, hepsi, metin, type XmlDugum } from './xml.ts';

/**
 * UBL-TR 1.2 fatura belgesi (hizmet: ebelge.gonder-al; GİB e-Fatura / e-Arşiv teknik kılavuzu).
 *
 * Üretim: kesinleşmiş faturadan imzasız UBL-TR XML'i üretilir; imza (mali mühür) ve GİB'e iletim özel entegratörde yapılır.
 * Okuma: gelen e-Fatura XML'inden satıcı, numara, ETTN, tarih, kalemler, KDV ve tevkifat okunur; belge onay kuyruğuna düşer.
 *
 * Doğrulanacaklar (araştırma 7 ve 3): senaryo/tip kod listesi, tevkifat kodları ve istisna kodları GİB kod listesinden
 * yüklenecek; buradaki eşleme ikincil kaynaktan derlendi.
 */
export type Senaryo = 'TEMELFATURA' | 'TICARIFATURA' | 'EARSIVFATURA' | 'IHRACAT';
export type FaturaTipi = 'SATIS' | 'IADE' | 'TEVKIFAT' | 'ISTISNA' | 'OZELMATRAH' | 'IHRACKAYITLI';

/**
 * Kısmi tevkifat iş türü → GİB tevkifat kodu. 2026-12-14: hepsi GİB UBL-TR Kod Listeleri V1.43 (27.07.2026) "Tevkifat Kodları
 * Listesi" (ebelge.gib.gov.tr UBLTR_1.2.1_Kilavuzlar.zip) ile karşılaştırıldı, kod ve oranlar tuttu. 801-825 tam (10/10) tevkifat
 * kodları henüz kullanılmıyor.
 */
export const TEVKIFAT_KODLARI: ReadonlyMap<string, string> = new Map([
  ['yapim', '601'], ['etut-plan', '602'], ['makine-bakim', '603'], ['yemek', '604'], ['organizasyon', '605'], ['isgucu', '606'],
  ['ozel-guvenlik', '607'], ['yapi-denetim', '608'], ['fason-tekstil', '609'], ['temizlik', '612'], ['cevre-bahce', '613'],
  ['turistik-magaza', '610'], ['spor-kulubu', '611'], ['servis-tasimaciligi', '614'], ['baski-basim', '615'], ['diger-hizmet', '616'],
  ['yuk-tasimaciligi', '624'], ['ticari-reklam', '625'],
  // Teslimler (KDV GUT I/C-2.1.3.3 ve 2.1.3.4.1)
  ['hurda-kulce', '617'], ['metal-kulce', '618'], ['metal-urun', '619'], ['hurda-istisnadan-vazgecen', '620'], ['hurda-hammadde', '621'],
  ['pamuk-deri', '622'], ['agac-orman', '623'], ['diger-teslim', '626'], ['demir-celik', '627'],
]);

/** Kuruşu UBL tutarına çevirir: 12345n → "123.45" */
export const ublTutar = (k: Kurus) => { const n = k < 0n; const m = n ? -k : k; return `${n ? '-' : ''}${m / 100n}.${(m % 100n).toString().padStart(2, '0')}`; };
/** UBL tutarını kuruşa çevirir: "123.4" → 12340n */
export function ublOku(s: string | undefined): Kurus {
  if (!s || !/^-?\d+(\.\d+)?$/.test(s.trim())) throw new DefterHatasi('UBL', `Tutar okunamadı: ${s}`);
  const [tam, kes = ''] = s.trim().replace('-', '').split('.');
  const k = BigInt(tam!) * 100n + BigInt((kes + '00').slice(0, 2)) + (Number(kes[2] ?? '0') >= 5 ? 1n : 0n);
  return s.trim().startsWith('-') ? -k : k;
}

function taraf(ad: 'cac:AccountingSupplierParty' | 'cac:AccountingCustomerParty', vkn: string | undefined, unvan: string, adres: { il?: string | undefined; ilce?: string | undefined; adres?: string | undefined; ulke?: string | undefined }, vergiDairesi?: string) {
  // Vergi numarası olmayan alıcıda GİB kuralı 11111111111 (TCKN); şema son değerden seçilir, yoksa VKN etiketli 11 hane yazılırdı.
  const no = vkn ?? '11111111111';
  const kimlik = no.length === 11 ? 'TCKN' : 'VKN';
  const kisi = kimlik === 'TCKN' ? unvan.trim().split(/\s+/) : null;
  return e(ad, null, e('cac:Party', null,
    e('cac:PartyIdentification', null, t('cbc:ID', no, { schemeID: kimlik })),
    kisi ? '' : e('cac:PartyName', null, t('cbc:Name', unvan)),
    e('cac:PostalAddress', null, t('cbc:StreetName', adres.adres ?? '-'), t('cbc:CitySubdivisionName', adres.ilce ?? '-'), t('cbc:CityName', adres.il ?? '-'), e('cac:Country', null, t('cbc:Name', adres.ulke ?? 'Türkiye'))),
    vergiDairesi ? e('cac:PartyTaxScheme', null, e('cac:TaxScheme', null, t('cbc:Name', vergiDairesi))) : '',
    kisi ? e('cac:Person', null, t('cbc:FirstName', kisi.slice(0, -1).join(' ') || kisi[0]), t('cbc:FamilyName', kisi.length > 1 ? kisi.at(-1) : '-')) : '',
  ));
}

export interface UblSecenek {
  ettn: string; senaryo?: Senaryo; saat?: string;
  /**
   * e-Arşiv gönderim şekli (GİB e-Arşiv UBL kuralı: AdditionalDocumentReference ID=ELEKTRONIK|KAGIT, DocumentTypeCode=SEND_TYPE).
   * Eksikse entegratör şematron denetiminde reddeder; NES test ortamında 2026-12-09 doğrulandı. Varsayılan ELEKTRONIK.
   */
  gonderimSekli?: 'ELEKTRONIK' | 'KAGIT';
}

/** "2.5" gibi yüzde metnini UBL çarpanına çevirir: "0.025" (kayan nokta hatası olmadan, metin üzerinde). */
function yuzdeCarpan(yuzde: string): string {
  const [tam, kes = ''] = yuzde.split('.');
  const olcek = kes.length + 2;
  const rakam = BigInt(tam! + kes).toString().padStart(olcek + 1, '0');
  const kesir = rakam.slice(-olcek).replace(/0+$/, '');
  return kesir ? `${rakam.slice(0, -olcek)}.${kesir}` : rakam.slice(0, -olcek);
}

/** Kalem iskontosu: brüt (miktar × birim fiyat) ile matrah farkı; fatura.ts kalemleriHesapla ile aynı yuvarlama. */
function kalemIskonto(k: Fatura['kalemler'][number]): { oran: string; tutar: Kurus; brut: Kurus } | undefined {
  if (k.iskonto === undefined || !/^\d+(\.\d+)?$/.test(k.iskonto) || !/^\d+(\.\d+)?$/.test(k.miktar) || Number(k.iskonto) === 0) return undefined;
  const [mt, mk = ''] = k.miktar.split('.');
  const brut = oranla(k.birimFiyat, BigInt(mt! + mk), 10n ** BigInt(mk.length));
  return { oran: yuzdeCarpan(k.iskonto), tutar: brut - k.matrah, brut };
}

/** Kesinleşmiş satış faturasından imzasız UBL-TR Invoice XML'i üretir. */
export function ublUret(f: Fatura, firma: Firma, alici: Cari, s: UblSecenek): string {
  if (f.tur !== 'satis') throw new DefterHatasi('UBL', 'Yalnız satış faturası UBL olarak üretilir; alış faturası gelen belgedir');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.ettn)) throw new DefterHatasi('UBL', 'ETTN UUID biçiminde olmalı');
  const senaryo: Senaryo = s.senaryo ?? (f.belgeTuru === 'e-arsiv' ? 'EARSIVFATURA' : 'TICARIFATURA');
  const tevkifatli = f.toplam.tevkifat > 0n;
  const istisna = f.kalemler.some(k => k.kdvOrani === 0n);
  const tip: FaturaTipi = tevkifatli ? 'TEVKIFAT' : istisna ? 'ISTISNA' : 'SATIS';
  const pb = f.paraBirimi;
  const tutar = (ad: string, k: Kurus) => t(ad, ublTutar(k), { currencyID: pb });
  const kdvGruplari = new Map<string, { matrah: Kurus; kdv: Kurus; oran: bigint; istisna?: string | undefined }>();
  for (const k of f.kalemler) {
    const a = `${k.kdvOrani}-${k.istisnaKodu ?? ''}`;
    const g = kdvGruplari.get(a) ?? { matrah: 0n, kdv: 0n, oran: k.kdvOrani, istisna: k.istisnaKodu };
    g.matrah += k.matrah; g.kdv += k.kdv; kdvGruplari.set(a, g);
  }
  const vergiAlt = (g: { matrah: Kurus; kdv: Kurus; oran: bigint; istisna?: string | undefined }) => e('cac:TaxSubtotal', null, tutar('cbc:TaxableAmount', g.matrah), tutar('cbc:TaxAmount', g.kdv), t('cbc:Percent', g.oran.toString()),
    e('cac:TaxCategory', null, g.istisna ? t('cbc:TaxExemptionReasonCode', g.istisna) : '', e('cac:TaxScheme', null, t('cbc:Name', 'KDV'), t('cbc:TaxTypeCode', '0015'))));
  const brut = f.kalemler.reduce((a, k) => a + k.matrah, 0n);
  const satirlar = f.kalemler.map((k, i) => {
    const tevKod = k.tevkifatIsTuru ? TEVKIFAT_KODLARI.get(k.tevkifatIsTuru) : undefined;
    const isk = kalemIskonto(k);
    return e('cac:InvoiceLine', null,
      t('cbc:ID', i + 1), t('cbc:InvoicedQuantity', k.miktar, { unitCode: k.birim }), tutar('cbc:LineExtensionAmount', k.matrah),
      // Satır tutarı net, birim fiyat brüt: iskonto yazılmazsa miktar × fiyat satır tutarını tutmaz. UBL 2.1 sırası: … AllowanceCharge, TaxTotal …
      isk ? e('cac:AllowanceCharge', null, t('cbc:ChargeIndicator', 'false'), t('cbc:MultiplierFactorNumeric', isk.oran), tutar('cbc:Amount', isk.tutar), tutar('cbc:BaseAmount', isk.brut)) : '',
      e('cac:TaxTotal', null, tutar('cbc:TaxAmount', k.kdv), vergiAlt({ matrah: k.matrah, kdv: k.kdv, oran: k.kdvOrani, istisna: k.istisnaKodu })),
      k.tevkifat > 0n ? e('cac:WithholdingTaxTotal', null, tutar('cbc:TaxAmount', k.tevkifat), e('cac:TaxSubtotal', null, tutar('cbc:TaxableAmount', k.kdv), tutar('cbc:TaxAmount', k.tevkifat),
        e('cac:TaxCategory', null, e('cac:TaxScheme', null, t('cbc:Name', 'KDV Tevkifat'), t('cbc:TaxTypeCode', tevKod ?? (() => { throw new DefterHatasi('TEVKIFAT', `Tevkifat türünün GİB kodu yok: ${k.tevkifatIsTuru}`); })())))) ) : '',
      e('cac:Item', null, t('cbc:Name', k.aciklama), k.stokKodu ? e('cac:SellersItemIdentification', null, t('cbc:ID', k.stokKodu)) : ''),
      e('cac:Price', null, tutar('cbc:PriceAmount', k.birimFiyat)),
    );
  });
  return '<?xml version="1.0" encoding="UTF-8"?>' + e('Invoice', {
    xmlns: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
    'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  },
    t('cbc:UBLVersionID', '2.1'), t('cbc:CustomizationID', 'TR1.2'), t('cbc:ProfileID', senaryo), t('cbc:ID', f.no), t('cbc:CopyIndicator', 'false'),
    t('cbc:UUID', s.ettn), t('cbc:IssueDate', f.tarih), t('cbc:IssueTime', s.saat ?? '00:00:00'), t('cbc:InvoiceTypeCode', tip),
    f.not ? t('cbc:Note', f.not) : '', t('cbc:DocumentCurrencyCode', pb), t('cbc:LineCountNumeric', f.kalemler.length),
    senaryo === 'EARSIVFATURA' ? e('cac:AdditionalDocumentReference', null, t('cbc:ID', s.gonderimSekli ?? 'ELEKTRONIK'), t('cbc:IssueDate', f.tarih), t('cbc:DocumentTypeCode', 'SEND_TYPE')) : '',
    taraf('cac:AccountingSupplierParty', firma.vergiNo, firma.unvan, { adres: firma.adres, il: firma.il, ilce: firma.ilce }, firma.vergiDairesi),
    taraf('cac:AccountingCustomerParty', alici.vergiNo, alici.unvan, { adres: alici.adres, il: alici.il, ilce: alici.ilce, ulke: alici.ulke }, alici.vergiDairesi),
    f.vadeTarihi ? e('cac:PaymentTerms', null, t('cbc:PaymentDueDate', f.vadeTarihi)) : '',
    // UBL 2.1 sırası: PaymentTerms … PricingExchangeRate … TaxTotal (şema sırası bozulursa XSD denetimi reddeder)
    f.kur ? e('cac:PricingExchangeRate', null, t('cbc:SourceCurrencyCode', pb), t('cbc:TargetCurrencyCode', 'TRY'), t('cbc:CalculationRate', f.kur.kur)) : '',
    e('cac:TaxTotal', null, tutar('cbc:TaxAmount', f.toplam.kdv), ...[...kdvGruplari.values()].map(vergiAlt)),
    tevkifatli ? e('cac:WithholdingTaxTotal', null, tutar('cbc:TaxAmount', f.toplam.tevkifat)) : '',
    e('cac:LegalMonetaryTotal', null, tutar('cbc:LineExtensionAmount', brut), tutar('cbc:TaxExclusiveAmount', f.toplam.matrah),
      tutar('cbc:TaxInclusiveAmount', f.toplam.matrah + f.toplam.kdv), tutar('cbc:PayableAmount', f.toplam.odenecek)),
    ...satirlar,
  );
}

export interface OkunanFatura {
  ettn: string; no: string; tarih: string; senaryo: string; tip: string; paraBirimi: string; kur?: string;
  satici: { vkn: string; unvan: string; vergiDairesi?: string };
  alici: { vkn: string; unvan: string };
  kalemler: { aciklama: string; miktar: string; birim: string; birimFiyat: Kurus; matrah: Kurus; kdvOrani: bigint; kdv: Kurus; tevkifat: Kurus; istisnaKodu?: string }[];
  toplam: { matrah: Kurus; kdv: Kurus; tevkifat: Kurus; odenecek: Kurus };
  uyarilar: string[];
}

function tarafOku(d: XmlDugum | undefined) {
  const p = bul(d, 'Party');
  const vkn = hepsi(p, 'PartyIdentification').map(x => bul(x, 'ID')).find(x => x && ['VKN', 'TCKN'].includes(x.nitelik.schemeID ?? ''))?.metin.trim() ?? '';
  const unvan = metin(p, 'PartyName/Name') ?? [metin(p, 'Person/FirstName'), metin(p, 'Person/FamilyName')].filter(Boolean).join(' ');
  const vd = metin(p, 'PartyTaxScheme/TaxScheme/Name');
  return { vkn, unvan, ...(vd ? { vergiDairesi: vd } : {}) };
}

/**
 * TaxTotal içinden yalnız KDV'yi (TaxTypeCode 0015) ayırır. Konaklama vergisi (0059), ÖTV (0071…) gibi vergiler aynı
 * TaxTotal'da olur; TaxTotal/TaxAmount hepsinin toplamıdır, KDV sayılırsa indirilecek KDV şişer.
 * Hiçbir alt toplamda vergi türü kodu yoksa eski davranış (ilk alt toplam, TaxAmount) sürer.
 */
function kdvOku(tt: XmlDugum | undefined): { kdv: Kurus; sub: XmlDugum | undefined; diger: { kod: string; tutar: Kurus }[] } {
  const subs = hepsi(tt, 'TaxSubtotal');
  const kod = (s: XmlDugum) => metin(s, 'TaxCategory/TaxScheme/TaxTypeCode');
  if (!subs.some(kod)) return { kdv: ublOku(metin(tt, 'TaxAmount') ?? '0'), sub: subs[0], diger: [] };
  const kdvler = subs.filter(s => kod(s) === '0015');
  return {
    kdv: kdvler.reduce((a, s) => a + ublOku(metin(s, 'TaxAmount') ?? '0'), 0n), sub: kdvler[0],
    diger: subs.filter(s => kod(s) !== '0015').map(s => ({ kod: kod(s) ?? '?', tutar: ublOku(metin(s, 'TaxAmount') ?? '0') })),
  };
}

/** Gelen e-Fatura / e-Arşiv XML'ini okur. Toplamlar kalemlerle tutmazsa uyarı verir (belge reddedilmez, onaya düşer). */
export function ublCoz(xml: string): OkunanFatura {
  const d = xmlOku(xml);
  if (d.ad !== 'Invoice') throw new DefterHatasi('UBL', `UBL Invoice belgesi değil: ${d.ad}`);
  const uyarilar: string[] = [];
  const kalemler = hepsi(d, 'InvoiceLine').map((l, i) => {
    const kv = kdvOku(bul(l, 'TaxTotal'));
    const sub = kv.sub;
    if (kv.diger.length) uyarilar.push(`${i + 1}. kalemde KDV dışı vergi var (${kv.diger.map(v => `${v.kod} ${ublTutar(v.tutar)}`).join(', ')}); KDV'ye katılmadı, elle kontrol edin`);
    const miktarD = bul(l, 'InvoicedQuantity');
    const ist = metin(sub, 'TaxCategory/TaxExemptionReasonCode');
    return {
      aciklama: metin(l, 'Item/Name') ?? '', miktar: miktarD?.metin.trim() ?? '1', birim: miktarD?.nitelik.unitCode ?? 'C62',
      birimFiyat: ublOku(metin(l, 'Price/PriceAmount')), matrah: ublOku(metin(l, 'LineExtensionAmount')),
      kdvOrani: BigInt(Math.round(Number(metin(sub, 'Percent') ?? '0'))), kdv: kv.kdv,
      tevkifat: bul(l, 'WithholdingTaxTotal') ? ublOku(metin(l, 'WithholdingTaxTotal/TaxAmount')) : 0n,
      ...(ist ? { istisnaKodu: ist } : {}),
    };
  });
  const toplam = {
    matrah: ublOku(metin(d, 'LegalMonetaryTotal/TaxExclusiveAmount')),
    kdv: kdvOku(bul(d, 'TaxTotal')).kdv,
    tevkifat: bul(d, 'WithholdingTaxTotal') ? ublOku(metin(d, 'WithholdingTaxTotal/TaxAmount')) : kalemler.reduce((a, k) => a + k.tevkifat, 0n),
    odenecek: ublOku(metin(d, 'LegalMonetaryTotal/PayableAmount')),
  };
  const km = kalemler.reduce((a, k) => a + k.matrah, 0n), kk = kalemler.reduce((a, k) => a + k.kdv, 0n);
  if (km !== toplam.matrah) uyarilar.push(`Kalem matrahları (${ublTutar(km)}) toplam matrahla (${ublTutar(toplam.matrah)}) tutmuyor`);
  if (kk !== toplam.kdv) uyarilar.push(`Kalem KDV'leri (${ublTutar(kk)}) toplam KDV ile (${ublTutar(toplam.kdv)}) tutmuyor`);
  if (toplam.matrah + toplam.kdv - toplam.tevkifat !== toplam.odenecek) uyarilar.push('Ödenecek tutar matrah + KDV - tevkifat ile tutmuyor');
  const kur = metin(d, 'PricingExchangeRate/CalculationRate');
  return {
    ettn: metin(d, 'UUID') ?? '', no: metin(d, 'ID') ?? '', tarih: metin(d, 'IssueDate') ?? '', senaryo: metin(d, 'ProfileID') ?? '', tip: metin(d, 'InvoiceTypeCode') ?? '',
    paraBirimi: metin(d, 'DocumentCurrencyCode') ?? 'TRY', ...(kur ? { kur } : {}),
    satici: tarafOku(bul(d, 'AccountingSupplierParty')), alici: tarafOku(bul(d, 'AccountingCustomerParty')),
    kalemler, toplam, uyarilar,
  };
}

/**
 * e-Arşiv / e-Fatura karekodundaki (QR) JSON'u okur. GİB karekod alanları: vkntckn, avkntckn, senaryo, tip, tarih, no, ettn,
 * parabirimi, malhizmettoplam, kdvmatrah(20), hesaplanankdv(20), vergidahil, odenecek. Alan adları kılavuzdan doğrulanacak.
 */
export function karekodCoz(metinQr: string): { vkn: string; aliciVkn?: string; no: string; ettn?: string; tarih: string; matrah: Kurus; kdvler: Map<bigint, Kurus>; odenecek: Kurus } {
  let j: Record<string, string>;
  try { j = JSON.parse(metinQr); } catch { throw new DefterHatasi('KAREKOD', 'Karekod JSON değil'); }
  const kdvler = new Map<bigint, Kurus>();
  for (const [k, v] of Object.entries(j)) { const m = /^hesaplanankdv\((\d+(?:[.,]\d+)?)\)$/.exec(k); if (m) kdvler.set(BigInt(Math.round(Number(m[1]!.replace(',', '.')))), ublOku(String(v))); }
  if (!j.vkntckn || !j.no || !j.tarih) throw new DefterHatasi('KAREKOD', 'Karekodda satıcı VKN, belge no veya tarih yok');
  return {
    vkn: j.vkntckn, ...(j.avkntckn ? { aliciVkn: j.avkntckn } : {}), no: j.no, ...(j.ettn ? { ettn: j.ettn } : {}), tarih: j.tarih,
    matrah: ublOku(String(j.malhizmettoplam ?? '0')), kdvler, odenecek: ublOku(String(j.odenecek ?? j.vergidahil ?? '0')),
  };
}
