import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import jsQRModul from 'jsqr';
import { vergiKimligi } from '../kartlar/kimlik.ts';
import { yapilandirilmisOku, belgeEkle, type BelgeTuru, type KdvGrubu, type OkunanBelge, type Kanal, type KuyrukBelgesi } from './kuyruk.ts';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import type { Kurus } from '../cekirdek/para.ts';

/**
 * Yerel belge okuyucu (hizmet: belge.okuma; rakip karşılığı R1 "fiş/fatura fotoğrafını okuyup alanları doldurma").
 *
 * KVKK gereği belge bilgisayardan çıkmaz: yurt dışındaki yapay zekâ servislerine gönderilmez (açık karar:
 * nizam-acik-kararlar, KVKK md. 9). Bunun yerine bilgisayarda çalışan açık kaynaklı araçlar kullanılır:
 *  - XML (UBL) ve karekod JSON'u: mevcut yapılandırılmış okuyucu (güven 100/95).
 *  - Görüntü (JPEG/PNG): önce GİB karekodu aranır (jsQR); bulunursa alanlar karekoddan, kesin. Yoksa Türkçe OCR
 *    (Tesseract, tesseract.js + Türkçe eğitim verisi, Apache-2.0) ile metin çıkarılır ve alanlar metinden bulunur.
 *  - PDF: metin katmanı (pdf.js, Apache-2.0) okunur; içindeki görsellerde karekod aranır; metin yoksa (taranmış PDF)
 *    görseller OCR'dan geçirilir.
 * Metinden okuma tahmindir: güven puanı verilir, kuyruk 80'in altındaki belgede "alanları kontrol edin" uyarısı gösterir,
 * belge kullanıcı onayı olmadan deftere yazılmaz.
 */

export type OkumaKaynagi = 'xml' | 'karekod' | 'pdf-metin' | 'ocr';
export interface OkumaSonucu { okunan?: OkunanBelge; kaynak?: OkumaKaynagi; metin?: string; uyarilar: string[] }

const req = createRequire(import.meta.url);

/**
 * OCR (tesseract.js + Türkçe veri) ve PDF (pdf.js) modülleri büyük ve kendi işçi dosyalarını diskten açtığı için
 * tek dosyalık pakete gömülmez; programın yanındaki "denk-okuyucu" klasöründen yüklenir (paketle.ts kopyalar,
 * Tauri kaynak dosyası olarak kurar ve yolu DENK_OKUYUCU ile verir). Geliştirmede node_modules kullanılır.
 */
function modulKoku(): NodeJS.Require {
  let sea = false;
  try { sea = (process.getBuiltinModule('node:sea') as { isSea(): boolean }).isSea(); } catch { /* eski Node */ }
  const klasor = process.env.DENK_OKUYUCU ?? (sea ? join(dirname(process.execPath), 'denk-okuyucu') : undefined);
  return klasor ? createRequire(join(klasor, 'yukleyici.js')) : req;
}
let modulReq: NodeJS.Require | undefined;
const modulAl = async <T>(ad: string): Promise<T> => import(pathToFileURL((modulReq ??= modulKoku()).resolve(ad)).href) as Promise<T>;
const modulYolu = (ad: string) => (modulReq ??= modulKoku()).resolve(ad);
const jsQR = ((jsQRModul as unknown as { default?: unknown }).default ?? jsQRModul) as unknown as typeof jsQRModul.default;

// ───────────────────────── Sayı ve tarih ─────────────────────────

