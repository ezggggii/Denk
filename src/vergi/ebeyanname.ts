import { crc32, deflateRawSync } from 'node:zlib';
import { DefterHatasi } from '../cekirdek/defter.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar, faturaIptali } from '../belge/fatura.ts';
import { firmaOku, type Firma } from '../kartlar/firma.ts';
import { kdvBeyani } from './kdv.ts';
import { GECICI_VERGI_DAMGA } from '../cekirdek/kurallar.ts';
import { bilanco } from '../rapor/maliTablolar.ts';
import { asgariKurumlarVergisi, geciciVergiTaslagi, oncekiGeciciBeyanlar } from './beyanname.ts';
import { gibBilanco, gibGelirTablosu } from './gibTablolari.ts';
import { VERGI_DAIRELERI } from './vergiDaireleri.ts';

/**
 * e-Beyanname dosyası (hizmet: vergi.beyanname). GİB'in Beyanname Düzenleme Programı (BDP) ve e-Beyanname sitesinin
 * "XML dosyası yükle" yolu için beyanname XML'i ve paket (ZIP) üretir. Program beyannameyi kendisi göndermez:
 * dosyayı mali müşavir ya da mükellef e-Beyanname sitesine yükler, kontrol edip onaylar.
 *
 * Kaynak: GİB e-Beyanname Uygulama Hazırlama Kılavuzu (ebeyanname.gib.gov.tr/UygulamaHazirlamaKilavuzu.zip, indirildi 2026-12-11):
 *  - Dosya ISO-8859-9 karakter setinde; & ' < > yerine XML varlıkları. Parasal değer noktayla ayrılır, binlik ayıracı yok.
 *    Tarih GGAAYYYY. Sayısal değer eksi olamaz. Soyadı (unvan) en az 2 karakter.
 *  - Kök etiket: kodVer ve xsi:noNamespaceSchemaLocation o dönemin son sürümünü gösterir (KDV1 için KDV1_45).
 *  - Paket standart ZIP; içindeki dosya adlarında Türkçe karakter olmaz.
 *  - KDV1_45: önceki dönemden devreden KDV sistemce önceki beyannameden alınır (101/102 kodları kalktı; yurt içi alımlar 108,
 *    sorumlu sıfatıyla ödenen 109). Kısmi tevkifatlı satışlar 601-627 koduyla ve fatura bazında ek listeyle bildirilir.
 *
 * Kuşkulu eşlemeler docs/SORULACAKLAR.md'de (ebeyan-*). İstanbul'da KDV beyannamesi 1.11.2026'dan beri yeni e-Beyan
 * sisteminde verildiği için bu dosya orada değil, diğer illerde ve BDP'de kullanılır.
 */

export const KDV1_SURUM = 'KDV1_45';

/** Bizim tevkifat iş türü anahtarı → KDV1 kısmi tevkifat işlem türü kodu ve GİB'in o koda yazdığı oran (KDV1_45_Kodlar.xml). */
export const KDV1_TEVKIFAT_KODLARI: ReadonlyMap<string, { kod: string; oran: string }> = new Map([
  ['yapim', { kod: '601', oran: '4/10' }], ['etut-plan', { kod: '602', oran: '9/10' }], ['makine-bakim', { kod: '603', oran: '7/10' }],
  ['yemek', { kod: '604', oran: '5/10' }], ['organizasyon', { kod: '605', oran: '5/10' }], ['isgucu', { kod: '606', oran: '9/10' }],
  ['ozel-guvenlik', { kod: '607', oran: '9/10' }], ['yapi-denetim', { kod: '608', oran: '9/10' }], ['fason-tekstil', { kod: '609', oran: '7/10' }],
  ['turistik-magaza', { kod: '610', oran: '9/10' }], ['spor-kulubu', { kod: '611', oran: '9/10' }], ['temizlik', { kod: '612', oran: '9/10' }],
  ['servis-tasimaciligi', { kod: '614', oran: '5/10' }], ['baski-basim', { kod: '615', oran: '7/10' }], ['diger-hizmet', { kod: '616', oran: '5/10' }],
  ['yuk-tasimaciligi', { kod: '624', oran: '2/10' }], ['ticari-reklam', { kod: '625', oran: '3/10' }],
  // 2026-12-14: aşağıdakiler GİB UBL-TR tevkifat kod listesinden (V1.43); KDV1 kod dosyasında aynı kodla yer aldığı varsayıldı, ilk
  // gerçek beyanname yüklemesinde KDV1_45_Kodlar.xml ile doğrulanacak (SORULACAKLAR).
  ['cevre-bahce', { kod: '613', oran: '9/10' }], ['hurda-kulce', { kod: '617', oran: '7/10' }], ['metal-kulce', { kod: '618', oran: '7/10' }],
  ['metal-urun', { kod: '619', oran: '7/10' }], ['hurda-istisnadan-vazgecen', { kod: '620', oran: '7/10' }], ['hurda-hammadde', { kod: '621', oran: '9/10' }],
  ['pamuk-deri', { kod: '622', oran: '9/10' }], ['agac-orman', { kod: '623', oran: '5/10' }], ['diger-teslim', { kod: '626', oran: '2/10' }],
  ['demir-celik', { kod: '627', oran: '5/10' }],
]);
/** KDV1_45_Kodlar.xml "oranlar": beyannamede kullanılabilen KDV oranları. */
export const KDV1_ORANLARI: ReadonlySet<bigint> = new Set([1n, 10n, 20n]);

