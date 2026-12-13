/**
 * e-Defter imzası: XML-DSig + XAdES-BES zarflı (enveloped) imza, GİB e-Defter Paketi'ndeki örneklerle aynı yapıda
 * (1234567808-201804-YB-000000.xml: c14n 1.0 yorumlu kanonikleştirme, rsa-sha256, sha256 özet, URI="" + SignedProperties
 * referansı, KeyInfo/X509Data, SigningTime ve SigningCertificate). Schematron şartları: SignatureValue@Id, URI="" olan tek
 * referans, X509Certificate, SigningTime, SigningCertificate, sha1 yok (edefter_berat.sch, paket 06.05.2026).
 *
 * İmzayı atan mali mühürdür (akıllı kart). Program kartın içindeki anahtarı görmez: MaliMuhur yalnızca kanonik SignedInfo
 * baytlarını alıp SHA-256 + RSA (PKCS#1 v1.5) imzasını döndürür. Gerçek kart bağlantısı (PKCS#11, masaüstü kabuğunda)
 * ayrı bağlayıcıdır; testlerde ve GİB test ortamında yazılım anahtarı (yazilimMuhuru) kullanılır.
 *
 * Kanonikleştirme kendi küçük ayrıştırıcımızla yapılır (bağımlılık yok). Doğruluğu GİB'in gerçek imzalı örnek beratı
 * doğrulanarak sınanır (test/veri/gib).
 */
import { createHash, createPublicKey, createSign, createVerify, randomUUID, X509Certificate } from 'node:crypto';
import { DefterHatasi } from '../cekirdek/defter.ts';

// ── Küçük DOM ──
export interface El { tur: 'el'; ad: string; nitelikler: [string, string][]; cocuk: Dugum[]; ebeveyn?: El }
export type Dugum = El | { tur: 'metin'; deger: string } | { tur: 'yorum'; deger: string } | { tur: 'pi'; hedef: string; veri: string };
export interface Belge { once: Dugum[]; kok: El; sonra: Dugum[] }

const VARLIK: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const varlikCoz = (s: string) => s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (_, v: string) => {
  if (v[0] === '#') return String.fromCodePoint(v[1] === 'x' ? parseInt(v.slice(2), 16) : parseInt(v.slice(1), 10));
  const c = VARLIK[v]; if (c === undefined) throw new DefterHatasi('XML', `Tanımsız varlık: &${v};`); return c;
});
/** Nitelik değeri normalleştirme (XML 1.0 3.3.3): sabit sekme ve satır sonu boşluğa döner, karakter başvuruları korunur. */
const nitelikCoz = (s: string) => varlikCoz(s.replace(/[\t\n]/g, ' '));