/** "1.234,56", "*169,90", "169.90 TL" → kuruş. Okunamazsa undefined. */
export function tutarOku(s: string): Kurus | undefined {
  const t = s.replace(/[*₺\s]|TL|TRY/gi, '');
  if (!/^\d{1,3}([.,]?\d{3})*([.,]\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return undefined;
  const sonVirgul = t.lastIndexOf(','), sonNokta = t.lastIndexOf('.');
  const ayirac = Math.max(sonVirgul, sonNokta);
  let tam = t, kesir = '';
  if (ayirac >= 0 && t.length - ayirac - 1 <= 2 && !(sonVirgul < 0 && t.length - ayirac - 1 === 3)) { tam = t.slice(0, ayirac); kesir = t.slice(ayirac + 1); }
  tam = tam.replace(/[.,]/g, '');
  if (!tam) return undefined;
  return BigInt(tam) * 100n + BigInt((kesir + '00').slice(0, 2));
}

const TARIH = /(?<![\d])([0-3]?\d)[./-]([01]?\d)[./-](20\d{2})(?!\d)/g;
function tarihOku(g: string, a: string, y: string): string | undefined {
  const gun = Number(g), ay = Number(a);
  if (gun < 1 || gun > 31 || ay < 1 || ay > 12) return undefined;
  return `${y}-${String(ay).padStart(2, '0')}-${String(gun).padStart(2, '0')}`;
}

// ───────────────────────── Metinden alanlar ─────────────────────────

/** OCR'ın % işaretini karıştırdığı karakterler */
/** OCR "%" işaretini çoğu zaman &, S, $, § ya da "96" diye okur. */
const YUZDE = '(?:96(?=\\d{1,2}\\b)|[%&S$§])?';
const GECERLI_ORAN = new Set([0n, 1n, 8n, 10n, 18n, 20n]);
const buyuk = (s: string) => s.toLocaleUpperCase('tr-TR');

/**
 * Fiş ya da fatura metninden alanları çıkarır. `ocrGuveni` (0-100) verilirse güven puanı onu geçmez.
 * Bulunamayan alan boş kalır; tutarlar tutmuyorsa güven düşer.
 */
export function metindenOku(metin: string, ocrGuveni = 100): OkunanBelge {
  const satirlar = metin.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const B = buyuk(metin);
  const tur: BelgeTuru = /Z\s*RAPORU/.test(B) ? 'z-raporu'
    : /F[İI]Ş\s*NO|TOPKDV|EK[ÜU]\s*NO|ÖKC/.test(B) ? 'perakende-fis'
    : /DEKONT/.test(B) ? 'dekont'
    : /FATURA/.test(B) ? 'alis-faturasi' : 'diger';

  // Satıcı VKN: "SAYIN"/"ALICI" bölümünden önceki ilk geçerli numara (V.D./VKN yanında olan öne alınır).
  const alici = B.search(/SAYIN|ALICI|MÜŞTERİ\s*(?:VKN|BİLGİ)/);
  const adaylar = [...metin.matchAll(/(?<!\d)(\d{10,11})(?!\d)/g)]
    .filter(m => vergiKimligi(m[1]!))
    .map(m => ({ no: m[1]!, yer: m.index!, etiketli: /V\.?\s*D\.?|VKN|VERG[İI]|TCKN|T\.C/.test(B.slice(Math.max(0, m.index! - 25), m.index!)) }));
  const saticiAday = adaylar.filter(a => alici < 0 || a.yer < alici);
  const vkn = (saticiAday.find(a => a.etiketli) ?? saticiAday[0] ?? adaylar.find(a => a.etiketli))?.no;

  // Tarih: "TARİH" yanında olan, yoksa ilk.
  const tarihler = [...metin.matchAll(TARIH)].map(m => ({ t: tarihOku(m[1]!, m[2]!, m[3]!), etiketli: /TAR[İI]H/.test(B.slice(Math.max(0, m.index! - 20), m.index!)) })).filter(x => x.t);
  const tarih = (tarihler.find(x => x.etiketli) ?? tarihler[0])?.t;

  // ETTN: OCR 1'i l/I, 0'ı O diye okuyabilir; yalnız UUID biçimindeki dizide düzeltilir.
  const ettn = /[0-9a-flIoO]{8}-[0-9a-flIoO]{4}-[0-9a-flIoO]{4}-[0-9a-flIoO]{4}-[0-9a-flIoO]{12}/.exec(metin)?.[0]?.replace(/[lI]/g, '1').replace(/[oO]/g, '0').toLowerCase();
  const gibNo = /(?<![A-Z0-9])([A-Z0-9]{3}20\d{11})(?![A-Z0-9])/.exec(B)?.[1];
  const fisNo = /F[İI]Ş\s*NO\s*[:.]?\s*(\d{1,8})/.exec(B)?.[1];
  const zNo = /Z\s*NO\s*[:.]?\s*(\d{1,6})/.exec(B)?.[1];
  const no = gibNo ?? (fisNo ? `${zNo ? `Z${zNo}-` : ''}F${fisNo}` : undefined);

  // Unvan: ilk satırlardan şirket ekini taşıyan, yoksa ilk satır.
  const ust = satirlar.slice(0, 6);
  const unvanSatiri = (ust.find(s => /LTD|A\.?\s?Ş|ŞT[İI]|T[İI]C|SAN\.|GIDA|MARKET/i.test(s)) ?? ust[0])?.replace(/[©®|]/g, '').trim();
  // Şirket ekinden sonrası (yan taraftaki karekod ya da logo gürültüsü) atılır.
  const unvan = unvanSatiri && (/^.*?(?:LTD\.?\s*ŞT[İI]\.?|A\.\s?Ş\.?|(?<![A-ZÇĞİÖŞÜ])ŞT[İI]\.?)/.exec(unvanSatiri)?.[0] ?? unvanSatiri);

  // Tutar satırları
  const tutarlar = (s: string) => [...s.matchAll(/\*?\s*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2}|\d+[.,]\d{2})(?!\d)/g)].map(m => tutarOku(m[1]!)).filter((x): x is Kurus => x !== undefined);
  const satirTutari = (re: RegExp): Kurus | undefined => {
    for (let i = 0; i < satirlar.length; i++) {
      const S = buyuk(satirlar[i]!);
      if (!re.test(S)) continue;
      const t = tutarlar(satirlar[i]!.slice(S.search(re))).at(-1) ?? (satirlar[i + 1] ? tutarlar(satirlar[i + 1]!)[0] : undefined);
      if (t !== undefined) return t;
    }
    return undefined;
  };
  const toplam = satirTutari(/ÖDENECEK\s*TUTAR|ODENECEK\s*TUTAR/) ?? satirTutari(/VERG[İI]LER\s*DAH[İI]L/) ?? satirTutari(/GENEL\s*TOPLAM/)
    ?? satirTutari(/(?<![A-ZÇĞİÖŞÜ])TOPLAM(?!\s*KDV)(?![A-Z])/) ?? 0n;
  const topKdv = satirTutari(/TOPKDV|TOPLAM\s*KDV|HESAPLANAN\s*KDV(?!\s*\()/);
  const tevkifat = satirTutari(/TEVK[İI]FAT/);

  // KDV grupları: "KDV %20 *18,33", "Hesaplanan KDV (%20) 18,33"; bir satırda birden çok olabilir.
  const gruplar = new Map<bigint, KdvGrubu>();
  const kdvRe = new RegExp(`KDV\\s*\\(?\\s*${YUZDE}\\s*(\\d{1,2})(?![.,]?\\d)\\s*\\)?\\s*[:=]?\\s*[—-]?\\s*\\*?\\s*(\\d{1,3}(?:[.,]\\d{3})*[.,]\\d{2}|\\d+[.,]\\d{2})`, 'g');
  // OCR bir satırı ikiye bölebilir ("KDV %20" / "*18,33"): tutarı olmayan KDV satırı sonraki satırla birleştirilir.
  const kdvSatirlari: string[] = [];
  for (let i = 0; i < satirlar.length; i++) {
    const S = buyuk(satirlar[i]!);
    if (/MATRAH|TEVK[İI]FAT|TOPKDV|TOPLAM/.test(S)) continue;
    const sonraki = satirlar[i + 1] ? buyuk(satirlar[i + 1]!) : '';
    kdvSatirlari.push(new RegExp(`KDV\\s*\\(?\\s*${YUZDE}\\s*\\d{1,2}\\s*\\)?\\s*[:=]?\\s*$`).test(S) && /^\s*\*?\s*\d/.test(sonraki) ? `${S} ${sonraki}` : S);
  }
  for (const S of kdvSatirlari) {
    for (const m of S.matchAll(kdvRe)) {
      const oran = BigInt(m[1]!), kdv = tutarOku(m[2]!);
      if (kdv === undefined || !GECERLI_ORAN.has(oran) || gruplar.has(oran)) continue;
      gruplar.set(oran, { oran, kdv, matrah: oran ? (kdv * 100n + oran / 2n) / oran : 0n });
    }
  }
  const kdvGruplari = [...gruplar.values()].sort((a, b) => Number(a.oran - b.oran));

  // Matrahlar KDV'den hesaplandığı için yuvarlama kayar; fark izin verilen yuvarlama içindeyse en düşük oranlı gruba.
  let tutarli = false;
  if (kdvGruplari.length && toplam) {
    const fark = toplam + (tevkifat ?? 0n) - kdvGruplari.reduce((a, x) => a + x.matrah + x.kdv, 0n);
    const tolerans = kdvGruplari.reduce((a, x) => a + (x.oran ? 50n / x.oran + 1n : 0n), 0n);
    const abs = fark < 0n ? -fark : fark;
    if (abs <= tolerans) { kdvGruplari[0]!.matrah += fark; tutarli = true; }
  }
  const kdvToplami = kdvGruplari.reduce((a, x) => a + x.kdv, 0n);
  const topKdvTutar = topKdv === undefined || topKdv === kdvToplami;

  let guven = 0;
  if (vkn) guven += 20;
  if (tarih) guven += 15;
  if (no) guven += 10;
  if (toplam) guven += 20;
  if (tutarli) guven += 30; else if (kdvGruplari.length) guven += 10;
  if (topKdvTutar && topKdv !== undefined) guven += 5;
  guven = Math.min(guven, 99, Math.max(0, Math.round(ocrGuveni)));

  // Ödeme şekli (yalnız perakende fiş): tutarı sıfırdan büyük KART ya da NAKİT satırı; ikisi de varsa (parçalı ödeme) boş kalır.
  let odeme: 'nakit' | 'kart' | undefined;
  if (tur === 'perakende-fis') {
    const odenen = (re: RegExp) => satirlar.some((x, i) => {
      const S = buyuk(x);
      if (!re.test(S)) return false;
      const t = tutarlar(x).at(-1) ?? (satirlar[i + 1] && !/\p{L}{3}/u.test(satirlar[i + 1]!) ? tutarlar(satirlar[i + 1]!)[0] : undefined);
      return t !== undefined && t > 0n;
    });
    const kart = odenen(/KRED[İI]\s*KART|BANKA\s*KART|K\.\s*KART|KART\s*[İI]LE|TEMASSIZ|(?<![A-ZÇĞİÖŞÜ])POS(?![A-Z])/);
    const nakit = odenen(/NAK[İI]T(?!\s*(?:D[ÖO]N|[ÜU]ST|PARA\s*[ÜU]ST))/);
    odeme = kart && !nakit ? 'kart' : nakit && !kart ? 'nakit' : undefined;
  }

  // Z raporu tahsilat dağılımı: "NAKİT *1.234,56", "KREDİ KARTI *2.000,00" (ilk tutarlı satır; ödeme sayısı/adet satırları atlanır).
  let zOdeme: { nakit?: Kurus; kart?: Kurus } | undefined;
  if (tur === 'z-raporu') {
    const tutarBul = (re: RegExp) => {
      for (const x of satirlar) {
        const S = buyuk(x);
        if (!re.test(S) || /ADET|SAYI|İPTAL|IPTAL|D[ÖO]N[ÜU]Ş|[İI]ADE/.test(S)) continue;
        const t = tutarlar(x).at(-1);
        if (t !== undefined) return t;
      }
      return undefined;
    };
    const nakit = tutarBul(/NAK[İI]T(?!\s*(?:D[ÖO]N|[ÜU]ST|PARA\s*[ÜU]ST))/);
    const kart = tutarBul(/KRED[İI]\s*KART|BANKA\s*KART|K\.\s*KART|(?<![A-ZÇĞİÖŞÜ])KART(?![A-Z])|(?<![A-ZÇĞİÖŞÜ])POS(?![A-Z])/);
    if (nakit !== undefined || kart !== undefined) zOdeme = { ...(nakit !== undefined ? { nakit } : {}), ...(kart !== undefined ? { kart } : {}) };
  }

  return {
    tur, kdvGruplari, toplam, guven, ...(odeme ? { odeme } : {}), ...(zOdeme ? { zOdeme } : {}),
    ...(vkn ? { vkn } : {}), ...(unvan ? { unvan } : {}), ...(no ? { no } : {}), ...(tarih ? { tarih } : {}), ...(ettn ? { ettn } : {}),
    ...(tevkifat ? { tevkifat } : {}),
  };
}

// ───────────────────────── Görüntü ─────────────────────────

interface Piksel { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

function goruntuCoz(veri: Uint8Array): Piksel | undefined {
  try {
    if (veri[0] === 0x89 && veri[1] === 0x50) { const p = PNG.sync.read(Buffer.from(veri)); return { width: p.width, height: p.height, data: p.data }; }
    if (veri[0] === 0xff && veri[1] === 0xd8) { const j = jpeg.decode(veri, { useTArray: true, maxMemoryUsageInMB: 512, maxResolutionInMP: 100 }); return { width: j.width, height: j.height, data: j.data }; }
  } catch { /* bozuk görüntü */ }
  return undefined;
}

/** Görüntüde karekod arar; GİB karekod JSON'u ise döndürür. */
function karekodBul(p: Piksel): string | undefined {
  const k = jsQR(new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.byteLength), p.width, p.height, { inversionAttempts: 'attemptBoth' });
  const m = k?.data?.trim();
  return m && m.startsWith('{') && /vkntckn/.test(m) ? m : undefined;
}

type TesseractIsci = { recognize(g: Buffer): Promise<{ data: { text: string; confidence: number } }>; terminate(): Promise<unknown> };
let isci: Promise<TesseractIsci> | undefined;

/** Türkçe OCR işçisi bir kez kurulur; eğitim verisi paketten okunur, internetten indirilmez. */
function ocrIscisi(): Promise<TesseractIsci> {
  if (!isci) {
    isci = (async () => {
      const { createWorker } = await modulAl<typeof import('tesseract.js')>('tesseract.js');
      // 4.0.0_best_int: yalnız LSTM (OEM 1) için tamsayılı "best" model, 2 MB; tam 4.0.0 paketi (8 MB) eski motoru da taşır.
      const tur = { langPath: join(dirname(modulYolu('@tesseract.js-data/tur/package.json')), '4.0.0_best_int') };
      return createWorker('tur', 1, { langPath: tur.langPath, gzip: true, cacheMethod: 'none' }) as unknown as Promise<TesseractIsci>;
    })();
    isci.catch(() => { isci = undefined; });
  }
  return isci;
}

/** Program kapanırken OCR işçisini kapatır. */
export async function okuyucuKapat() { const i = isci; isci = undefined; if (i) await (await i).terminate().catch(() => {}); }

async function ocr(goruntu: Buffer): Promise<{ metin: string; guven: number }> {
  const r = await (await ocrIscisi()).recognize(goruntu);
  return { metin: r.data.text, guven: r.data.confidence };
}

const pngYaz = (p: Piksel) => { const png = new PNG({ width: p.width, height: p.height }); png.data = Buffer.from(p.data.buffer, p.data.byteOffset, p.data.byteLength); return PNG.sync.write(png); };

async function goruntuOku(veri: Uint8Array, piksel?: Piksel): Promise<OkumaSonucu> {
  const p = piksel ?? goruntuCoz(veri);
  if (!p) return { uyarilar: ['Görüntü açılamadı (yalnız JPEG ve PNG)'] };
  const qr = karekodBul(p);
  if (qr) { try { const o = yapilandirilmisOku(qr); if (o) return { okunan: o, kaynak: 'karekod', uyarilar: [] }; } catch { /* karekod bozuk: OCR'a geç */ } }
  const { metin, guven } = await ocr(piksel ? pngYaz(p) : Buffer.from(veri));
  return { okunan: metindenOku(metin, guven), kaynak: 'ocr', metin, uyarilar: guven < 60 ? ['Görüntü net değil; daha aydınlık ve düz bir fotoğraf daha iyi okunur'] : [] };
}

// ───────────────────────── PDF ─────────────────────────

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjs: Promise<PdfJs> | undefined;
const pdfYukle = () => (pdfjs ??= (async () => {
  // pdf.js yüklenirken isteğe bağlı çizim modülü (@napi-rs/canvas) yoksa console.log'a uyarı yazar; motorun çıktısı
  // Tauri ile JSON satırlarıyla konuştuğu için bu sırada konsol susturulur (metin ve görsel çıkarmak için çizim gerekmez).
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    const m = await modulAl<PdfJs>('pdfjs-dist/legacy/build/pdf.mjs');
    m.GlobalWorkerOptions.workerSrc = pathToFileURL(modulYolu('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
    return m;
  } finally { console.log = log; console.warn = warn; }
})());

export interface PdfOgesi { x: number; y: number; g: number; s: string }

/**
 * PDF'in metin öğelerini konumlarıyla verir (sayfa sayfa; x soldan, y alttan, g genişlik, nokta biriminde).
 * Banka ekstresi gibi tablolu belgelerde sütunları bulmak için kullanılır. Şifreli ya da bozuk PDF'te hata fırlatır.
 */
export async function pdfMetinOgeleri(veri: Uint8Array, enCokSayfa = 200): Promise<PdfOgesi[][]> {
  const pdf = await pdfYukle();
  const gorev = pdf.getDocument({ data: new Uint8Array(veri), disableFontFace: true, useSystemFonts: false, verbosity: 0 } as Parameters<typeof pdf.getDocument>[0]);
  try {
    const doc = await gorev.promise, sayfalar: PdfOgesi[][] = [];
    for (let n = 1; n <= Math.min(doc.numPages, enCokSayfa); n++) {
      const ic = await (await doc.getPage(n)).getTextContent();
      sayfalar.push((ic.items as { str?: string; transform: number[]; width: number }[]).filter(it => it.str?.trim())
        .map(it => ({ x: it.transform[4]!, y: it.transform[5]!, g: it.width, s: it.str! })));
    }
    return sayfalar;
  } finally { await gorev.destroy(); }
}

/** PDF'in metin katmanını satırlara dizer ve sayfalardaki görselleri (RGBA) çıkarır. */
async function pdfAc(veri: Uint8Array): Promise<{ metin: string; gorseller: Piksel[] }> {
  const pdf = await pdfYukle();
  const gorev = pdf.getDocument({ data: new Uint8Array(veri), disableFontFace: true, useSystemFonts: false, verbosity: 0 } as Parameters<typeof pdf.getDocument>[0]);
  const doc = await gorev.promise;
  const satirlar: string[] = [], gorseller: Piksel[] = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
      const sayfa = await doc.getPage(n);
      const ic = await sayfa.getTextContent();
      const gruplar = new Map<number, { x: number; s: string }[]>();
      for (const it of ic.items as { str: string; transform: number[] }[]) {
        if (!it.str?.trim()) continue;
        const y = Math.round(it.transform[5]! / 3);
        (gruplar.get(y) ?? gruplar.set(y, []).get(y)!).push({ x: it.transform[4]!, s: it.str });
      }
      for (const y of [...gruplar.keys()].sort((a, b) => b - a)) satirlar.push(gruplar.get(y)!.sort((a, b) => a.x - b.x).map(p => p.s).join(' '));
      const ops = await sayfa.getOperatorList();
      for (let i = 0; i < ops.fnArray.length; i++) {
        if (ops.fnArray[i] !== pdf.OPS.paintImageXObject) continue;
        const ad = (ops.argsArray[i] as string[])[0]!;
        const g = await new Promise<{ width: number; height: number; data?: Uint8ClampedArray; kind?: number } | undefined>(ok => {
          try { sayfa.objs.get(ad, (x: unknown) => ok(x as never)); } catch { ok(undefined); }
          setTimeout(() => ok(undefined), 2000).unref?.();
        });
        if (g?.data && g.width * g.height >= 2500) gorseller.push(rgbaYap(g as Required<typeof g>));
      }
    }
  } finally { await gorev.destroy(); }
  return { metin: satirlar.join('\n'), gorseller };
}