// ───────────────────────── Yardımcılar ─────────────────────────

const ozel: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' };
const kacir = (s: string) => s.replace(/[&<>'"]/g, c => ozel[c]!);
type Dugum = string | undefined | false | null | 0;
/** Bir XML öğesi; içerik dizi ise alt öğeler (boşlar atlanır), metin ise kaçırılmış değer. */
export const e = (ad: string, icerik: string | Dugum[], nitelik = ''): string =>
  Array.isArray(icerik) ? `<${ad}${nitelik}>${icerik.filter(Boolean).join('')}</${ad}>` : `<${ad}${nitelik}>${kacir(icerik)}</${ad}>`;

/** Kuruş → "1234.56". Beyannamede eksi değer olamaz (kılavuz 2.1.1-6c). */
export function tutarYaz(k: Kurus, alan = 'tutar'): string {
  if (k < 0n) throw new DefterHatasi('BEYAN', `${alan} eksi çıktı (${tlYaz(k)} TL). Beyannamede eksi değer olamaz; iade ve düzeltmeler indirim satırıyla beyan edilir.`);
  return `${k / 100n}.${String(k % 100n).padStart(2, '0')}`;
}
export const tarihYaz = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(0, 4)}`;

const TR_OZEL: Record<string, number> = { 'Ğ': 0xd0, 'İ': 0xdd, 'Ş': 0xde, 'ğ': 0xf0, 'ı': 0xfd, 'ş': 0xfe };
const LATIN1_DISI = new Set([0xd0, 0xdd, 0xde, 0xf0, 0xfd, 0xfe]); // ISO-8859-9'da bu konumlar Türkçe harflere ayrılmış
/** Metni ISO-8859-9 baytlarına çevirir; karşılığı olmayan karakter '?' olur ve listede döner. */
export function iso88599(metin: string): { bayt: Uint8Array; eksik: string[] } {
  const bayt = new Uint8Array(metin.length);
  const eksik = new Set<string>();
  let i = 0;
  for (const c of metin) {
    const tr = TR_OZEL[c];
    const k = c.codePointAt(0)!;
    if (tr !== undefined) bayt[i++] = tr;
    else if (k < 0x80 || (k >= 0xa0 && k <= 0xff && !LATIN1_DISI.has(k))) bayt[i++] = k;
    else { bayt[i++] = 0x3f; eksik.add(c); }
  }
  return { bayt: bayt.slice(0, i), eksik: [...eksik] };
}
/** ISO-8859-9 baytlarını metne çevirir (test ve önizleme için). */
export function iso88599Oku(bayt: Uint8Array): string {
  const ters = new Map(Object.entries(TR_OZEL).map(([c, b]) => [b, c]));
  return [...bayt].map(b => ters.get(b) ?? String.fromCharCode(b)).join('');
}

const normalAd = (s: string) => s.toLocaleUpperCase('tr').replace(/V\.\s*D\.?|\bVD\b/g, ' ')
  .replace(/VERGİ\s+DAİRESİ(\s+MÜDÜRLÜĞÜ)?/g, ' ').replace(/MÜDÜRLÜĞÜ/g, ' ').replace(/\s+/g, ' ').trim();
/** Vergi dairesi adından (ya da 6 haneli koddan) e-Beyanname vergi dairesi kodu. Birden çok ilde aynı ad varsa il gerekir. */
export function vergiDairesiKodu(ad: string, il?: string): { kod?: string; adaylar: string[] } {
  if (/^\d{6}$/.test(ad.trim())) return VERGI_DAIRELERI.some(v => v[2] === ad.trim()) ? { kod: ad.trim(), adaylar: [] } : { adaylar: [] };
  const n = normalAd(ad);
  if (!n) return { adaylar: [] };
  let x = VERGI_DAIRELERI.filter(v => normalAd(v[0]) === n);
  if (x.length > 1 && il) x = x.filter(v => v[1] === il.toLocaleUpperCase('tr'));
  return x.length === 1 ? { kod: x[0]![2], adaylar: [] } : { adaylar: x.map(v => `${v[0]} (${v[1]}) ${v[2]}`) };
}

// ───────────────────────── Ortak "genel" bölümü ─────────────────────────

export interface MukellefSecenegi {
  /** Vergi dairesi kodu (6 hane). Verilmezse firma kartındaki vergi dairesi adından bulunur. */
  vdKodu?: string;
  /** Şahıs firmasında ad ve soyad; verilmezse unvanın son kelimesi soyad sayılır (uyarıyla). */
  ad?: string; soyad?: string;
}

export function genelBolum(f: Firma, idariDonem: string[], s: MukellefSecenegi, uyarilar: string[]): string {
  const vd = s.vdKodu ? vergiDairesiKodu(s.vdKodu) : vergiDairesiKodu(f.vergiDairesi, f.il);
  if (!vd.kod) throw new DefterHatasi('ALAN', vd.adaylar.length
    ? `Vergi dairesi birden çok ilde var, ili seçin: ${vd.adaylar.join('; ')}`
    : `Vergi dairesi kodu bulunamadı: "${f.vergiDairesi}". Firma kartında vergi dairesi adını tam yazın ya da 6 haneli kodunu girin.`);
  const tel = (f.telefon ?? '').replace(/\D/g, '').replace(/^90(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
  if (!/^\d{10}$/.test(tel)) throw new DefterHatasi('ALAN', 'Firma telefonu alan koduyla 10 hane olmalı (ör. 212 555 12 34); beyannamede zorunlu.');
  let kimlik: string[];
  if (f.kimlikTuru === 'tckn') {
    let soyad = s.soyad?.trim(), ad = s.ad?.trim();
    if (!soyad) {
      const p = f.unvan.trim().split(/\s+/);
      soyad = p.pop()!; ad = ad ?? p.join(' ');
      uyarilar.push(`Mükellefin soyadı unvandan "${soyad}", adı "${ad}" alındı; yanlışsa ad ve soyadı ayrı girin.`);
    }
    kimlik = [e('soyadi', soyad.slice(0, 30)), ad ? e('adi', ad.slice(0, 30)) : '', e('tcKimlikNo', f.vergiNo)];
  } else {
    const unvan = f.unvan.replace(/\s+/g, ' ').trim();
    if (unvan.length > 30) uyarilar.push(`Unvan beyannamede 30 karaktere kısaltıldı ("${unvan.slice(0, 30)}"); mükellef vergi numarasıyla tanınır.`);
    kimlik = [e('vergiNo', f.vergiNo), e('soyadi', unvan.slice(0, 30).trim())];
  }
  const eposta = f.eposta && f.eposta.length <= 60 ? e('eposta', f.eposta) : '';
  return e('genel', [
    e('idari', [e('vdKodu', vd.kod), e('donem', idariDonem)]),
    e('mukellef', [...kimlik, eposta, e('alanKodu', tel.slice(0, 3)), e('telNo', tel.slice(3))]),
  ]);
}

export const kok = (kodVer: string, govde: string) =>
  `<?xml version="1.0" encoding="ISO-8859-9"?>\n<beyanname kodVer="${kodVer}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="${kodVer}.xsd" paraBirimi="TRY">${govde}</beyanname>\n`;

export interface EBeyanname {
  tur: 'KDV1' | 'GGECICI' | 'KGECICI' | 'MUHSGK';
  donem: string;
  kodVer: string;
  /** Paket içindeki dosya adı (yalnız ASCII). */
  dosyaAdi: string;
  /** XML metni (önizleme); dosyaya yazılacak hali `bayt` (ISO-8859-9). */
  xml: string;
  bayt: Uint8Array;
  ozet: Record<string, Kurus>;
  uyarilar: string[];
}

// ───────────────────────── KDV1 ─────────────────────────

export interface Kdv1Secenegi extends MukellefSecenegi {
  /** Kredi kartıyla tahsil edilen teslim ve hizmet bedeli (beyannamede zorunlu satır; yoksa 0). */
  krediKarti?: Kurus;
}

/** Bir ayın KDV1 beyannamesi XML'i. Rakamlar kdvBeyani'nden gelir; defterle kuruşu kuruşuna aynıdır. */
export function kdv1Hazirla(depo: TamDepo, donem: string, s: Kdv1Secenegi = {}): EBeyanname {
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const b = kdvBeyani(depo, donem);
  const uyarilar = [...b.uyarilar];
  const [yil, ay] = donem.split('-');
  const genel = genelBolum(f, [e('tip', 'aylik'), e('yil', yil!), e('ay', String(Number(ay)))], s, uyarilar);

  // Hesaplanan: tevkifatsız satırlar (1100) ve kısmi tevkifatlılar (601-627)
  const normal = b.hesaplanan.filter(r => r.matrah !== 0n || r.kdv !== 0n);
  for (const r of normal) if (!KDV1_ORANLARI.has(r.oran)) uyarilar.push(`%${r.oran} oranı ${KDV1_SURUM} kod listesinde yok; GİB kabul etmeyebilir.`);
  const tevkifatli = b.tevkifatli.map(t => {
    const k = KDV1_TEVKIFAT_KODLARI.get(t.isTuru);
    if (!k) throw new DefterHatasi('BEYAN', `"${t.isTuru}" tevkifat türünün KDV1 kodu yok`);
    if (k.oran !== `${t.pay}/10`) uyarilar.push(`${t.isTuru}: faturadaki tevkifat ${t.pay}/10, GİB kod listesindeki ${k.oran}. Mali müşavir kontrol etmeli.`);
    return { ...t, kod: k.kod, vergi: t.kdv - t.tevkifat };
  });
  const vergiToplami = normal.reduce((a, r) => a + r.kdv, 0n);
  const kismiToplam = tevkifatli.reduce((a, t) => a + t.vergi, 0n);
  const toplamMatrah = normal.reduce((a, r) => a + r.matrah, 0n) + tevkifatli.reduce((a, t) => a + t.matrah, 0n);
  const hesaplanan = vergiToplami + kismiToplam;
  if (hesaplanan !== b.hesaplananToplam) uyarilar.push(`Hesaplanan KDV tabloları (${tlYaz(hesaplanan)} TL) defterdeki 391 toplamından (${tlYaz(b.hesaplananToplam)} TL) farklı; fişleri kontrol edin.`);

  // İndirimler: yurt içi alımlar 108; alıcı sıfatıyla tevkif edilip 2 No.lu beyanla ödenen kısım 109.
  const ikiNolu = b.ikiNoluKdv > 0n ? b.ikiNoluKdv : 0n;
  const yurtici = b.indirilecekToplam - ikiNolu;
  if (yurtici < 0n) throw new DefterHatasi('BEYAN', 'İndirilecek KDV, tevkif edilen KDV\'den az; alış faturalarını kontrol edin.');
  const indirimler: [string, Kurus][] = [];
  if (yurtici > 0n) indirimler.push(['108', yurtici]);
  if (ikiNolu > 0n) indirimler.push(['109', ikiNolu]);
  const indirimToplami = indirimler.reduce((a, [, v]) => a + v, 0n) + b.oncekiDevreden;
  if (b.oncekiDevreden) uyarilar.push(`Önceki dönemden devreden ${tlYaz(b.oncekiDevreden)} TL KDV GİB'de geçen ayın beyannamesinden gelir; sistemdeki tutarla aynı olduğunu kontrol edin.`);
  // Oranlara göre dağılım (yalnız 108): 2 No.lu KDV varsa dağılım faturadan ayrıştırılamadığı için tablo boş bırakılır.
  const od = ikiNolu === 0n ? b.indirilecek.filter(r => r.kdv > 0n) : [];
  if (ikiNolu > 0n && yurtici > 0n) uyarilar.push('Yurt içi alımların oranlara göre dağılım tablosu doldurulmadı (bu ay tevkifatlı alış var); BDP\'de mali müşavir doldurmalı.');

  // Kısmi tevkifat eki: fatura, iş türü ve oran başına bir satır
  const bas = `${donem}-01`, bit = `${donem}-31`; // ISO metin karşılaştırması; ayın son günü 31 ile kapsanır
  const ek: string[] = [];
  for (const fa of faturalar(depo, 'satis').filter(x => x.tarih >= bas && x.tarih <= bit && !faturaIptali(depo, x.no)).sort((a, c) => a.tarih.localeCompare(c.tarih) || a.no.localeCompare(c.no))) {
    const grup = new Map<string, { isTuru: string; oran: bigint; matrah: Kurus; kdv: Kurus; tevkifat: Kurus }>();
    for (const k of fa.kalemler) if (k.tevkifatTL > 0n && k.tevkifatIsTuru) {
      const a = `${k.tevkifatIsTuru}-${k.kdvOrani}`;
      const x = grup.get(a) ?? { isTuru: k.tevkifatIsTuru, oran: k.kdvOrani, matrah: 0n, kdv: 0n, tevkifat: 0n };
      x.matrah += k.matrahTL; x.kdv += k.kdvTL; x.tevkifat += k.tevkifatTL; grup.set(a, x);
    }
    for (const g of grup.values()) {
      const kod = KDV1_TEVKIFAT_KODLARI.get(g.isTuru)!;
      const vkn = fa.cariVergiNo ?? '';
      if (!vkn) uyarilar.push(`${fa.no}: alıcının vergi/TC kimlik numarası yok; kısmi tevkifat ekinde zorunlu sayılabilir.`);
      ek.push(e('kismiTevkifatUygulananEk', [
        vkn.length === 11 ? e('tckn', vkn) : '', vkn.length === 10 ? e('vkn', vkn) : '',
        e('unvan', fa.cariUnvan.replace(/\s+/g, ' ').trim().slice(0, 60)),
        fa.belgeTuru ? e('faturaTuru', fa.belgeTuru === 'e-fatura' ? '1' : '2') : e('faturaTuru', '3'),
        e('faturaBelgeTarihi', tarihYaz(fa.tarih)), e('seriSiraNo', fa.no), e('kismiTevkifatUygulananIslemTuru', kod.kod),
        e('matrah', tutarYaz(g.matrah)), e('oran', String(g.oran)), e('hesaplananKDV', tutarYaz(g.kdv)),
        e('tevkifatOrani', kod.oran), e('vergi', tutarYaz(g.kdv - g.tevkifat)),
      ]));
    }
  }

  const istisna = faturalar(depo, 'satis').filter(x => x.tarih >= bas && x.tarih <= bit && !faturaIptali(depo, x.no))
    .flatMap(x => x.kalemler).filter(k => k.kdvOrani === 0n).reduce((a, k) => a + k.matrahTL, 0n);
  if (istisna > 0n) uyarilar.push(`KDV'siz (%0) satışlar ${tlYaz(istisna)} TL beyannameye eklenmedi: istisna kodu (301, 3xx) ve iade bilgisi mali müşavirce girilmeli.`);
  const krediKarti = s.krediKarti ?? 0n;
  if (s.krediKarti === undefined) uyarilar.push('Kredi kartıyla tahsil edilen satış bedeli 0 yazıldı; POS tahsilatınız varsa tutarı girin.');

  const odenecek = b.odenecek, devreden = b.sonrakiDevreden;
  const bos = toplamMatrah === 0n && hesaplanan === 0n && indirimler.length === 0 && b.oncekiDevreden === 0n && krediKarti === 0n;
  const govde = bos ? e('beyanimYok', []) : e('ozel', [
    normal.length && e('tevkifatUygulanmayanlar', normal.map(r => e('tevkifatUygulanmayan', [
      e('tevkifatUygulanmayanIslemTuru', '1100'), e('matrah', tutarYaz(r.matrah, `%${r.oran} matrah`)), e('oran', String(r.oran)), e('vergi', tutarYaz(r.kdv, `%${r.oran} KDV`)),
    ]))),
    normal.length && e('vergiToplami', tutarYaz(vergiToplami)),
    tevkifatli.length && e('kismiTevkifatUygulananlar', tevkifatli.map(t => e('kismiTevkifatUygulanan', [
      e('kismiTevkifatUygulananIslemTuru', t.kod), e('matrah', tutarYaz(t.matrah)), e('oran', String(t.oran)),
      e('tevkifatOrani', `${t.pay}/10`), e('vergi', tutarYaz(t.vergi)),
    ]))),
    tevkifatli.length && e('kismiVergiToplami', tutarYaz(kismiToplam)),
    e('toplamMatrah', tutarYaz(toplamMatrah)),
    e('hesaplananKDV', tutarYaz(hesaplanan)),
    e('toplamKDV', tutarYaz(hesaplanan)),
    indirimler.length && e('indirimler', indirimler.map(([kod, v]) => e('indirim', [e('indirimTuru', kod), e('vergi', tutarYaz(v))]))),
    e('indirimlerToplami', tutarYaz(indirimToplami)),
    od.length && e('indirilecekKDVODler', od.map(r => e('indirilecekKDVOD', [
      e('indirimTuru', '108'), e('oran', String(r.oran)), e('bedel', tutarYaz(r.matrah)), e('KDVTutari', tutarYaz(r.kdv)),
    ]))),
    od.length && e('indirilecekKDVODToplamKDV', tutarYaz(od.reduce((a, r) => a + r.kdv, 0n))),
    e('odenmesiGerekenKDV', tutarYaz(odenecek)),
    e('buDonemdeOdenmesiGerekenKDV', tutarYaz(odenecek)),
    e('sonrakiDonemeDevredenKDV', tutarYaz(devreden)),
    e('teslimVeHizmetleriTeskilEdenBedelAylik', tutarYaz(toplamMatrah + istisna)),
    e('krediKarti', tutarYaz(krediKarti)),
    ek.length && e('ekler', [e('kismiTevkifatUygulananlarEk', ek)]),
  ]);
  const xml = kok(KDV1_SURUM, genel + govde);
  const { bayt, eksik } = iso88599(xml);
  if (eksik.length) uyarilar.push(`Şu karakterler ISO-8859-9'da yok, "?" yazıldı: ${eksik.join(' ')}`);
  return {
    tur: 'KDV1', donem, kodVer: KDV1_SURUM, dosyaAdi: `KDV1_${f.vergiNo}_${yil}${ay}.xml`, xml, bayt,
    ozet: { toplamMatrah, hesaplananKdv: hesaplanan, indirimler: indirimToplami, odenecek, sonrakiDevreden: devreden }, uyarilar,
  };
}

// ───────────────────────── Geçici vergi (GGECICI / KGECICI) ─────────────────────────

const tutarYazPoz = (k: Kurus) => tutarYaz(k);
export const GGECICI_SURUM = 'GGECICI_25', KGECICI_SURUM = 'KGECICI_39';
const CEYREK_BIT = ['03-31', '06-30', '09-30'] as const;
/** Beyanname, dönemi izleyen ikinci ayın 17'sine kadar verilir (GVK 120); damga vergisi bu yılın tutarıdır. */
const BEYAN_TARIHI = ['05-17', '08-17', '11-17'] as const;

export interface GeciciSecenegi extends MukellefSecenegi {
  /**
   * Kurumlar: gerçek faydalanıcı bilgisi (529 Sıra No.lu VUK GT) daha önce verilen beyanda bildirildi ve değişmedi mi?
   * Verilmezse "evet" sayılır ve uyarılır; ilk kez bildirilecekse mali müşavir ortak listesini BDP'de girer.
   */
  gercekFaydalaniciOncekiGecerli?: boolean;
}

/**
 * Geçici vergi beyannamesi XML'i: gerçek kişi (GGECICI_25) ya da kurum (KGECICI_39), bilanço esası.
 * Rakamlar geciciVergiTaslagi'nden (kümülatif dönem kârı + KKEG) gelir; ekte ayrıntılı bilanço ve gelir tablosu GİB kodlarıyla.
 * Hesap BDP formülleriyle aynı: ödenmesi gereken = hesaplanan − önceki dönemlerde hesaplanan; ödenecek = hesaplanan − (önceki + mahsup
 * edilecek stopaj); devreden stopaj = stopaj − ödenmesi gereken. Kurumda hesaplanan, kurumlar oranıyla bulunan ile yurt içi asgari
 * geçici verginin (KVK 32/C, %10) büyüğüdür.
 */
export function geciciVergiHazirla(depo: TamDepo, yil: number, ceyrek: 1 | 2 | 3, s: GeciciSecenegi = {}): EBeyanname {
  const f = firmaOku(depo);
  if (!f) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  if (f.defterTuru !== 'bilanco') throw new DefterHatasi('ALAN', 'Geçici vergi dosyası şimdilik yalnız bilanço esasında hazırlanıyor; işletme ve serbest meslek defterinde beyanname BDP\'de doldurulur.');
  if (f.hukukiYapi === 'adi-ortaklik') throw new DefterHatasi('ALAN', 'Adi ortaklıkta geçici vergiyi her ortak kendi payıyla ayrı beyan eder; ortak dosyası henüz yok.');
  const kurum = !['sahis', 'serbest-meslek'].includes(f.hukukiYapi);
  const t = geciciVergiTaslagi(depo, yil, ceyrek);
  const uyarilar: string[] = [];
  const bit = `${yil}-${CEYREK_BIT[ceyrek - 1]}`;
  const fisler = depo.fisler();
  const gt = gibGelirTablosu(fisler, `${yil}-01-01`, bit);
  const bl = gibBilanco(bilanco(fisler, bit), kurum);
  uyarilar.push(...gt.uyarilar, ...bl.aktif.uyarilar, ...bl.pasif.uyarilar);
  if ((gt.satirlar.get('5050') ?? 0n) !== t.donemKari) uyarilar.push(`Gelir tablosundaki dönem kârı (${tlYaz(gt.satirlar.get('5050') ?? 0n)} TL) beyandaki ticari kârdan (${tlYaz(t.donemKari)} TL) farklı; fişleri kontrol edin.`);
  const at = bl.aktif.satirlar.get('1122') ?? 0n, pt = bl.pasif.satirlar.get('3111') ?? 0n;
  if (at !== pt) uyarilar.push(`Bilanço dengede değil: aktif ${tlYaz(at)} TL, pasif ${tlYaz(pt)} TL.`);
  if (at <= 0n) uyarilar.push('Aktif toplamı sıfır; GİB bilanço ekinde aktif toplamının sıfırdan büyük olmasını ister.');

  // Matrah bildirimi
  const genel = genelBolum(f, [e('tip', '3aylik'), e('yil', String(yil)), e('ay', String(ceyrek * 3))], s, uyarilar);
  const kazanc = kurum ? t.donemKari : t.donemKari + t.kkeg;
  const ticariKar = kazanc > 0n ? kazanc : 0n, ticariZarar = kazanc < 0n ? -kazanc : 0n;
  const ilave = kurum ? (ticariKar + t.kkeg > 0n ? ticariKar + t.kkeg : 0n) : ticariKar;
  const kar = ilave > ticariZarar ? ilave - ticariZarar : 0n, zarar = ticariZarar > ilave ? ticariZarar - ilave : 0n;
  if (kar !== t.matrah) uyarilar.push(`Matrah (${tlYaz(kar)} TL) taslaktaki matrahtan (${tlYaz(t.matrah)} TL) farklı.`);

  // Vergi
  const onceki = oncekiGeciciBeyanlar(depo, yil, ceyrek);
  for (const c of onceki.eksik) uyarilar.push(`${yil} ${c}. dönem geçici vergi beyanı programa kaydedilmemiş; önceki dönemlerde hesaplanan vergi eksik çıkabilir.`);
  let hesaplanan = t.hesaplanan, agv = 0n, agvMatrah = 0n, ucYil = false;
  if (kurum) {
    const a = asgariKurumlarVergisi(depo, yil, t.donemKari + t.kkeg, []);
    ucYil = !!a.kapsamDisi; agv = a.vergi; agvMatrah = a.matrah;
    if (a.kapsamDisi) uyarilar.push(a.kapsamDisi);
    if (agv > hesaplanan) { uyarilar.push(`Yurt içi asgari geçici vergi (${tlYaz(agv)} TL) hesaplanandan yüksek; o ödenir.`); hesaplanan = agv; }
  }
  const odenmesiGereken = hesaplanan > onceki.hesaplanan ? hesaplanan - onceki.hesaplanan : 0n;
  const kullanilan = onceki.hesaplanan - onceki.odenen;
  const tevkifat = t.pesinOdenenVergi > kullanilan ? t.pesinOdenenVergi - kullanilan : 0n;
  const mahsupToplam = onceki.hesaplanan + tevkifat;
  const odenecek = hesaplanan > mahsupToplam ? hesaplanan - mahsupToplam : 0n;
  const devreden = tevkifat > odenmesiGereken ? tevkifat - odenmesiGereken : 0n;
  const devredenHesaplanan = hesaplanan > onceki.hesaplanan ? hesaplanan : onceki.hesaplanan;
  if (hesaplanan === t.hesaplanan && odenecek !== t.odenecek) uyarilar.push(`Ödenecek (${tlYaz(odenecek)} TL) taslaktan (${tlYaz(t.odenecek)} TL) farklı; önceki dönem kayıtlarını kontrol edin.`);
  for (const n of t.notlar) if (/Alt hesabı belirtilmemiş/.test(n)) uyarilar.push(n);

  // Damga vergisi: beyanname + gelir tablosu + bilanço
  const tarih = `${yil}-${BEYAN_TARIHI[ceyrek - 1]}`;
  let dv;
  try { dv = GECICI_VERGI_DAMGA.gecerli(tarih).deger; }
  catch { const son = GECICI_VERGI_DAMGA.tumu().at(-1)!; dv = son.deger; uyarilar.push(`${tarih.slice(0, 4)} yılı damga vergisi tutarları programda yok; ${son.baslangic.slice(0, 4)} tutarları yazıldı. GİB kılavuzu güncellenince düzeltilmeli.`); }
  const damga = dv.beyanname + dv.gelirTablosu + dv.bilanco;

  const unvan = f.unvan.replace(/\s+/g, ' ').trim().slice(0, 60);
  const sat = (m: Map<string, Kurus>) => [...m];
  // Ek tablolarda ara toplam satırı (ör. zarar yılında 3108, 5052) eksi olabilir; BDP de toplamı işaretiyle yazar (SORULACAKLAR ebeyan-gecici-eksi).
  const tutarYaz = (k: Kurus) => (k < 0n ? `-${tutarYazPoz(-k)}` : tutarYazPoz(k));
  let ozel: string;
  if (!kurum) {
    ozel = e('ozel', [
      e('matrahBildirimi', [
        ticariZarar > 0n ? e('ticariKazancZarar', tutarYaz(ticariZarar)) : '', ticariKar > 0n ? e('ticariKazancKar', tutarYaz(ticariKar)) : '',
        ticariKar > 0n ? e('kalanTicariKazanc', tutarYaz(ticariKar)) : '',
        e('karToplami', tutarYaz(ticariKar)), e('zararToplami', tutarYaz(ticariZarar)),
        e('zarar', tutarYaz(zarar)), e('kar', tutarYaz(kar)), e('indirimeEsasTutar', tutarYaz(kar)),
        e('donemZarari', tutarYaz(zarar)), e('genelOranaTabiMatrah', tutarYaz(kar)),
      ]),
      e('vergiBildirimi', [
        e('matrah', tutarYaz(kar)), e('hesaplanan', tutarYaz(hesaplanan)), e('oncekiDonemdeHesaplanan', tutarYaz(onceki.hesaplanan)),
        e('odenmesiGereken', tutarYaz(odenmesiGereken)), e('mahsupTevkifatTutari', tutarYaz(tevkifat)), e('mahsupTevkifatToplami', tutarYaz(mahsupToplam)),
        e('odenecek', tutarYaz(odenecek)), e('devreden', tutarYaz(devreden)), e('devredenHesaplanGV', tutarYaz(devredenHesaplanan)),
        e('damgaVergisi', tutarYaz(damga)),
        e('tutulanDefterTurleri', [e('tutulanDefterTuru', [e('ortakVkn', f.vergiNo), e('unvan', unvan), e('defterTuru', '2'), e('payOrani', '100')])]),
      ]),
      e('ekler', [
        e('ayrintiliBilancoGelirTablosu', [e('ayrintiliBilanco', [
          ...sat(bl.aktif.satirlar).map(([kod, v]) => e('ABsatiri', [e('unvani', unvan), e('vkn', f.vergiNo), e('tip', '1'), e('kod', kod), e('cd', tutarYaz(v))])),
          ...sat(bl.pasif.satirlar).map(([kod, v]) => e('ABsatiri', [e('unvani', unvan), e('vkn', f.vergiNo), e('tip', '2'), e('kod', kod), e('cd', tutarYaz(v))])),
        ])]),
        e('ayrintiliGelirTablosu', sat(gt.satirlar).map(([kod, v]) => e('AGTsatiri', [e('unvani', unvan), e('vkn', f.vergiNo), e('kod', kod), e('cd', tutarYaz(v))]))),
      ]),
    ]);
  } else {
    const gf = s.gercekFaydalaniciOncekiGecerli ?? true;
    if (s.gercekFaydalaniciOncekiGecerli === undefined) uyarilar.push('Gerçek faydalanıcı bilgisinin daha önce bildirildiği ve değişmediği varsayıldı; ilk bildirimse ortak listesini mali müşavir girmeli.');
    if (!gf) throw new DefterHatasi('ALAN', 'Gerçek faydalanıcı listesi programda yok; ilk bildirim BDP\'de yapılır.');
    ozel = e('ozel', [
      e('matrahBildirimi', [
        ticariZarar > 0n ? e('ticariKazancZarar', tutarYaz(ticariZarar)) : '', ticariKar > 0n ? e('ticariKazancKar', tutarYaz(ticariKar)) : '',
        e('kanunenKabulEdilmeyenGiderler', tutarYaz(t.kkeg)),
        e('karVeIlavelerToplami', tutarYaz(ilave)), e('zararVeIndirimlerToplami', tutarYaz(ticariZarar)),
        e('zarar', tutarYaz(zarar)), e('kar', tutarYaz(kar)), e('indirimeEsasTutar', tutarYaz(kar)),
        e('donemZarari', tutarYaz(zarar)), e('genelOranaTabiMatrah', tutarYaz(kar)), e('kvkM13MatrahinaTabiMi', tutarYaz(0n)),
      ]),
      e('vergiBildirimi', [
        e('vBDoganmatrah', tutarYaz(kar)), e('matrah', tutarYaz(kar)), e('safiHesaplanan', tutarYaz(t.hesaplanan)),
        e('hesaplananYurtIciAGV', tutarYaz(agv)), e('hesaplanan', tutarYaz(hesaplanan)),
        e('oncekiDonemdeHesaplanan', tutarYaz(onceki.hesaplanan)), e('odenmesiGereken', tutarYaz(odenmesiGereken)),
        e('mahsupTevkifatTutari', tutarYaz(tevkifat)), e('mahsupTevkifatToplami', tutarYaz(mahsupToplam)),
        e('odenecek', tutarYaz(odenecek)), e('tevsiksizVergi', tutarYaz(0n)), e('devreden', tutarYaz(devreden)),
        e('devredenHesaplanGV', tutarYaz(devredenHesaplanan)), e('damgaVergisi', tutarYaz(damga)),
      ]),
      e('yurtIciAsgariGeciciVergi', [
        e('yurtIciAsgariGeciciVergiUcHesapMukellefiMi', ucYil ? '1' : '0'),
        e('kurumGeciciVergiMatrahiAGV', tutarYaz(agvMatrah)), e('indirimOncesiAGV', tutarYaz(agv)), e('yurtIciAGV', tutarYaz(agv)),
      ]),
      e('kazancinTespitYontemi', '1'), e('bilancoTip', '703'),
      e('ekler', [
        e('tdhpGelirTablosu', sat(gt.satirlar).map(([kod, v]) => e('tdhpGelirTablosuSatiri', [e('kod', kod), e('cd', tutarYaz(v))]))),
        e('tdhpAktif', sat(bl.aktif.satirlar).map(([kod, v]) => e('tdhpAktifSatiri', [e('kod', kod), e('cd', tutarYaz(v))]))),
        e('tdhpPasif', sat(bl.pasif.satirlar).map(([kod, v]) => e('tdhpPasifSatiri', [e('kod', kod), e('cd', tutarYaz(v))]))),
        e('gercekFaydalaniciBilgiler', [e('oncekiniKapsar', '1')]),
      ]),
    ]);
  }
  const surum = kurum ? KGECICI_SURUM : GGECICI_SURUM;
  const xml = kok(surum, genel + ozel);
  const { bayt, eksik } = iso88599(xml);
  if (eksik.length) uyarilar.push(`Şu karakterler ISO-8859-9'da yok, "?" yazıldı: ${eksik.join(' ')}`);
  const tur = kurum ? 'KGECICI' : 'GGECICI';
  return {
    tur, donem: `${yil}-Ç${ceyrek}`, kodVer: surum, dosyaAdi: `${tur}_${f.vergiNo}_${yil}${String(ceyrek * 3).padStart(2, '0')}.xml`, xml, bayt,
    ozet: { matrah: kar, hesaplanan, oncekiDonemdeHesaplanan: onceki.hesaplanan, mahsupTevkifat: tevkifat, odenecek, devredenTevkifat: devreden, damgaVergisi: damga, yurtIciAsgari: agv },
    uyarilar,
  };
}

// ───────────────────────── Paket (ZIP) ─────────────────────────

/** Beyanname paketini standart ZIP olarak üretir (DEFLATE). Dosya adları ASCII olmalı (kılavuz 2.1.2). */
export function beyannamePaketi(dosyalar: { ad: string; bayt: Uint8Array }[]): Uint8Array {
  const yerel: Buffer[] = [], merkez: Buffer[] = [];
  let konum = 0;
  for (const d of dosyalar) {
    if (!/^[\x20-\x7e]+$/.test(d.ad) || /[\\/]/.test(d.ad)) throw new DefterHatasi('PAKET', `Paket dosya adı yalnız ASCII olmalı: ${d.ad}`);
    const ad = Buffer.from(d.ad, 'ascii');
    const sikisik = deflateRawSync(d.bayt);
    const crc = crc32(d.bayt);
    const bas = Buffer.alloc(30);
    bas.writeUInt32LE(0x04034b50, 0); bas.writeUInt16LE(20, 4); bas.writeUInt16LE(0, 6); bas.writeUInt16LE(8, 8);
    bas.writeUInt16LE(0, 10); bas.writeUInt16LE(0x21, 12); bas.writeUInt32LE(crc, 14);
    bas.writeUInt32LE(sikisik.length, 18); bas.writeUInt32LE(d.bayt.length, 22); bas.writeUInt16LE(ad.length, 26); bas.writeUInt16LE(0, 28);
    const m = Buffer.alloc(46);
    m.writeUInt32LE(0x02014b50, 0); m.writeUInt16LE(20, 4); m.writeUInt16LE(20, 6); m.writeUInt16LE(0, 8); m.writeUInt16LE(8, 10);
    m.writeUInt16LE(0, 12); m.writeUInt16LE(0x21, 14); m.writeUInt32LE(crc, 16); m.writeUInt32LE(sikisik.length, 20);
    m.writeUInt32LE(d.bayt.length, 24); m.writeUInt16LE(ad.length, 28); m.writeUInt32LE(konum, 42);
    yerel.push(bas, ad, sikisik); merkez.push(m, ad);
    konum += bas.length + ad.length + sikisik.length;
  }
  const merkezB = Buffer.concat(merkez);
  const son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0); son.writeUInt16LE(dosyalar.length, 8); son.writeUInt16LE(dosyalar.length, 10);
  son.writeUInt32LE(merkezB.length, 12); son.writeUInt32LE(konum, 16);
  return new Uint8Array(Buffer.concat([...yerel, merkezB, son]));
}
