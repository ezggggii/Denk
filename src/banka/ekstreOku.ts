import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { xlsxOku } from '../genel/xlsx.ts';
import { ibanBankaKodu, ibanDuzelt, ibanGecerli } from '../kartlar/kimlik.ts';
import { nakitHesapOku } from '../kartlar/nakit.ts';
import { pdfMetinOgeleri, type PdfOgesi } from '../belge/okuyucu.ts';
import { csvOku, ekstreYukle, hareketler, sadelestir, tarihOku, type YuklemeSonucu } from './hareket.ts';

/**
 * Banka ekstresi dosyası okuyucu (hizmet: banka.hareket; rakip karşılığı R4).
 *
 * Kabul edilen biçimler:
 *  - CSV ve Excel (.xlsx): internet şubesinden indirilen tablo. Başlık satırı ve sütunlar kendiliğinden bulunur.
 *  - PDF: metin katmanı olan ekstre. Sütunlar başlık satırındaki kelimelerin konumundan çıkarılır, çok satırlı
 *    açıklamalar birleştirilir, her sayfada başlık yeniden aranır. Taranmış (resim) PDF ekstre okunmaz.
 *  - MT940 (SWIFT): bankaların kurumsal müşterilere verdiği standart ekstre.
 *  - camt.053 (ISO 20022 XML): yeni nesil standart ekstre.
 * Hepsi aynı ara biçime çevrilir: [Tarih, Açıklama, Tutar (işaretli), Bakiye] ve hareket.ts'deki ekstreYukle'ye verilir.
 * Bakiye sütunu varsa her satır bir öncekiyle kontrol edilir (önceki bakiye + tutar = bakiye); tutmayan ekstre uyarı verir.
 * Banka, IBAN'daki EFT kodundan ya da metindeki addan tanınır; hesap kartındaki IBAN'la çelişirse yükleme durdurulur.
 * Belge bilgisayardan çıkmaz.
 */

export type EkstreBicimi = 'csv' | 'xlsx' | 'pdf' | 'mt940' | 'camt053';

export interface OkunanHareket { tarih: string; aciklama: string; tutar: Kurus; bakiye?: Kurus }

export interface OkunanEkstre {
  bicim: EkstreBicimi;
  banka?: string;
  iban?: string;
  /** Dosyada geçen bütün geçerli IBAN'lar (açıklamalardaki karşı taraf IBAN'ları dahil) */
  ibanlar?: string[];
  paraBirimi?: string;
  hareketler: OkunanHareket[];
  acilisBakiyesi?: Kurus;
  kapanisBakiyesi?: Kurus;
  /** Bakiye sütunu (ya da açılış/kapanış) varsa her satır tuttu mu */
  bakiyeTutarli?: boolean;
  /** Okunamayan satırlar ve dikkat edilecekler; hiçbir satır sessizce atlanmaz */
  uyarilar: string[];
}

// ───────────────────────── Banka tanıma ─────────────────────────

/** TCMB FAST/EFT katılımcı kodları (kaynak: tcmb-fast-katilimcilar, 09.12.2026). IBAN'da 5 hane: başına 0 eklenir. */
export const BANKA_KODLARI: Readonly<Record<string, string>> = {
  '00010': 'Ziraat Bankası', '00012': 'Halkbank', '00015': 'VakıfBank', '00032': 'TEB', '00046': 'Akbank', '00059': 'Şekerbank',
  '00060': 'Türk Ticaret Bankası', '00062': 'Garanti BBVA', '00064': 'İş Bankası', '00067': 'Yapı Kredi', '00099': 'ING', '00103': 'Fibabanka',
  '00109': 'ICBC Turkey', '00111': 'QNB', '00123': 'HSBC', '00124': 'Alternatifbank', '00125': 'Burgan Bank', '00134': 'DenizBank',
  '00135': 'Anadolubank', '00146': 'Odeabank', '00157': 'Enpara', '00158': 'Colendi Bank', '00159': 'Fups Bank', '00160': 'Ziraat Dinamik Banka',
  '00203': 'Albaraka Türk', '00205': 'Kuveyt Türk', '00206': 'Türkiye Finans', '00209': 'Ziraat Katılım', '00210': 'Vakıf Katılım',
  '00211': 'Emlak Katılım', '00212': 'Hayat Finans', '00213': 'T.O.M. Katılım', '00214': 'Dünya Katılım', '00807': 'PTT',
};