/** pdf.js görüntü türleri: 1 gri 1 bit, 2 RGB 24 bit, 3 RGBA 32 bit */
function rgbaYap(g: { width: number; height: number; data: Uint8ClampedArray; kind: number }): Piksel {
  const n = g.width * g.height, d = new Uint8ClampedArray(n * 4);
  if (g.kind === 3) return { width: g.width, height: g.height, data: g.data };
  if (g.kind === 2) for (let i = 0; i < n; i++) { d[i * 4] = g.data[i * 3]!; d[i * 4 + 1] = g.data[i * 3 + 1]!; d[i * 4 + 2] = g.data[i * 3 + 2]!; d[i * 4 + 3] = 255; }
  else {
    const satir = Math.ceil(g.width / 8);
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
      const b = (g.data[y * satir + (x >> 3)]! >> (7 - (x & 7))) & 1, v = b ? 255 : 0, i = (y * g.width + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
  }
  return { width: g.width, height: g.height, data: d };
}

async function pdfOku(veri: Uint8Array): Promise<OkumaSonucu> {
  const { metin, gorseller } = await pdfAc(veri);
  for (const g of gorseller) {
    const qr = karekodBul(g);
    if (qr) { try { const o = yapilandirilmisOku(qr); if (o) return { okunan: o, kaynak: 'karekod', metin, uyarilar: [] }; } catch { /* devam */ } }
  }
  if (metin.replace(/\s/g, '').length >= 40) return { okunan: metindenOku(metin), kaynak: 'pdf-metin', metin, uyarilar: [] };
  const en = [...gorseller].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!en) return { uyarilar: ['PDF\'te okunacak metin ya da görsel yok'] };
  const s = await goruntuOku(new Uint8Array(), en);
  return { ...s, uyarilar: ['Taranmış PDF: metin görüntüden okundu', ...s.uyarilar] };
}