/** XML'i ad alanı önekleriyle birlikte, sıra ve boşlukları koruyarak ayrıştırır. DTD desteklenmez. */
export function ayristir(xml: string): Belge {
  const s = xml.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  let i = 0;
  const once: Dugum[] = [], sonra: Dugum[] = [];
  let kok: El | undefined;
  const yigin: El[] = [];
  const ekle = (d: Dugum) => {
    const ust = yigin[yigin.length - 1];
    if (ust) ust.cocuk.push(d);
    else if (d.tur === 'metin') { if (d.deger.trim()) throw new DefterHatasi('XML', 'Kök dışında metin'); }
    else (kok ? sonra : once).push(d);
  };
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { ekle({ tur: 'metin', deger: varlikCoz(s.slice(i)) }); break; }
    if (lt > i) ekle({ tur: 'metin', deger: varlikCoz(s.slice(i, lt)) });
    if (s.startsWith('<!--', lt)) {
      const son = s.indexOf('-->', lt); if (son < 0) throw new DefterHatasi('XML', 'Yorum kapanmadı');
      ekle({ tur: 'yorum', deger: s.slice(lt + 4, son) }); i = son + 3;
    } else if (s.startsWith('<![CDATA[', lt)) {
      const son = s.indexOf(']]>', lt); if (son < 0) throw new DefterHatasi('XML', 'CDATA kapanmadı');
      ekle({ tur: 'metin', deger: s.slice(lt + 9, son) }); i = son + 3;
    } else if (s.startsWith('<?', lt)) {
      const son = s.indexOf('?>', lt); if (son < 0) throw new DefterHatasi('XML', 'İşlem talimatı kapanmadı');
      const ic = s.slice(lt + 2, son), m = /^(\S+)\s*([\s\S]*)$/.exec(ic)!;
      if (m[1] !== 'xml') ekle({ tur: 'pi', hedef: m[1]!, veri: m[2]! });
      i = son + 2;
    } else if (s.startsWith('<!', lt)) {
      throw new DefterHatasi('XML', 'DOCTYPE desteklenmez');
    } else if (s[lt + 1] === '/') {
      const son = s.indexOf('>', lt), ad = s.slice(lt + 2, son).trim();
      const el = yigin.pop();
      if (!el || el.ad !== ad) throw new DefterHatasi('XML', `Kapanış etiketi uyuşmuyor: ${ad}`);
      i = son + 1;
    } else {
      const ad = /^<([^\s/>]+)/.exec(s.slice(lt))![1]!;
      let j = lt + 1 + ad.length;
      const nitelikler: [string, string][] = [];
      const nre = /\s*([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/y;
      for (;;) {
        nre.lastIndex = j;
        const m = nre.exec(s);
        if (!m) break;
        nitelikler.push([m[1]!, nitelikCoz(m[3] ?? m[4] ?? '')]); j = nre.lastIndex;
      }
      const kapat = /^\s*(\/?)>/.exec(s.slice(j));
      if (!kapat) throw new DefterHatasi('XML', `Etiket bozuk: ${ad}`);
      const el: El = { tur: 'el', ad, nitelikler, cocuk: [] };
      const ust = yigin[yigin.length - 1];
      if (ust) { el.ebeveyn = ust; ust.cocuk.push(el); } else { if (kok) throw new DefterHatasi('XML', 'Birden çok kök eleman'); kok = el; }
      if (!kapat[1]) yigin.push(el);
      i = j + kapat[0].length;
    }
  }
  if (!kok || yigin.length) throw new DefterHatasi('XML', 'Belge eksik ya da kapanmamış eleman var');
  return { once, kok, sonra };
}

// ── Gezinme yardımcıları ──
export const yerelAd = (ad: string) => ad.slice(ad.indexOf(':') + 1);
export const elemanlar = (el: El, yerel?: string) => el.cocuk.filter((c): c is El => c.tur === 'el' && (!yerel || yerelAd(c.ad) === yerel));
export const ilk = (el: El | undefined, ...yol: string[]): El | undefined => { let e = el; for (const y of yol) e = e && elemanlar(e, y)[0]; return e; };
export const nitelik = (el: El, ad: string) => el.nitelikler.find(([k]) => k === ad)?.[1];
export const metinOf = (el: El | undefined): string => !el ? '' : el.cocuk.map(c => c.tur === 'metin' ? c.deger : c.tur === 'el' ? metinOf(c) : '').join('');
export function* hepsiAltta(el: El): Generator<El> { for (const c of el.cocuk) if (c.tur === 'el') { yield c; yield* hepsiAltta(c); } }

// ── Kanonik XML 1.0 (kapsayıcı) ──
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
function adAlanlari(el: El): Map<string, string> {
  const zincir: El[] = []; for (let e: El | undefined = el; e; e = e.ebeveyn) zincir.unshift(e);
  const m = new Map<string, string>();
  for (const e of zincir) for (const [k, v] of e.nitelikler) if (k === 'xmlns') m.set('', v); else if (k.startsWith('xmlns:')) m.set(k.slice(6), v);
  return m;
}
const metinKacis = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
const nitelikKacis = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;').replace(/\r/g, '&#xD;');
const karsilastir = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function dugumYaz(d: Dugum, yorumlar: boolean): string {
  if (d.tur === 'yorum') return yorumlar ? `<!--${d.deger}-->` : '';
  if (d.tur === 'pi') return `<?${d.hedef}${d.veri ? ' ' + d.veri : ''}?>`;
  return '';
}

/**
 * Bir elemanı (ve altını) kanonik biçimde yazar. Tepe elemanda atalardan gelen bütün ad alanı bildirimleri de yazılır
 * (kapsayıcı c14n). haric: zarflı imza dönüşümünde dışarıda bırakılan eleman.
 */
export function kanonikEleman(tepe: El, o: { yorumlar?: boolean; haric?: El } = {}): string {
  const out: string[] = [];
  const yaz = (el: El, ustKapsam: Map<string, string>, tepeMi: boolean) => {
    if (el === o.haric) return;
    const kapsam = adAlanlari(el);
    const bildirimler: [string, string][] = [];
    for (const [p, u] of kapsam) {
      if (p === '' && u === '' && (tepeMi || !ustKapsam.get(''))) continue;
      if (tepeMi || ustKapsam.get(p) !== u) bildirimler.push([p, u]);
    }
    bildirimler.sort((a, b) => karsilastir(a[0], b[0]));
    const nitler = el.nitelikler.filter(([k]) => k !== 'xmlns' && !k.startsWith('xmlns:')).map(([k, v]) => {
      const i = k.indexOf(':');
      const uri = i < 0 ? '' : k.slice(0, i) === 'xml' ? XML_NS : (kapsam.get(k.slice(0, i)) ?? '');
      return { k, v, uri, yerel: i < 0 ? k : k.slice(i + 1) };
    }).sort((a, b) => karsilastir(a.uri, b.uri) || karsilastir(a.yerel, b.yerel));
    out.push('<', el.ad);
    for (const [p, u] of bildirimler) out.push(' ', p ? `xmlns:${p}` : 'xmlns', '="', nitelikKacis(u), '"');
    for (const n of nitler) out.push(' ', n.k, '="', nitelikKacis(n.v), '"');
    out.push('>');
    for (const c of el.cocuk) {
      if (c.tur === 'el') yaz(c, kapsam, false);
      else if (c.tur === 'metin') out.push(metinKacis(c.deger));
      else out.push(dugumYaz(c, !!o.yorumlar));
    }
    out.push('</', el.ad, '>');
  };
  yaz(tepe, new Map(), true);
  return out.join('');
}

/** Bütün belgenin kanonik hâli (kök dışındaki işlem talimatları ve isteğe bağlı yorumlarla). */
export function kanonikBelge(b: Belge, o: { yorumlar?: boolean; haric?: El } = {}): string {
  const dis = (d: Dugum) => (d.tur === 'yorum' && !o.yorumlar) || d.tur === 'metin' ? '' : dugumYaz(d, !!o.yorumlar);
  const once = b.once.map(dis).filter(Boolean).map(x => x + '\n').join('');
  const sonra = b.sonra.map(dis).filter(Boolean).map(x => '\n' + x).join('');
  return once + kanonikEleman(b.kok, o) + sonra;
}

// ── İmza ──
export const ALG = {
  c14n: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
  c14nYorumlu: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments',
  rsaSha256: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
  sha256: 'http://www.w3.org/2001/04/xmlenc#sha256',
  zarfli: 'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
  imzaliOzellikler: 'http://uri.etsi.org/01903#SignedProperties',
} as const;

/**
 * Mali mühür (ya da e-imza) bağlayıcısı. sertifika: DER kodlu X.509. imzala: verilen baytların SHA-256 özetini RSA PKCS#1 v1.5
 * ile imzalar (PKCS#11 CKM_SHA256_RSA_PKCS). Anahtar kartı terk etmez.
 */
export interface MaliMuhur { readonly sahibi: string; readonly sertifika: Uint8Array; imzala(veri: Uint8Array): Promise<Uint8Array> }

/** Yazılım anahtarıyla mühür: testler ve GİB test ortamı sertifikaları için. Gerçek mali mühür kartta kalır. */
export function yazilimMuhuru(sahibi: string, anahtarPem: string, sertifikaPem: string): MaliMuhur {
  const sertifika = new X509Certificate(sertifikaPem).raw;
  return {
    sahibi, sertifika,
    async imzala(veri) { return createSign('sha256').update(veri).sign(anahtarPem); },
  };
}

const ozet = (s: string | Uint8Array) => createHash('sha256').update(s).digest('base64');
const kac = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Türkiye saatiyle (UTC+3) ISO zaman: 2026-12-09T23:10:00.000+03:00 */
export const turkiyeZamani = (z: Date) => new Date(z.getTime() + 3 * 3600_000).toISOString().replace('Z', '+03:00');
/** RFC 2253 sırasıyla düzenleyici adı (node: "C=TR\nCN=..." → "CN=..., C=TR"). */
const rfc2253 = (ad: string) => ad.split('\n').filter(Boolean).reverse().join(', ');

function idBul(b: Belge, id: string): El | undefined {
  if (nitelik(b.kok, 'Id') === id) return b.kok;
  for (const e of hepsiAltta(b.kok)) if (nitelik(e, 'Id') === id) return e;
  return undefined;
}
/** Kök elemanın doğrudan altındaki son ds:Signature (zarflı imza). */
const kokImzasi = (b: Belge) => elemanlar(b.kok).filter(e => e.ad === 'ds:Signature' || (yerelAd(e.ad) === 'Signature')).at(-1);

/**
 * Belgeyi XAdES-BES zarflı imzayla imzalar; imza kök elemanın son çocuğu olur. Belgenin kök elemanı ds ve xades
 * öneklerini bildirmiş olmalıdır (e-Defter belgelerimiz bildirir).
 */
export async function xadesImzala(xml: string, muhur: MaliMuhur, zaman = new Date()): Promise<string> {
  const sert = new X509Certificate(Buffer.from(muhur.sertifika));
  if (sert.publicKey.asymmetricKeyType !== 'rsa') throw new DefterHatasi('IMZA', 'Yalnız RSA anahtarlı mali mühür destekleniyor');
  const b0 = ayristir(xml);
  const ns = adAlanlari(b0.kok);
  if (ns.get('ds') !== 'http://www.w3.org/2000/09/xmldsig#' || ns.get('xades') !== 'http://uri.etsi.org/01903/v1.3.2#') throw new DefterHatasi('IMZA', 'Kök eleman ds ve xades ad alanlarını bildirmeli');
  if (kokImzasi(b0)) throw new DefterHatasi('IMZA', 'Belge zaten imzalı');
  const u = () => randomUUID();
  const id = { imza: `Signature_Id_${u()}`, bilgi: `Signed_Info_${u()}`, deger: `Signature_Value_${u()}`, ozRef: `Prop_Ref_Id_${u()}`, oz: `Prop_Id_${u()}` };
  const seri = BigInt('0x' + sert.serialNumber).toString();
  const imzaXml = (belgeOzeti: string, ozellikOzeti: string, deger: string) =>
    `<ds:Signature Id="${id.imza}"><ds:SignedInfo Id="${id.bilgi}"><ds:CanonicalizationMethod Algorithm="${ALG.c14nYorumlu}"/><ds:SignatureMethod Algorithm="${ALG.rsaSha256}"/>` +
    `<ds:Reference URI=""><ds:Transforms><ds:Transform Algorithm="${ALG.zarfli}"/></ds:Transforms><ds:DigestMethod Algorithm="${ALG.sha256}"/><ds:DigestValue>${belgeOzeti}</ds:DigestValue></ds:Reference>` +
    `<ds:Reference Id="${id.ozRef}" Type="${ALG.imzaliOzellikler}" URI="#${id.oz}"><ds:DigestMethod Algorithm="${ALG.sha256}"/><ds:DigestValue>${ozellikOzeti}</ds:DigestValue></ds:Reference></ds:SignedInfo>` +
    `<ds:SignatureValue Id="${id.deger}">${deger}</ds:SignatureValue>` +
    `<ds:KeyInfo><ds:X509Data><ds:X509Certificate>${sert.raw.toString('base64')}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>` +
    `<ds:Object><xades:QualifyingProperties Target="#${id.imza}"><xades:SignedProperties Id="${id.oz}"><xades:SignedSignatureProperties>` +
    `<xades:SigningTime>${turkiyeZamani(zaman)}</xades:SigningTime><xades:SigningCertificate><xades:Cert><xades:CertDigest><ds:DigestMethod Algorithm="${ALG.sha256}"/>` +
    `<ds:DigestValue>${ozet(sert.raw)}</ds:DigestValue></xades:CertDigest><xades:IssuerSerial><ds:X509IssuerName>${kac(rfc2253(sert.issuer))}</ds:X509IssuerName>` +
    `<ds:X509SerialNumber>${seri}</ds:X509SerialNumber></xades:IssuerSerial></xades:Cert></xades:SigningCertificate></xades:SignedSignatureProperties></xades:SignedProperties>` +
    `</xades:QualifyingProperties></ds:Object></ds:Signature>`;
  const kapanis = xml.lastIndexOf('</');
  const yerlestir = (imza: string) => xml.slice(0, kapanis) + imza + xml.slice(kapanis);
  // 1) Özetler: belge (imza hariç, yorumsuz) ve imzalı özellikler (atalardan gelen ad alanlarıyla).
  const b1 = ayristir(yerlestir(imzaXml('', '', '')));
  const imza1 = kokImzasi(b1)!;
  const belgeOzeti = ozet(kanonikBelge(b1, { haric: imza1 }));
  const ozellikOzeti = ozet(kanonikEleman(idBul(b1, id.oz)!));
  // 2) SignedInfo kanonik hâli mühre gider.
  const b2 = ayristir(yerlestir(imzaXml(belgeOzeti, ozellikOzeti, '')));
  const bilgi = kanonikEleman(ilk(kokImzasi(b2), 'SignedInfo')!, { yorumlar: true });
  const deger = Buffer.from(await muhur.imzala(Buffer.from(bilgi, 'utf8'))).toString('base64');
  return yerlestir(imzaXml(belgeOzeti, ozellikOzeti, deger));
}

export interface ImzaSonucu {
  gecerli: boolean; hatalar: string[];
  sertifika?: { konu: string; duzenleyen: string; seri: string; gecerlilikBitis: string };
  imzaDegeri?: string; imzaZamani?: string;
}

const algoritma = (e: El | undefined) => (e ? nitelik(e, 'Algorithm') : undefined);

/** Kök elemana gömülü XML-DSig/XAdES imzasını doğrular (özetler, SignedProperties, sertifika özeti, imza değeri). */
export function imzaDogrula(xml: string): ImzaSonucu {
  const h: string[] = [];
  let b: Belge;
  try { b = ayristir(xml); } catch (e) { return { gecerli: false, hatalar: [(e as Error).message] }; }
  const imza = kokImzasi(b);
  if (!imza) return { gecerli: false, hatalar: ['İmza (ds:Signature) yok'] };
  const bilgi = ilk(imza, 'SignedInfo');
  if (!bilgi) return { gecerli: false, hatalar: ['ds:SignedInfo yok'] };
  // Bozuk imzada eleman eksik olabilir: çökmek yerine hata listesine yazılır.
  const kanonik = algoritma(ilk(bilgi, 'CanonicalizationMethod'));
  if (kanonik === undefined) h.push('ds:CanonicalizationMethod yok');
  else if (kanonik !== ALG.c14n && kanonik !== ALG.c14nYorumlu) h.push(`Desteklenmeyen kanonikleştirme: ${kanonik}`);
  const yontem = algoritma(ilk(bilgi, 'SignatureMethod'));
  if (yontem === undefined) h.push('ds:SignatureMethod yok');
  else if (yontem !== ALG.rsaSha256) h.push(`Desteklenmeyen imza yöntemi: ${yontem}`);
  for (const r of elemanlar(bilgi, 'Reference')) {
    const uri = nitelik(r, 'URI') ?? '';
    if (algoritma(ilk(r, 'DigestMethod')) !== ALG.sha256) { h.push(`Referans ${uri || '""'}: özet sha256 değil`); continue; }
    const donusumler = elemanlar(ilk(r, 'Transforms') ?? { tur: 'el', ad: '', nitelikler: [], cocuk: [] }, 'Transform').map(t => nitelik(t, 'Algorithm'));
    const zarfli = donusumler.includes(ALG.zarfli);
    const yorumlu = donusumler.includes(ALG.c14nYorumlu) && uri !== '';
    let veri: string | undefined;
    if (uri === '') veri = kanonikBelge(b, { haric: zarfli ? imza : undefined });
    else if (uri.startsWith('#')) { const hedef = idBul(b, uri.slice(1)); if (hedef) veri = kanonikEleman(hedef, { yorumlar: yorumlu }); }
    if (veri === undefined) { h.push(`Referans bulunamadı: ${uri}`); continue; }
    if (ozet(veri) !== metinOf(ilk(r, 'DigestValue')).replace(/\s/g, '')) h.push(`Özet tutmuyor: ${uri || 'belge'}`);
  }
  const b64 = metinOf(ilk(imza, 'KeyInfo', 'X509Data', 'X509Certificate')).replace(/\s/g, '');
  let sert: X509Certificate | undefined;
  try { sert = new X509Certificate(Buffer.from(b64, 'base64')); } catch { h.push('Sertifika okunamadı'); }
  const imzaDegeri = metinOf(ilk(imza, 'SignatureValue')).replace(/\s/g, '');
  if (sert) {
    const ok = createVerify('sha256').update(kanonikEleman(bilgi, { yorumlar: kanonik === ALG.c14nYorumlu })).verify(createPublicKey(sert.publicKey.export({ type: 'spki', format: 'pem' })), Buffer.from(imzaDegeri, 'base64'));
    if (!ok) h.push('İmza değeri geçersiz');
    const sertOzeti = metinOf(ilk(imza, 'Object', 'QualifyingProperties', 'SignedProperties', 'SignedSignatureProperties', 'SigningCertificate', 'Cert', 'CertDigest', 'DigestValue')).replace(/\s/g, '');
    if (sertOzeti && sertOzeti !== ozet(sert.raw)) h.push('SigningCertificate özeti sertifikayla tutmuyor');
  }
  const imzaZamani = metinOf(ilk(imza, 'Object', 'QualifyingProperties', 'SignedProperties', 'SignedSignatureProperties', 'SigningTime')) || undefined;
  return {
    gecerli: h.length === 0, hatalar: h, imzaDegeri, imzaZamani,
    ...(sert ? { sertifika: { konu: rfc2253(sert.subject), duzenleyen: rfc2253(sert.issuer), seri: BigInt('0x' + sert.serialNumber).toString(), gecerlilikBitis: new Date(sert.validTo).toISOString() } } : {}),
  };
}