/** Metinde geçen banka adları (sadeleştirilmiş). Uzun ad önce denenir (ziraat katilim > ziraat). */
const BANKA_ADLARI: [RegExp, string][] = [
  [/ziraat katilim/, 'Ziraat Katılım'], [/vakif katilim/, 'Vakıf Katılım'], [/emlak katilim/, 'Emlak Katılım'], [/ziraat/, 'Ziraat Bankası'],
  [/halk ?bank/, 'Halkbank'], [/vakif ?bank|vakiflar bankasi/, 'VakıfBank'], [/turk ekonomi bankasi|\bteb\b/, 'TEB'], [/akbank/, 'Akbank'],
  [/sekerbank/, 'Şekerbank'], [/garanti/, 'Garanti BBVA'], [/is bankasi|isbank/, 'İş Bankası'], [/yapi ?kredi|yapi ve kredi/, 'Yapı Kredi'],
  [/\bing bank|\bing\b/, 'ING'], [/fibabanka/, 'Fibabanka'], [/\bqnb\b|finansbank/, 'QNB'], [/enpara/, 'Enpara'], [/hsbc/, 'HSBC'],
  [/denizbank/, 'DenizBank'], [/odea ?bank/, 'Odeabank'], [/albaraka/, 'Albaraka Türk'], [/kuveyt turk/, 'Kuveyt Türk'],
  [/turkiye finans/, 'Türkiye Finans'], [/anadolubank/, 'Anadolubank'], [/alternatif ?bank/, 'Alternatifbank'], [/burgan/, 'Burgan Bank'],
];

const IBAN_RE = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/g;
const ibanlarBul = (m: string) => [...new Set([...m.matchAll(IBAN_RE)].map(x => x[0]).filter(ibanGecerli).map(ibanDuzelt))];

/**
 * Banka ve hesap IBAN'ı. `ust`: başlık satırının üstü (hesap bilgisi); hesap IBAN'ı yalnız oradan alınır, çünkü hareket
 * açıklamalarında karşı tarafın IBAN'ı geçer. `genis`: banka adını ve dosyadaki bütün IBAN'ları bulmak için.
 */
function bankaTani(ust: string, genis = ''): { banka?: string; iban?: string; ibanlar?: string[] } {
  const iban = ibanlarBul(ust)[0];
  const ibanlar = ibanlarBul(`${ust}\n${genis}`);
  const metin = `${ust}\n${genis}`;
  const koddan = iban ? BANKA_KODLARI[ibanBankaKodu(iban) ?? ''] : undefined;
  const sade = sadelestir(metin.slice(0, 5000));
  const addan = BANKA_ADLARI.find(([re]) => re.test(sade))?.[1];
  const banka = koddan ?? addan;
  return { ...(banka ? { banka } : {}), ...(iban ? { iban } : {}), ...(ibanlar.length ? { ibanlar } : {}) };
}

// ───────────────────────── Tutar ve sütunlar ─────────────────────────

/**
 * Banka tutarlarını kuruşa çevirir: "1.234,56", "1,234.56", "1234.56", "-1.234,56", "1.234,56-", "1.234,56 TL",
 * "(1.234,56)", "1.234,56 B" (borç: eksi) / "1.234,56 A" (alacak: artı). Okunamazsa undefined.
 */