// ───────────────────────── Giriş ─────────────────────────

/**
 * Dosya içeriğinden belge okur: XML/JSON, PDF, JPEG, PNG. Hiçbir veri bilgisayar dışına gönderilmez.
 * Sonuç `belgeEkle(depo, { kanal, dosyaAdi, okunan })` ile kuyruğa verilir.
 */
export async function belgeDosyasiOku(veri: Uint8Array): Promise<OkumaSonucu> {
  if (veri.length > 25 * 1024 * 1024) return { uyarilar: ['Dosya 25 MB\'tan büyük'] };
  const bas = Buffer.from(veri.subarray(0, 512)).toString('utf8').replace(/^﻿/, '').trimStart();
  if (bas.startsWith('<') || bas.startsWith('{')) {
    try { const o = yapilandirilmisOku(Buffer.from(veri).toString('utf8').replace(/^﻿/, '')); if (o) return { okunan: o, kaynak: bas.startsWith('<') ? 'xml' : 'karekod', uyarilar: [] }; } catch (e) { return { uyarilar: [(e as Error).message] }; }
    return { uyarilar: ['Yapılandırılmış belge tanınmadı'] };
  }
  if (bas.startsWith('%PDF')) return pdfOku(veri);
  return goruntuOku(veri);
}

const YUKLEYEBILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);

