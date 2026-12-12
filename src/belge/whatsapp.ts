import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Gelen, YeniGelen } from '../bulut/depo.ts';
import { anahtarAcAcik, anahtarSarAcik, coz, sifrele, type AnahtarCifti } from '../bulut/sifre.ts';

/**
 * WhatsApp'tan belge alma (hizmet: belge.kanallar). Meta WhatsApp Cloud API: kullanıcı Denk'in WhatsApp numarasına
 * fiş/fatura fotoğrafı ya da PDF gönderir; Meta bunu sunucumuzdaki webhook'a bildirir; sunucu medyayı indirir.
 *
 * Bu dosya kanalın saf kısmıdır (sunucuya ve cihaza bağımsız): webhook doğrulaması (hub.challenge), imza denetimi
 * (X-Hub-Signature-256, uygulama sırrıyla HMAC-SHA256), mesajlardan belge çıkarma ve medya indirme.
 * Sunucu tarafında: gönderen numara yalnız firmanın kayıtlı numaralarından biriyse kabul edilir (numara sunucuda özetle
 * tutulur), belge firmanın cihaz anahtarlarına mühürlenip gelen kutusuna konur; sunucu belgeyi saklamaz. Cihaz ya da bulut
 * çalışanı gelen kutusunu açıp belgeyi onay kuyruğuna (kanal 'whatsapp') alır. Hiçbir belge onaysız deftere yazılmaz.
 *
 * Kaynak: developers.facebook.com WhatsApp Business Platform belgeleri (webhook mesaj başvurusu, medya indirme;
 * 11.12.2026 okundu). Medya bağlantısı 5 dakika geçerli; indirme Bearer erişim jetonuyla.
 */

export const GRAPH = 'https://graph.facebook.com/v25.0';

/** Webhook kayıt doğrulaması: Meta GET ile hub.mode=subscribe, hub.verify_token, hub.challenge gönderir. */
export function webhookDogrula(sorgu: URLSearchParams, dogrulamaJetonu: string): string | undefined {
  const j = sorgu.get('hub.verify_token') ?? '';
  if (sorgu.get('hub.mode') !== 'subscribe' || !dogrulamaJetonu) return undefined;
  const a = Buffer.from(j), b = Buffer.from(dogrulamaJetonu);
  return a.length === b.length && timingSafeEqual(a, b) ? sorgu.get('hub.challenge') ?? undefined : undefined;
}

/** Gövdenin Meta'dan geldiğini doğrular: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(uygulama sırrı, ham gövde). */
export function imzaDogru(hamGovde: Buffer, imzaBasligi: string | undefined, uygulamaSirri: string): boolean {
  if (!imzaBasligi?.startsWith('sha256=') || !uygulamaSirri) return false;
  const beklenen = createHmac('sha256', uygulamaSirri).update(hamGovde).digest();
  const gelen = Buffer.from(imzaBasligi.slice(7), 'hex');
  return gelen.length === beklenen.length && timingSafeEqual(gelen, beklenen);
}

export interface WhatsappBelgesi {
  mesajId: string;
  /** Gönderenin numarası (ülke koduyla, + işaretsiz: 905321234567) */
  gonderen: string;
  /** Hangi işletme numarasına geldi (Meta phone_number_id) */
  numaraId: string;
  medyaId: string;
  tur: string;
  dosyaAdi: string;
  aciklama?: string;
  sha256?: string;
  zaman: string;
}

const UZANTI: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'application/xml': 'xml', 'text/xml': 'xml' };
const KABUL = new Set(Object.keys(UZANTI));

/** Webhook gövdesinden belge mesajlarını (document, image) çıkarır; metin, ses ve diğer türler atlanır. */
export function belgeMesajlari(govde: unknown): { belgeler: WhatsappBelgesi[]; atlanan: { gonderen: string; tur: string }[] } {
  const belgeler: WhatsappBelgesi[] = [], atlanan: { gonderen: string; tur: string }[] = [];
  const o = govde as { object?: string; entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; messages?: Record<string, any>[] } }[] }[] };
  if (o?.object !== 'whatsapp_business_account') return { belgeler, atlanan };
  for (const e of o.entry ?? []) for (const c of e.changes ?? []) {
    if (c.field !== 'messages') continue;
    const numaraId = String(c.value?.metadata?.phone_number_id ?? '');
    for (const m of c.value?.messages ?? []) {
      const gonderen = String(m.from ?? '').replace(/\D/g, '');
      const ic = m.type === 'document' ? m.document : m.type === 'image' ? m.image : undefined;
      const tur = String(ic?.mime_type ?? '').split(';')[0]!.trim().toLowerCase();
      if (!ic?.id || !KABUL.has(tur) || !gonderen) { atlanan.push({ gonderen, tur: m.type ?? 'bilinmiyor' }); continue; }
      const zaman = Number(m.timestamp) ? new Date(Number(m.timestamp) * 1000).toISOString() : new Date(0).toISOString();
      const ad = typeof ic.filename === 'string' && ic.filename.trim() ? ic.filename.trim().replace(/[\\/]/g, '_').slice(0, 120) : `whatsapp-${zaman.slice(0, 10)}-${String(m.id).slice(-8)}.${UZANTI[tur]}`;
      belgeler.push({
        mesajId: String(m.id), gonderen, numaraId, medyaId: String(ic.id), tur, dosyaAdi: ad, zaman,
        ...(typeof ic.caption === 'string' && ic.caption ? { aciklama: ic.caption.slice(0, 500) } : {}),
        ...(typeof ic.sha256 === 'string' ? { sha256: ic.sha256 } : {}),
      });
    }
  }
  return { belgeler, atlanan };
}

