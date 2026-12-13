import { inflateRawSync } from 'node:zlib';

/**
 * Excel (.xlsx) okuyucu: bağımlılıksız, yalnız okuma. Bankaların internet şubesinden indirilen ekstre ve
 * müşterilerin gönderdiği tablolar için ilk çalışma sayfasını metin tablosuna çevirir.
 * .xlsx bir ZIP arşividir (Office Open XML, ECMA-376); içinden paylaşılan metinler, biçimler ve ilk sayfa okunur.
 * Eski .xls (BIFF) biçimi desteklenmez: kullanıcıya "xlsx ya da CSV olarak kaydedin" denir.
 */

/** ZIP arşivindeki dosyaları açar (sakla ve deflate yöntemleri; ZIP64 yok). */
export function zipAc(veri: Uint8Array, enCok = 200 * 1024 * 1024): Map<string, Buffer> {
  const b = Buffer.from(veri.buffer, veri.byteOffset, veri.byteLength);
  let son = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (b.readUInt32LE(i) === 0x06054b50) { son = i; break; }
  if (son < 0) throw new Error('ZIP arşivi değil');
  const adet = b.readUInt16LE(son + 10);
  let p = b.readUInt32LE(son + 16), toplam = 0;
  const dosyalar = new Map<string, Buffer>();
  for (let n = 0; n < adet; n++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP dizini bozuk');
    const yontem = b.readUInt16LE(p + 10), sikisik = b.readUInt32LE(p + 20), acik = b.readUInt32LE(p + 24);
    const adUz = b.readUInt16LE(p + 28), ekUz = b.readUInt16LE(p + 30), notUz = b.readUInt16LE(p + 32), yer = b.readUInt32LE(p + 42);
    const ad = b.toString('utf8', p + 46, p + 46 + adUz);
    p += 46 + adUz + ekUz + notUz;
    if (ad.endsWith('/')) continue;
    if ((toplam += acik) > enCok) throw new Error('ZIP içeriği çok büyük');
    const bas = yer + 30 + b.readUInt16LE(yer + 26) + b.readUInt16LE(yer + 28);
    const ham = b.subarray(bas, bas + sikisik);
    if (yontem === 0) dosyalar.set(ad, Buffer.from(ham));
    else if (yontem === 8) dosyalar.set(ad, inflateRawSync(ham, { maxOutputLength: Math.max(acik, 1) }));
    else throw new Error(`Desteklenmeyen ZIP sıkıştırması: ${yontem}`);
  }
  return dosyalar;
}

const varlik = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_, v: string) =>
  v === 'lt' ? '<' : v === 'gt' ? '>' : v === 'quot' ? '"' : v === 'apos' ? "'" : v === 'amp' ? '&'
    : String.fromCodePoint(v[1] === 'x' || v[1] === 'X' ? parseInt(v.slice(2), 16) : parseInt(v.slice(1), 10)));
const metinler = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map(m => varlik(m[1] ?? '')).join('');

/** "AB12" → 27 (0 tabanlı sütun) */
const sutunNo = (ref: string) => { let n = 0; for (const c of ref.replace(/\d+$/, '')) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };

/** Excel seri günü → GG.AA.YYYY (1900 sistemi; 60 = 29.02.1900 hatası dikkate alınır). */
export function excelTarihi(seri: number): string {
  const gun = Math.floor(seri), d = new Date(Date.UTC(1899, 11, 30) + gun * 86_400_000);
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
}

/** İlk çalışma sayfasını satır satır metin olarak verir. Sayılar nokta ondalıklı ("1234.5"), tarih biçimli hücreler GG.AA.YYYY. */
export function xlsxOku(veri: Uint8Array): string[][] {
  const z = zipAc(veri);
  const oku = (ad: string) => z.get(ad)?.toString('utf8');
  const paylasilan = [...(oku('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => metinler(m[1]!));
  // Biçimler: hangi stil numarası tarih?
  const stil = oku('xl/styles.xml') ?? '';
  const ozel = new Map([...stil.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map(m => [Number(m[1]), varlik(m[2]!)]));
  // Tırnaklı metin, [renk/koşul], kaçışlı karakter (\x), boşluk dolgusu (_x) ve tekrar dolgusu (*x) tarih harfi sayılmaz:
  // muhasebe biçimi "_-* #,##0.00\ _Y_T_L_-" içindeki Y tarih değildir.
  const tarihMi = (id: number) => (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[dy]/i.test((ozel.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|[\\_*]./g, ''));
  // numFmtId yazılmamış <xf> da bir stil numarası kaplar (varsayılan 0, Genel); atlanırsa sonraki stiller kayar.
  const xfler = [...(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stil)?.[1] ?? '').matchAll(/<xf\b([^>]*)>/g)].map(m => tarihMi(Number(/\bnumFmtId="(\d+)"/.exec(m[1]!)?.[1] ?? 0)));
  // İlk sayfa: çalışma kitabındaki ilk sheet'in ilişkisi
  const kitap = oku('xl/workbook.xml') ?? '';
  const rid = /<sheet\s[^>]*r:id="([^"]+)"/.exec(kitap)?.[1];
  const iliski = oku('xl/_rels/workbook.xml.rels') ?? '';
  const hedef = rid ? new RegExp(`<Relationship[^>]*Id="${rid}"[^>]*Target="([^"]+)"|<Relationship[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(iliski) : null;
  const yol = hedef ? (hedef[1] ?? hedef[2])!.replace(/^\/?(xl\/)?/, 'xl/') : 'xl/worksheets/sheet1.xml';
  const sayfa = oku(yol) ?? oku('xl/worksheets/sheet1.xml');
  if (!sayfa) throw new Error('Excel dosyasında çalışma sayfası yok');
  const tablo: string[][] = [];
  for (const sm of sayfa.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const satirNo = Number(/\br="(\d+)"/.exec(sm[1] ?? sm[3] ?? '')?.[1] ?? tablo.length + 1) - 1;
    const satir: string[] = [];
    let sira = 0;
    for (const hm of (sm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = hm[1]!, ic = hm[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(a)?.[1];
      const no = ref ? sutunNo(ref) : sira;
      sira = no + 1;
      const t = /\bt="(\w+)"/.exec(a)?.[1], s = Number(/\bs="(\d+)"/.exec(a)?.[1] ?? 0);
      const v = /<v>([\s\S]*?)<\/v>/.exec(ic)?.[1];
      let d = '';
      if (t === 's') d = paylasilan[Number(v)] ?? '';
      else if (t === 'inlineStr') d = metinler(ic);
      else if (t === 'str' || t === 'e') d = varlik(v ?? '');
      else if (t === 'b') d = v === '1' ? 'DOĞRU' : 'YANLIŞ';
      else if (v !== undefined) {
        const n = Number(v);
        d = Number.isFinite(n) ? (xfler[s] ? excelTarihi(n) : Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100)) : v;
      }
      satir[no] = d.trim();
    }
    tablo[satirNo] = Array.from(satir, x => x ?? '');
  }
  return Array.from(tablo, r => r ?? []).filter(r => r.some(x => x));
}