/**
 * Yüklenen dosyayı okuyup onay kuyruğuna alır (hizmet: belge.okuma). Okunamasa da kuyruğa "okunamadı" olarak girer,
 * kullanıcı alanları elle doldurabilir. Deftere yazmak için ayrıca belgeOnayla gerekir.
 */
export async function belgeYukle(depo: TamDepo, g: { dosyaAdi: string; veri: Uint8Array; kanal?: Kanal; gonderen?: string }, kim: Kullanici, zaman = new Date()): Promise<{ belge: KuyrukBelgesi; kaynak?: OkumaKaynagi; uyarilar: string[] }> {
  if (!YUKLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü belge yükleyemez`);
  const s = await belgeDosyasiOku(g.veri);
  const belge = belgeEkle(depo, { kanal: g.kanal ?? 'yukleme', dosyaAdi: g.dosyaAdi, ...(g.gonderen ? { gonderen: g.gonderen } : {}), ...(s.okunan ? { okunan: s.okunan } : {}) }, zaman);
  if (s.uyarilar.length) { belge.uyarilar.push(...s.uyarilar); depo.kartYaz('kuyruk', belge.id, belge); }
  return { belge, ...(s.kaynak ? { kaynak: s.kaynak } : {}), uyarilar: s.uyarilar };
}