export function bankaTutari(ham: string): Kurus | undefined {
  let s = ham.replace(/\s+/g, ' ').trim().replace(/\s*(TL|TRY|₺|USD|EUR|GBP)$/i, '').replace(/^(TL|TRY|₺)\s*/i, '');
  let eksi = false;
  const ek = /\s*\(?([BA])\)?$/i.exec(s);
  if (ek && /\d/.test(s.slice(0, ek.index))) { eksi = ek[1]!.toUpperCase() === 'B'; s = s.slice(0, ek.index); }
  if (/^\(.*\)$/.test(s)) { eksi = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { eksi = !eksi; s = s.slice(0, -1); }
  if (s.startsWith('-')) { eksi = !eksi; s = s.slice(1); }
  else if (s.startsWith('+')) s = s.slice(1);
  s = s.replace(/[\s']/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return undefined;
  const sonNokta = s.lastIndexOf('.'), sonVirgul = s.lastIndexOf(',');
  let tam: string, kesir = '';
  if (sonNokta >= 0 && sonVirgul >= 0) {
    const ond = Math.max(sonNokta, sonVirgul), bin = ond === sonNokta ? ',' : '.';
    tam = s.slice(0, ond).split(bin).join(''); kesir = s.slice(ond + 1);
    if (/[.,]/.test(tam)) return undefined;
  } else if (sonNokta >= 0 || sonVirgul >= 0) {
    const ay = sonNokta >= 0 ? '.' : ',', parca = s.split(ay);
    // Tek ayırıcı ve ardından 1-2 hane: ondalık. Aksi halde (1.234 ya da 1.234.567) binlik.
    if (parca.length === 2 && parca[1]!.length <= 2) { tam = parca[0]!; kesir = parca[1]!; }
    else if (parca.slice(1).every(p => p.length === 3)) tam = parca.join('');
    else return undefined;
  } else tam = s;
  if (!/^\d+$/.test(tam) || !/^\d{0,2}$/.test(kesir)) return undefined;
  const k = BigInt(tam) * 100n + BigInt((kesir + '00').slice(0, 2));
  return eksi ? -k : k;
}

/** Tarih: 31.12.2026, 31/12/2026, 31-12-2026, 2026-12-31, saatli biçimler. */
export function bankaTarihi(ham: string): string | undefined {
  const s = ham.trim();
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(s);
  try {
    if (m) return tarihOku(`${m[1]!.padStart(2, '0')}.${m[2]!.padStart(2, '0')}.${m[3]}`);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return tarihOku(s.slice(0, 10));
  } catch { /* geçersiz tarih */ }
  return undefined;
}

type Alan = 'tarih' | 'valor' | 'aciklama' | 'tutar' | 'giris' | 'cikis' | 'bakiye';
/** Başlık adları (sadeleştirilmiş, tam eşleşme). Bankaların Türkçe ve İngilizce ekstrelerinde görülen adlar. */
const BASLIKLAR: Record<Alan, string[]> = {
  tarih: ['tarih', 'islem tarihi', 'islem tarih', 'tarih saat', 'islem tarihi saati', 'tarih ve saat', 'kayit tarihi', 'date', 'transaction date', 'posting date'],
  valor: ['valor', 'valor tarihi', 'valoer', 'value date'],
  aciklama: ['aciklama', 'aciklamalar', 'islem aciklamasi', 'islem aciklama', 'aciklama detay', 'detay', 'islem detayi', 'description', 'narrative', 'islem', 'islem adi'],
  tutar: ['tutar', 'islem tutari', 'tutar tl', 'tutar try', 'miktar', 'amount', 'tutari'],
  giris: ['alacak', 'alacak tutari', 'giren', 'gelen', 'yatan', 'para girisi', 'giris', 'credit'],
  cikis: ['borc', 'borc tutari', 'cikan', 'giden', 'cekilen', 'para cikisi', 'cikis', 'debit'],
  bakiye: ['bakiye', 'kalan bakiye', 'bakiye tl', 'bakiye try', 'hesap bakiyesi', 'islem sonrasi bakiye', 'balance', 'guncel bakiye'],
};
const alanBul = (h: string): Alan | undefined => {
  const s = sadelestir(h);
  return (Object.keys(BASLIKLAR) as Alan[]).find(a => BASLIKLAR[a].includes(s));
};

type Sutunlar = Partial<Record<Alan, number>>;
/** Başlık satırından sütunları çıkarır; tarih ve tutar (ya da giriş+çıkış) yoksa undefined. */
function sutunlarCikar(baslik: string[]): Sutunlar | undefined {
  const s: Sutunlar = {};
  baslik.forEach((h, i) => { const a = alanBul(h); if (a && s[a] === undefined) s[a] = i; });
  if (s.tarih === undefined && s.valor !== undefined) s.tarih = s.valor;
  if (s.tarih === undefined || (s.tutar === undefined && (s.giris === undefined || s.cikis === undefined))) return undefined;
  return s;
}

/** Tablodan hareketleri çıkarır (CSV, Excel ve PDF ortak). Başlık ilk 30 satırda aranır; başlık tekrar ederse atlanır. */
/** Toplam, devir ve sayfa dipnotu satırları (sadeleştirilmiş metnin başı). */
const DIPNOT = /^(genel |ara |sayfa |donem )?toplam|^devreden|^devir|^nakli yekun|^donem (sonu|basi)|^sayfa \d|^\d+ ?\/ ?\d+$/;

function tablodanHareketler(tablo: string[][], uyarilar: string[], bicim: EkstreBicimi): { hareketler: OkunanHareket[]; ozet: string } {
  const bi = tablo.slice(0, 30).findIndex(r => sutunlarCikar(r));
  if (bi < 0) throw new DefterHatasi('EKSTRE', 'Ekstrede tarih ve tutar sütunları bulunamadı; başlık satırı "Tarih, Açıklama, Tutar, Bakiye" ya da "Borç, Alacak" içermeli');
  const s = sutunlarCikar(tablo[bi]!)!;
  const hareketler: OkunanHareket[] = [];
  for (let i = bi + 1; i < tablo.length; i++) {
    const r = tablo[i]!;
    if (sutunlarCikar(r)) continue;
    const tarih = bankaTarihi(r[s.tarih!] ?? '');
    const aciklama = (s.aciklama !== undefined ? r[s.aciklama] ?? '' : '').replace(/\s+/g, ' ').trim();
    if (!tarih) {
      // Tarihsiz satır: açıklamanın devamı ya da toplam/dipnot. Tutar taşıyorsa uyarıyla atlanır.
      const dolu = r.filter(x => x?.trim());
      if (!dolu.length) continue;
      const tutarli = [s.tutar, s.giris, s.cikis].some(k => k !== undefined && bankaTutari(r[k] ?? '') !== undefined);
      if (DIPNOT.test(sadelestir(dolu.join(' ')))) continue;
      if (!tutarli && aciklama && hareketler.length && dolu.length === 1 && bicim !== 'pdf') hareketler.at(-1)!.aciklama += ` ${aciklama}`;
      else if (!tutarli && dolu.length) uyarilar.push(`Satır ${i + 1} hareket değil, atlandı: ${dolu.join(' | ').slice(0, 80)}`);
      else if (tutarli) uyarilar.push(`Satır ${i + 1} tarihsiz, atlandı: ${dolu.join(' | ').slice(0, 80)}`);
      continue;
    }
    let tutar: Kurus | undefined;
    if (s.tutar !== undefined) tutar = bankaTutari(r[s.tutar] ?? '');
    else {
      const g = bankaTutari(r[s.giris!] ?? '') ?? 0n, c = bankaTutari(r[s.cikis!] ?? '') ?? 0n;
      // Bazı bankalar borç sütununa eksi işaretli yazar; yön sütundan gelir.
      const ga = g < 0n ? -g : g, ca = c < 0n ? -c : c;
      tutar = ga && ca ? undefined : ga - ca;
    }
    if (!tutar) { uyarilar.push(`Satır ${i + 1}: tutar okunamadı (${tarih} ${aciklama.slice(0, 40)})`); continue; }
    const bakiye = s.bakiye !== undefined ? bankaTutari(r[s.bakiye] ?? '') : undefined;
    hareketler.push({ tarih, aciklama, tutar, ...(bakiye !== undefined ? { bakiye } : {}) });
  }
  return { hareketler, ozet: tablo.slice(0, bi).map(r => r.join(' ')).join('\n') };
}

/**
 * Bakiye zinciri: önceki bakiye + tutar = bakiye. Ekstre eskiden yeniye ya da yeniden eskiye sıralı olabilir; ikisi de
 * denenir, yeniden eskiye ise sıra çevrilir. Bakiye sütunu yoksa açılış/kapanış toplamla karşılaştırılır.
 */
function bakiyeKontrol(e: OkunanEkstre): void {
  const h = e.hareketler;
  const zincir = (l: OkunanHareket[]) => l.every((x, i) => i === 0 || x.bakiye === undefined || l[i - 1]!.bakiye === undefined || l[i - 1]!.bakiye! + x.tutar === x.bakiye);
  const bakiyeli = h.filter(x => x.bakiye !== undefined).length;
  if (bakiyeli >= 2) {
    if (zincir(h)) e.bakiyeTutarli = true;
    else if (zincir([...h].reverse())) { h.reverse(); e.bakiyeTutarli = true; e.uyarilar.push('Ekstre yeniden eskiye sıralıydı; eskiden yeniye çevrildi'); }
    else {
      e.bakiyeTutarli = false;
      const ters = h.map(x => ({ ...x, tutar: -x.tutar }));
      if (zincir(ters) || zincir([...ters].reverse())) e.uyarilar.push('Bakiyeler tutarların ters işaretiyle tutuyor: borç ve alacak sütunları karışmış olabilir, yüklemeden önce kontrol edin');
      else {
        const i = h.findIndex((x, j) => j > 0 && x.bakiye !== undefined && h[j - 1]!.bakiye !== undefined && h[j - 1]!.bakiye! + x.tutar !== x.bakiye);
        e.uyarilar.push(`Bakiye zinciri ${i + 1}. harekette tutmuyor (${h[i]?.tarih}); eksik ya da yanlış okunmuş satır olabilir`);
      }
    }
    if (e.acilisBakiyesi === undefined && h[0]?.bakiye !== undefined && e.bakiyeTutarli) e.acilisBakiyesi = h[0].bakiye - h[0].tutar;
    if (e.kapanisBakiyesi === undefined && e.bakiyeTutarli) e.kapanisBakiyesi = h.at(-1)!.bakiye;
  } else if (e.acilisBakiyesi !== undefined && e.kapanisBakiyesi !== undefined) {
    e.bakiyeTutarli = e.acilisBakiyesi + h.reduce((a, x) => a + x.tutar, 0n) === e.kapanisBakiyesi;
    if (!e.bakiyeTutarli) e.uyarilar.push('Açılış bakiyesi + hareketler kapanış bakiyesini tutmuyor');
    else if (!bakiyeli) {
      // MT940/camt.053 satır bakiyesi vermez; tutarlıysa yürüyen bakiye yazılır. Böylece aynı dönemin PDF ya da Excel
      // ekstresi ayrıca yüklenirse hareketler (tarih + tutar + bakiye) eşleşir ve iki kez girmez.
      let b = e.acilisBakiyesi;
      for (const x of h) x.bakiye = b += x.tutar;
    }
  }
}

// ───────────────────────── PDF ─────────────────────────

/** Aynı satırdaki (y farkı ≤ 2,5 nk) öğeleri soldan sağa gruplar; birbirine yakın öğeler (boşluk < 4 nk) tek hücre olur. */
function pdfSatirlari(ogeler: PdfOgesi[]): { y: number; hucreler: { x: number; son: number; s: string }[] }[] {
  const sirali = [...ogeler].sort((a, b) => b.y - a.y || a.x - b.x);
  const satirlar: { y: number; o: PdfOgesi[] }[] = [];
  for (const o of sirali) {
    const s = satirlar.at(-1);
    if (s && Math.abs(s.y - o.y) <= 2.5) s.o.push(o); else satirlar.push({ y: o.y, o: [o] });
  }
  return satirlar.map(({ y, o }) => {
    const hucreler: { x: number; son: number; s: string }[] = [];
    for (const it of o.sort((a, b) => a.x - b.x)) {
      const h = hucreler.at(-1);
      if (h && it.x - h.son < 4) { h.s += (it.x - h.son > 1 ? ' ' : '') + it.s; h.son = it.x + it.g; }
      else hucreler.push({ x: it.x, son: it.x + it.g, s: it.s });
    }
    return { y, hucreler: hucreler.map(h => ({ ...h, s: h.s.replace(/\s+/g, ' ').trim() })) };
  });
}

/**
 * PDF'te uzun açıklama birkaç satıra kayar; tarih ve tutar hücresi dikeyde ortalıysa açıklamanın ilk satırı tarihli
 * satırın ÜSTÜNDE kalır. Yalnız açıklama taşıyan satır dikeyde en yakın tarihli satıra (aynı hizada ya da altta/üstte)
 * eklenir; tarihli satırlar arası olağan aralıktan uzaktaki satırlar (dipnot, sayfa toplamı) eklenmez, ayrı kalır.
 */
function devamlariBirlestir(satirlar: { y: number; satir: string[] }[], baslik: string[]): string[][] {
  const s = sutunlarCikar(baslik)!;
  const tarihli = satirlar.filter(r => bankaTarihi(r.satir[s.tarih!] ?? ''));
  const aralik = tarihli.slice(1).map((r, i) => tarihli[i]!.y - r.y).filter(x => x > 0).sort((a, b) => a - b);
  const olagan = aralik[Math.floor(aralik.length / 2)] ?? 14;
  const sonuc = new Map(tarihli.map(r => [r, [...r.satir]]));
  const once = new Map<typeof satirlar[number], string[]>();
  const kalan: { y: number; satir: string[] }[] = [];
  for (const r of satirlar) {
    if (sonuc.has(r)) continue;
    const dolu = r.satir.map((x, i) => [x, i] as const).filter(([x]) => x.trim());
    if (s.aciklama === undefined || dolu.length !== 1 || dolu[0]![1] !== s.aciklama) { kalan.push(r); continue; }
    const en = tarihli.reduce<typeof tarihli[number] | undefined>((a, t) => (!a || Math.abs(t.y - r.y) < Math.abs(a.y - r.y) ? t : a), undefined);
    if (!en || Math.abs(en.y - r.y) > olagan * 0.9) { kalan.push(r); continue; }
    if (r.y > en.y) once.set(en, [...(once.get(en) ?? []), dolu[0]![0]]); // üstteki satır açıklamanın başıdır
    else { const h = sonuc.get(en)!; h[s.aciklama] = `${h[s.aciklama]} ${dolu[0]![0]}`.trim(); }
  }
  for (const [t, parca] of once) { const h = sonuc.get(t)!; h[s.aciklama!] = `${parca.join(' ')} ${h[s.aciklama!]}`.trim(); }
  // Sıra korunur: kalan satırlar yerinde durur (tablodanHareketler toplam/dipnot satırlarını ayıklar).
  return satirlar.filter(r => sonuc.has(r) || kalan.includes(r)).map(r => sonuc.get(r) ?? r.satir);
}

/**
 * PDF ekstreyi tabloya çevirir. Her sayfada başlık satırı aranır; hücreler başlık sütunlarına yatay örtüşmeyle
 * (yoksa en yakın merkezle) atanır. Sayılar sağa, metinler sola yaslı olabildiği için örtüşme önce denenir.
 */
async function pdfTablosu(veri: Uint8Array): Promise<{ tablo: string[][]; ust: string; genis: string }> {
  const sayfalar = await pdfMetinOgeleri(veri);
  const tablo: string[][] = [];
  let ust = '', genis = '', baslik: { x: number; son: number }[] | undefined, baslikMetni: string[] | undefined;
  for (const sayfa of sayfalar) {
    const satirlar = pdfSatirlari(sayfa);
    const sayfaSatirlari: { y: number; satir: string[] }[] = [];
    let ustSayisi = 0, genisSayfa = '';
    for (const s of satirlar) {
      const adlar = s.hucreler.map(h => h.s);
      // Başlık satırı bulunana kadarki (en çok 25) satır hesap bilgisidir; hareket satırları buraya girmez.
      if (!baslik && !sutunlarCikar(adlar) && ustSayisi++ < 25) ust += adlar.join(' ') + '\n';
      if (baslik) genisSayfa += adlar.join(' ') + '\n';
      if (sutunlarCikar(adlar)) {
        baslik = s.hucreler.map((h, i, l) => ({ x: i === 0 ? -Infinity : (l[i - 1]!.son + h.x) / 2, son: i === l.length - 1 ? Infinity : (h.son + l[i + 1]!.x) / 2 }));
        baslikMetni = adlar;
        tablo.push(...devamlariBirlestir(sayfaSatirlari.splice(0), baslikMetni), adlar);
        continue;
      }
      if (!baslik) continue;
      const satir = baslik.map(() => '');
      for (const h of s.hucreler) {
        const orta = (h.x + h.son) / 2;
        const i = baslik.findIndex(b => orta >= b.x && orta < b.son);
        if (i >= 0) satir[i] = satir[i] ? `${satir[i]} ${h.s}` : h.s;
      }
      sayfaSatirlari.push({ y: s.y, satir });
    }
    if (baslikMetni) tablo.push(...devamlariBirlestir(sayfaSatirlari, baslikMetni));
    if (genis.length < 5000) genis += genisSayfa;
  }
  if (!baslikMetni) {
    const metin = sayfalar.flat().length;
    throw new DefterHatasi('EKSTRE', metin ? 'PDF ekstrede sütun başlıkları bulunamadı; bankanın Excel ya da CSV çıktısını deneyin' : 'PDF\'te metin yok (taranmış belge); bankanın internet şubesinden PDF, Excel ya da CSV ekstre indirin');
  }
  return { tablo, ust, genis: genis.slice(0, 5000) };
}

// ───────────────────────── MT940 ve camt.053 ─────────────────────────

/** SWIFT MT940. :61: satırı YYAAGG[AAGG](C|D|RC|RD)[para kodu harfi]tutar(virgül ondalık)... ; :86: açıklama. */
export function mt940Oku(metin: string): Omit<OkunanEkstre, 'bicim' | 'uyarilar'> & { uyarilar: string[] } {
  const uyarilar: string[] = [];
  const alanlar: { etiket: string; deger: string }[] = [];
  for (const satir of metin.replace(/\r/g, '').split('\n')) {
    const m = /^:(\d{2}[A-Z]?):(.*)$/.exec(satir);
    if (m) alanlar.push({ etiket: m[1]!, deger: m[2]! });
    else if (alanlar.length && satir.trim() && !/^-\}?$|^\{/.test(satir.trim())) alanlar.at(-1)!.deger += `\n${satir}`;
  }
  const bakiye = (d: string) => { const m = /^([CD])(\d{6})([A-Z]{3})([\d,]+)/.exec(d.trim()); if (!m) return undefined; const k = bankaTutari(m[4]!.replace(/,$/, ',00'))!; return { k: m[1] === 'D' ? -k : k, para: m[3]! }; };
  const hareketler: OkunanHareket[] = [];
  let acilis: Kurus | undefined, kapanis: Kurus | undefined, para: string | undefined, hesap: string | undefined;
  for (const a of alanlar) {
    if (a.etiket === '25') hesap = a.deger.trim();
    else if (a.etiket === '60F' || a.etiket === '60M') { const b = bakiye(a.deger); if (b && acilis === undefined) { acilis = b.k; para = b.para; } }
    else if (a.etiket === '62F' || a.etiket === '62M') { const b = bakiye(a.deger); if (b) kapanis = b.k; }
    else if (a.etiket === '61') {
      const m = /^(\d{2})(\d{2})(\d{2})(\d{4})?(R?[CD])([A-Z])?([\d,]+)/.exec(a.deger.trim());
      if (!m) { uyarilar.push(`MT940 hareket satırı okunamadı: ${a.deger.slice(0, 40)}`); continue; }
      const k = bankaTutari(m[7]!.endsWith(',') ? `${m[7]}00` : m[7]!);
      if (k === undefined) { uyarilar.push(`MT940 tutarı okunamadı: ${m[7]}`); continue; }
      // C alacak (giriş), D borç (çıkış); RC/RD iptal: C'nin iptali çıkış, D'nin iptali giriş.
      const giris = m[5] === 'C' || m[5] === 'RD';
      const ek = a.deger.split('\n').slice(1).join(' ').trim();
      // İlk tarih valör, isteğe bağlı AAGG kayıt (işlem) tarihi. Defter ve diğer biçimler (camt BookgDt, PDF, Excel) kayıt
      // tarihini kullanır. Kayıt tarihinin yılı valörden çıkarılır: Aralık sonu kaydın Ocak valörü olabilir (ve tersi).
      let tarih = `20${m[1]}-${m[2]}-${m[3]}`;
      if (m[4]) {
        let yil = 2000 + Number(m[1]);
        const kayitAy = Number(m[4].slice(0, 2)), valorAy = Number(m[2]);
        if (kayitAy - valorAy > 6) yil--; else if (valorAy - kayitAy > 6) yil++;
        tarih = `${yil}-${m[4].slice(0, 2)}-${m[4].slice(2)}`;
      }
      hareketler.push({ tarih, aciklama: ek, tutar: giris ? k : -k });
    } else if (a.etiket === '86' && hareketler.length) {
      const h = hareketler.at(-1)!;
      // Yapılandırılmış alt alanlar (?20, ?32...) düz metne çevrilir.
      const d = a.deger.replace(/\n/g, '').replace(/\?\d{2}/g, ' ').replace(/\s+/g, ' ').trim();
      h.aciklama = [d, h.aciklama].filter(Boolean).join(' · ');
    }
  }
  const { banka, iban } = bankaTani(hesap ?? '');
  return { ...(banka ? { banka } : {}), ...(iban ? { iban } : {}), ...(para ? { paraBirimi: para } : {}), hareketler, ...(acilis !== undefined ? { acilisBakiyesi: acilis } : {}), ...(kapanis !== undefined ? { kapanisBakiyesi: kapanis } : {}), uyarilar };
}

/**
 * camt.053 tutarı: XML şeması gereği her zaman nokta ondalıklı ve binlik ayırıcısız ("1500.000" bin beş yüzdür).
 * bankaTutari biçimi tahmin ettiğinden burada kullanılmaz. Kuruştan sonraki haneler yarım yukarı yuvarlanır.
 */
export function camtTutari(ham: string): Kurus | undefined {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(ham.trim());
  if (!m) return undefined;
  const kesir = m[2] ?? '';
  let k = BigInt(m[1]!) * 100n + BigInt((kesir + '00').slice(0, 2));
  if (kesir.length > 2 && Number(kesir[2]) >= 5) k += 1n;
  return k;
}

/** ISO 20022 camt.053: Ntry (Amt, CdtDbtInd, BookgDt, açıklama alanları) ve Bal (OPBD/CLBD). */
export function camt053Oku(xml: string): Omit<OkunanEkstre, 'bicim' | 'uyarilar'> & { uyarilar: string[] } {
  const x = xml.replace(/<(\/?)[A-Za-z0-9]+:/g, '<$1'); // ad alanı önekleri atılır
  const ic = (s: string, et: string) => new RegExp(`<${et}(?:\\s[^>]*)?>([\\s\\S]*?)</${et}>`).exec(s)?.[1]?.trim();
  const tutar = (s: string) => { const a = ic(s, 'Amt'); if (!a) return undefined; const k = camtTutari(a); const yon = ic(s, 'CdtDbtInd'); return k === undefined ? undefined : yon === 'DBIT' ? -k : k; };
  const uyarilar: string[] = [];
  let acilis: Kurus | undefined, kapanis: Kurus | undefined;
  for (const b of x.matchAll(/<Bal>([\s\S]*?)<\/Bal>/g)) {
    const kod = ic(ic(b[1]!, 'Tp') ?? '', 'Cd');
    if (kod === 'OPBD' || kod === 'PRCD') acilis ??= tutar(b[1]!);
    if (kod === 'CLBD') kapanis = tutar(b[1]!);
  }
  const hareketler: OkunanHareket[] = [];
  for (const n of x.matchAll(/<Ntry>([\s\S]*?)<\/Ntry>/g)) {
    const e = n[1]!, k = tutar(e.replace(/<NtryDtls>[\s\S]*$/, ''));
    const t = ic(ic(e, 'BookgDt') ?? '', 'Dt') ?? ic(ic(e, 'BookgDt') ?? '', 'DtTm')?.slice(0, 10) ?? ic(ic(e, 'ValDt') ?? '', 'Dt');
    if (k === undefined || !t) { uyarilar.push('camt.053 kaydı okunamadı'); continue; }
    if (ic(e, 'RvslInd') === 'true') uyarilar.push(`${t} tarihli ${tlYaz(k)} tutarlı kayıt iptal (ters) kaydıdır`);
    const parcalar = [...e.matchAll(/<(?:Ustrd|AddtlNtryInf|AddtlTxInf)>([\s\S]*?)<\/(?:Ustrd|AddtlNtryInf|AddtlTxInf)>/g)].map(m => m[1]!.trim());
    const karsi = ic(ic(e, k > 0n ? 'Dbtr' : 'Cdtr') ?? '', 'Nm');
    hareketler.push({ tarih: t.slice(0, 10), aciklama: [karsi, ...new Set(parcalar)].filter(Boolean).join(' · '), tutar: k });
  }
  const ibanXml = ic(ic(ic(x, 'Acct') ?? '', 'Id') ?? '', 'IBAN');
  const { banka, iban } = bankaTani(ibanXml ?? '');
  const para = /<Acct>[\s\S]*?<Ccy>([A-Z]{3})<\/Ccy>/.exec(x)?.[1] ?? /<Amt\s+Ccy="([A-Z]{3})"/.exec(x)?.[1];
  return { ...(banka ? { banka } : {}), ...(iban ? { iban } : {}), ...(para ? { paraBirimi: para } : {}), hareketler, ...(acilis !== undefined ? { acilisBakiyesi: acilis } : {}), ...(kapanis !== undefined ? { kapanisBakiyesi: kapanis } : {}), uyarilar };
}

// ───────────────────────── Giriş ─────────────────────────

/** Türkçe karakterli eski CSV'ler Windows-1254 olabilir: UTF-8 değilse 1254 diye çözülür. */
function metinCoz(veri: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(veri).replace(/^﻿/, ''); } catch { return new TextDecoder('windows-1254').decode(veri); }
}

/** Ekstre dosyasını biçimini kendisi tanıyarak okur. */
export async function ekstreDosyasiOku(veri: Uint8Array, dosyaAdi = ''): Promise<OkunanEkstre> {
  if (veri.length > 50 * 1024 * 1024) throw new DefterHatasi('EKSTRE', 'Ekstre dosyası 50 MB\'tan büyük');
  const b = Buffer.from(veri.buffer, veri.byteOffset, veri.byteLength);
  const bas = b.subarray(0, 8);
  const uyarilar: string[] = [];
  let e: OkunanEkstre;
  if (bas.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])) || /\.xls$/i.test(dosyaAdi)) {
    throw new DefterHatasi('EKSTRE', 'Eski Excel (.xls) biçimi okunmuyor; dosyayı Excel\'de açıp .xlsx ya da CSV olarak kaydedin');
  } else if (bas.subarray(0, 4).equals(Buffer.from('PK\u0003\u0004', 'latin1'))) {
    let tablo: string[][];
    try { tablo = xlsxOku(veri); } catch (x) { throw new DefterHatasi('EKSTRE', `Excel dosyası okunamadı: ${(x as Error).message}`); }
    const t = tablodanHareketler(tablo, uyarilar, 'xlsx');
    e = { bicim: 'xlsx', ...bankaTani(t.ozet, tablo.flat().join(' ').slice(0, 5000)), hareketler: t.hareketler, uyarilar };
  } else if (bas.toString('latin1').startsWith('%PDF')) {
    const { tablo, ust, genis } = await pdfTablosu(veri);
    const t = tablodanHareketler(tablo, uyarilar, 'pdf');
    e = { bicim: 'pdf', ...bankaTani(ust, genis), hareketler: t.hareketler, uyarilar };
  } else {
    const metin = metinCoz(veri);
    if (/<Document[\s>][\s\S]*camt\.053|<BkToCstmrStmt>/.test(metin.slice(0, 4000)) || /camt\.053/.test(metin.slice(0, 1000))) {
      const r = camt053Oku(metin); e = { bicim: 'camt053', ...r };
    } else if (/^:20:/m.test(metin) && /^:61:/m.test(metin)) {
      const r = mt940Oku(metin); e = { bicim: 'mt940', ...r };
    } else {
      const tablo = csvOku(metin);
      const t = tablodanHareketler(tablo, uyarilar, 'csv');
      e = { bicim: 'csv', ...bankaTani(t.ozet, metin.slice(0, 5000)), hareketler: t.hareketler, uyarilar };
    }
  }
  if (!e.hareketler.length) e.uyarilar.push('Ekstrede hareket bulunamadı');
  bakiyeKontrol(e);
  return e;
}

