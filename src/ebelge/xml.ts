/**
 * Küçük, bağımlılıksız XML yardımcıları. UBL-TR ve e-Defter belgelerini üretmek ve okumak için yeter;
 * DTD, işlem talimatı ve CDATA dışındaki egzotik yapılar desteklenmez. Ad alanı önekleri okurken atılır.
 */
export interface XmlDugum { ad: string; nitelik: Record<string, string>; cocuk: XmlDugum[]; metin: string }

const KACIS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
// XML 1.0'da izinli olmayan denetim karakterleri belgeyi geçersiz kılar; kaçışlanamazlar, atılır.
export const kacis = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"']/g, c => KACIS[c]!);
const kodNoktasi = (n: number) => {
  // String.fromCodePoint aralık dışında ham RangeError atar; okuyucunun hata biçimiyle bildir.
  if (!Number.isFinite(n) || n > 0x10ffff) throw new Error(`XML geçersiz karakter başvurusu: ${n}`);
  return String.fromCodePoint(n);
};
const coz = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) =>
  e[0] === '#' ? kodNoktasi(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]!);

/** Basit eleman yazıcı: e('cbc:ID', {schemeID:'VKN'}, '123') */
export function e(ad: string, nitelik: Record<string, string | undefined> | null, ...icerik: (string | undefined | null | false)[]): string {
  const n = Object.entries(nitelik ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}="${kacis(v!)}"`).join('');
  const ic = icerik.filter((x): x is string => typeof x === 'string').join('');
  return ic === '' ? `<${ad}${n}/>` : `<${ad}${n}>${ic}</${ad}>`;
}
/** Metin içerikli eleman (metin kaçışlanır). */
export const t = (ad: string, metin: string | number | bigint | undefined, nitelik?: Record<string, string | undefined>) =>
  metin === undefined ? '' : e(ad, nitelik ?? null, kacis(String(metin)));

/** XML metnini ağaca çevirir. */
export function xmlOku(xml: string): XmlDugum {
  let i = 0;
  const kok: XmlDugum = { ad: '#kok', nitelik: {}, cocuk: [], metin: '' };
  const yigin: XmlDugum[] = [kok];
  const yerel = (ad: string) => ad.includes(':') ? ad.slice(ad.indexOf(':') + 1) : ad;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) yigin.at(-1)!.metin += coz(xml.slice(i, lt));
    // Bitiş işareti yoksa indexOf -1 döner ve konum başa sarar (sonsuz döngü); kesik belgeyi reddet.
    const son = (isaret: string, ne: string) => { const s = xml.indexOf(isaret, lt); if (s < 0) throw new Error(`XML kapanmamış ${ne}`); return s; };
    if (xml.startsWith('<!--', lt)) { i = son('-->', 'yorum') + 3; continue; }
    if (xml.startsWith('<?', lt)) { i = son('?>', 'işlem talimatı') + 2; continue; }
    if (xml.startsWith('<![CDATA[', lt)) { const s = son(']]>', 'CDATA'); yigin.at(-1)!.metin += xml.slice(lt + 9, s); i = s + 3; continue; }
    if (xml.startsWith('<!', lt)) { i = son('>', 'bildirim') + 1; continue; }
    const gt = xml.indexOf('>', lt);
    if (gt < 0) throw new Error('XML kapanmamış etiket');
    let govde = xml.slice(lt + 1, gt);
    i = gt + 1;
    if (govde.startsWith('/')) {
      const ad = yerel(govde.slice(1).trim());
      const d = yigin.pop()!;
      if (d.ad !== ad) throw new Error(`XML etiket uyuşmazlığı: ${d.ad} / ${ad}`);
      continue;
    }
    const kendiKapanan = govde.endsWith('/');
    if (kendiKapanan) govde = govde.slice(0, -1);
    const m = /^([^\s]+)/.exec(govde)!;
    const d: XmlDugum = { ad: yerel(m[1]!), nitelik: {}, cocuk: [], metin: '' };
    for (const a of govde.slice(m[0].length).matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) d.nitelik[yerel(a[1]!)] = coz(a[3] ?? a[4] ?? '');
    yigin.at(-1)!.cocuk.push(d);
    if (!kendiKapanan) yigin.push(d);
  }
  if (yigin.length !== 1) throw new Error('XML eksik kapanış');
  const ilk = kok.cocuk[0];
  if (!ilk) throw new Error('Boş XML');
  return ilk;
}

/** Yol ile alt düğüm: bul(d, 'AccountingSupplierParty/Party/PartyName/Name') */
export function bul(d: XmlDugum | undefined, yol: string): XmlDugum | undefined {
  let x = d;
  for (const p of yol.split('/')) { x = x?.cocuk.find(c => c.ad === p); if (!x) return undefined; }
  return x;
}
export const hepsi = (d: XmlDugum | undefined, ad: string) => d?.cocuk.filter(c => c.ad === ad) ?? [];
export const metin = (d: XmlDugum | undefined, yol: string) => bul(d, yol)?.metin.trim();