const EN_BUYUK = 25 * 1024 * 1024;
/** Medyayı indirir: önce medya kimliğinden geçici bağlantı (5 dk), sonra dosya. Boyut ve (varsa) SHA-256 denetlenir. */
export async function medyaIndir(b: Pick<WhatsappBelgesi, 'medyaId' | 'sha256'>, erisimJetonu: string, f: typeof fetch = fetch): Promise<Buffer> {
  const yetki = { Authorization: `Bearer ${erisimJetonu}` };
  const r = await f(`${GRAPH}/${encodeURIComponent(b.medyaId)}`, { headers: yetki });
  if (!r.ok) throw new DefterHatasi('WHATSAPP', r.status === 401 ? 'WhatsApp erişim jetonu geçersiz ya da süresi dolmuş' : `Medya bilgisi alınamadı (HTTP ${r.status})`);
  const bilgi = await r.json() as { url?: string; file_size?: number };
  if (!bilgi.url || !/^https:\/\//.test(bilgi.url)) throw new DefterHatasi('WHATSAPP', 'Medya bağlantısı gelmedi');
  if (bilgi.file_size && bilgi.file_size > EN_BUYUK) throw new DefterHatasi('WHATSAPP', 'Belge 25 MB\'tan büyük');
  const d = await f(bilgi.url, { headers: yetki });
  if (!d.ok) throw new DefterHatasi('WHATSAPP', `Medya indirilemedi (HTTP ${d.status}); bağlantı 5 dakikada geçersiz olur, yeniden denenir`);
  const veri = Buffer.from(await d.arrayBuffer());
  if (veri.length > EN_BUYUK) throw new DefterHatasi('WHATSAPP', 'Belge 25 MB\'tan büyük');
  if (b.sha256) {
    const h = createHash('sha256').update(veri);
    if (h.copy().digest('hex') !== b.sha256.toLowerCase() && h.digest('base64') !== b.sha256) throw new DefterHatasi('WHATSAPP', 'İndirilen belgenin özeti tutmuyor');
  }
  return veri;
}

/** Gönderen numaranın sunucuda tutulan biçimi: numara açık saklanmaz (KVKK), firmaya eşlemek için yalnız özeti. */
export const numaraOzeti = (numara: string, biber: string) => createHmac('sha256', biber).update(`denk-wa:${numara.replace(/\D/g, '').replace(/^0+/, '')}`).digest('hex');

/** Türkiye numarasını WhatsApp biçimine çevirir: "0532 123 45 67" → "905321234567". */
export function numaraBicimle(s: string): string {
  const d = s.replace(/\D/g, '');
  if (/^90\d{10}$/.test(d)) return d;
  if (/^0\d{10}$/.test(d)) return `9${d}`;
  if (/^5\d{9}$/.test(d)) return `90${d}`;
  if (/^\d{8,15}$/.test(d)) return d;
  throw new DefterHatasi('GIRDI', `Telefon numarası tanınmadı: ${s}`);
}

// ───────────── Gelen kutusu: sunucu belgeyi cihaz anahtarlarına mühürler, cihaz açar ─────────────

export interface GelenBilgisi { mesajId: string; dosyaAdi: string; tur: string; zaman: string; aciklama?: string; /** Gönderen numaranın son 4 hanesi (numara açık saklanmaz) */ gonderenSon4: string }
const gelenAad = (firmaId: string) => `denk-wa-gelen-1|${firmaId}`;

/**
 * Belgeyi rastgele bir içerik anahtarıyla şifreler; anahtarı firmanın her etkin cihazının açık anahtarına ayrı ayrı sarar.
 * Sunucu bundan sonra belgeyi açamaz (içerik anahtarı bellekten atılır). Hiç cihaz yoksa belge alınmaz.
 */
export function gelenMuhurle(firmaId: string, b: WhatsappBelgesi, veri: Buffer, cihazlar: readonly { id: string; acikAnahtar: string }[]): YeniGelen {
  if (!cihazlar.length) throw new DefterHatasi('WHATSAPP', 'Firmanın etkin cihazı yok');
  const bilgi: GelenBilgisi = { mesajId: b.mesajId, dosyaAdi: b.dosyaAdi, tur: b.tur, zaman: b.zaman, gonderenSon4: b.gonderen.slice(-4), ...(b.aciklama ? { aciklama: b.aciklama } : {}) };
  const bas = Buffer.from(JSON.stringify(bilgi), 'utf8');
  const uzunluk = Buffer.alloc(4); uzunluk.writeUInt32BE(bas.length);
  const anahtar = randomBytes(32);
  try {
    return {
      mesajId: b.mesajId, zaman: b.zaman,
      veri: sifrele(anahtar, Buffer.concat([uzunluk, bas, veri]), gelenAad(firmaId)),
      zarflar: cihazlar.map(c => ({ cihazId: c.id, veri: anahtarSarAcik(anahtar, c.acikAnahtar) })),
    };
  } finally { anahtar.fill(0); }
}

/** Cihaz tarafı: kendi zarfını gizli anahtarıyla açar, belgeyi çözer. */
export function gelenAc(firmaId: string, g: Pick<Gelen, 'veri' | 'zarf'>, cift: AnahtarCifti): { bilgi: GelenBilgisi; veri: Buffer } {
  const anahtar = anahtarAcAcik(g.zarf, cift);
  const acik = coz(anahtar, g.veri, gelenAad(firmaId));
  const n = acik.readUInt32BE(0);
  return { bilgi: JSON.parse(acik.subarray(4, 4 + n).toString('utf8')) as GelenBilgisi, veri: acik.subarray(4 + n) };
}