/** Ara biçim: ekstreYukle'nin beklediği [Tarih, Açıklama, Tutar, Bakiye] tablosu. */
export const EKSTRE_SUTUNLARI = { tarih: 0, aciklama: 1, tutar: 2, bakiye: 3 } as const;
export const ekstreTablosu = (e: OkunanEkstre): string[][] => [
  ['Tarih', 'Açıklama', 'Tutar', 'Bakiye'],
  ...e.hareketler.map(h => [h.tarih, h.aciklama, tlYaz(h.tutar), h.bakiye !== undefined ? tlYaz(h.bakiye) : '']),
];

export interface DosyaYuklemeSonucu extends YuklemeSonucu { ekstre: Omit<OkunanEkstre, 'hareketler'> & { hareketSayisi: number } }

/**
 * Ekstre dosyasını okur ve banka hesabına yükler. Dosyadaki IBAN hesap kartındakiyle çelişirse ya da para birimi
 * farklıysa yükleme yapılmaz (yanlış hesaba ekstre yüklemek en sık hatadır). Bakiye zinciri tutmazsa yine yüklenir
 * ama uyarı döner; hareketler onaylanmadan deftere yazılmaz.
 */
export async function ekstreDosyasiYukle(depo: TamDepo, hesapKodu: string, veri: Uint8Array, dosyaAdi: string, kim: Kullanici, zaman = new Date()): Promise<DosyaYuklemeSonucu> {
  const h = nakitHesapOku(depo, hesapKodu);
  if (!h || h.tur !== 'banka') throw new DefterHatasi('BULUNAMADI', `Banka hesabı yok: ${hesapKodu}`);
  const e = await ekstreDosyasiOku(veri, dosyaAdi);
  // Hesabın IBAN'ı dosyada geçiyorsa (başlıkta ya da sütunda) doğru hesaptır; geçmiyor ve başlıkta başka IBAN varsa yanlış hesap.
  if (h.iban && e.ibanlar?.includes(ibanDuzelt(h.iban))) e.iban = ibanDuzelt(h.iban);
  if (e.iban && h.iban && ibanDuzelt(h.iban) !== e.iban) throw new DefterHatasi('EKSTRE', `Ekstredeki IBAN (${e.iban}) bu hesabın IBAN'ı değil (${ibanDuzelt(h.iban)}); doğru hesabı seçin`);
  if (e.paraBirimi && e.paraBirimi !== h.paraBirimi && !(e.paraBirimi === 'TRY' && h.paraBirimi === 'TL')) throw new DefterHatasi('EKSTRE', `Ekstre ${e.paraBirimi}, hesap ${h.paraBirimi}`);
  if (!e.iban && h.iban) e.uyarilar.push('Ekstrede IBAN bulunamadı; doğru hesaba yüklediğinizi kontrol edin');
  // Aynı hareket başka biçimde (PDF yerine MT940 gibi) daha önce yüklendiyse açıklama farklı olabilir: tarih, tutar ve
  // işlem sonrası bakiye aynıysa aynı harekettir, tekrar eklenmez.
  const var_ = new Set(hareketler(depo, hesapKodu).filter(x => x.bakiye !== undefined).map(x => `${x.tarih}|${x.tutar}|${x.bakiye}`));
  const yeni = e.hareketler.filter(x => x.bakiye === undefined || !var_.has(`${x.tarih}|${x.tutar}|${x.bakiye}`));
  const sonuc = ekstreYukle(depo, hesapKodu, ekstreTablosu({ ...e, hareketler: yeni }), EKSTRE_SUTUNLARI, kim, true, zaman);
  sonuc.tekrar += e.hareketler.length - yeni.length;
  const { hareketler: liste, ...ozet } = e;
  return { ...sonuc, ekstre: { ...ozet, hareketSayisi: liste.length } };
}
