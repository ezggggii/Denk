import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { URUN } from '../urun.ts';

/**
 * MCP sunucusu (Model Context Protocol; hizmet: asistan.mcp; rakip karşılığı R14).
 *
 * Kullanıcının kendi seçtiği yapay zekâ uygulaması (Claude masaüstü gibi) Denk'teki verileri SORGULAYABİLİR; hiçbir şey
 * yazamaz. Bağlantı yerel bilgisayarda kalır: yapay zekâ uygulaması "denk-motor --mcp" köprüsünü başlatır, köprü
 * çalışan Denk'e 127.0.0.1 üzerinden salt okunur erişim anahtarıyla bağlanır.
 *
 * KVKK: Yapay zekâ uygulaması aldığı veriyi kendi sunucusuna (çoğu zaman yurt dışına) gönderir. Bu yüzden erişim
 * varsayılan KAPALIDIR; yalnız işletme sahibi, bu aktarımı kabul ettiğini onaylayarak açar (KVKK md. 9; açık karar:
 * avukat görüşü). Her araç çağrısı denetim kaydına yazılır. Anahtar bir kez gösterilir, veritabanında yalnız özeti durur.
 */

export const MCP_SURUMU = '2025-06-18';
const ERISIM = 'mcp-erisim';
export const MCP_KULLANICISI: Kullanici = { id: 'mcp', ad: 'Yapay zekâ bağlantısı (MCP)', rol: 'salt-okunur' };

const ozet = (s: string) => createHash('sha256').update(s).digest('hex');

export interface McpErisimi { acik: boolean; ozet?: string; acan?: string; acilis?: string; kvkkOnayi?: string }
export const mcpErisimi = (depo: TamDepo): McpErisimi => depo.kart<McpErisimi>(ERISIM, ERISIM) ?? { acik: false };

/** Erişimi açar ve yeni anahtarı döndürür (bir kez gösterilir). Eski anahtar geçersizleşir. */
export function mcpAc(depo: TamDepo, kim: Kullanici, kvkkOnayi: boolean, zaman = new Date()): { anahtar: string } {
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Yapay zekâ bağlantısını yalnız işletme sahibi açar');
  if (!kvkkOnayi) throw new DefterHatasi('KVKK', 'Verilerin seçtiğiniz yapay zekâ uygulamasına (yurt dışına olabilir) aktarılacağını onaylamanız gerekir');
  const anahtar = `denk_mcp_${randomBytes(24).toString('base64url')}`;
  depo.kartYaz(ERISIM, ERISIM, { acik: true, ozet: ozet(anahtar), acan: kim.id, acilis: zaman.toISOString(), kvkkOnayi: zaman.toISOString() } satisfies McpErisimi);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'MCP erişimi açıldı', ayrinti: 'Salt okunur; KVKK aktarım onayı verildi' });
  return { anahtar };
}

export function mcpKapat(depo: TamDepo, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Yapay zekâ bağlantısını yalnız işletme sahibi kapatır');
  depo.kartYaz(ERISIM, ERISIM, { acik: false } satisfies McpErisimi);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'MCP erişimi kapatıldı', ayrinti: '' });
}

/** Gelen anahtar geçerli mi (sabit zamanlı karşılaştırma). */
export function mcpAnahtariGecerli(depo: TamDepo, anahtar: string): boolean {
  const e = mcpErisimi(depo);
  if (!e.acik || !e.ozet || !anahtar) return false;
  const a = Buffer.from(ozet(anahtar), 'hex'), b = Buffer.from(e.ozet, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// ───────────────────────── Araçlar ─────────────────────────

interface Arac {
  ad: string; baslik: string; aciklama: string;
  girdi: { type: 'object'; properties: Record<string, { type: string; description: string }>; required?: string[] };
  yol: (g: Record<string, unknown>) => string;
}
const tarihAlani = (d: string) => ({ type: 'string', description: `${d} (YYYY-AA-GG)` });
const q = (p: Record<string, unknown>) => { const s = new URLSearchParams(); for (const [k, v] of Object.entries(p)) if (typeof v === 'string' && v) s.set(k, v); const t = s.toString(); return t ? `?${t}` : ''; };

/** Yalnız okuyan araçlar; her biri motorun bir GET ucuna karşılık gelir. Tutarlar kuruş (metin) olarak döner. */
export const ARACLAR: readonly Arac[] = [
  { ad: 'ozet', baslik: 'Genel durum', aciklama: 'Bu ayın satış, gider, tahsil edilecek alacak, tahmini KDV ve bekleyen belge sayısı. Tutarlar kuruş.', girdi: { type: 'object', properties: {} }, yol: () => '/ana-sayfa' },
  { ad: 'cariler', baslik: 'Cari hesaplar', aciklama: 'Müşteri ve tedarikçi listesi ile bakiyeleri (kuruş; artı: alacağımız).', girdi: { type: 'object', properties: {} }, yol: () => '/cariler' },
  { ad: 'hesap_bakiyeleri', baslik: 'Hesap bakiyeleri', aciklama: 'Tek düzen hesap planına göre dönem hesap bakiyeleri (borç, alacak, bakiye; kuruş).', girdi: { type: 'object', properties: { bas: tarihAlani('Başlangıç'), bit: tarihAlani('Bitiş') } }, yol: g => `/hesap-bakiyeleri${q({ bas: g.bas, bit: g.bit })}` },
  { ad: 'kasa_banka', baslik: 'Kasa ve banka', aciklama: 'Kasa ve banka hesapları ile bakiyeleri (kuruş).', girdi: { type: 'object', properties: {} }, yol: () => '/kasa-banka' },
  { ad: 'bekleyen_belgeler', baslik: 'Belge kuyruğu', aciklama: 'Onay bekleyen, okunan ve okunamayan fiş/fatura belgeleri.', girdi: { type: 'object', properties: {} }, yol: () => '/belgeler' },
  { ad: 'depolar', baslik: 'Depo stokları', aciklama: 'Depolar ve her depodaki ürün miktarları (miktar 10.000 ile ölçekli) ve maliyetleri.', girdi: { type: 'object', properties: {} }, yol: () => '/depolar' },
  { ad: 'masraf_merkezleri', baslik: 'Masraf merkezi raporu', aciklama: 'Masraf merkezi (şube, proje) başına gelir, gider ve sonuç.', girdi: { type: 'object', properties: { bas: tarihAlani('Başlangıç'), bit: tarihAlani('Bitiş') } }, yol: g => `/masraf-merkezleri${q({ bas: g.bas, bit: g.bit })}` },
  { ad: 'vkn_sorgula', baslik: 'Vergi numarası sorgula', aciklama: 'Vergi ya da TC kimlik numarasının geçerliliği, e-Fatura kaydı ve unvanı (entegratör bağlıysa).', girdi: { type: 'object', properties: { no: { type: 'string', description: '10 haneli VKN ya da 11 haneli TCKN' } }, required: ['no'] }, yol: g => `/vkn-sorgu${q({ no: g.no })}` },
];

type JsonRpc = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Cevap = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

/**
 * JSON-RPC iletisini işler; bildirimlerde (id yok) undefined döner. `oku` motorun GET ucunu çağırır.
 * Taşıyıcıdan (stdio ya da başka) bağımsızdır.
 */
export async function mcpIsle(m: JsonRpc, oku: (yol: string) => Promise<unknown>): Promise<Cevap | undefined> {
  // 'null', sayı ya da dizi satırı geçerli JSON'dur ama JSON-RPC iletisi değildir; köprüyü düşürmesin.
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Geçersiz istek' } };
  const id = m.id ?? null;
  const hata = (code: number, message: string): Cevap => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return m.id === undefined ? undefined : hata(-32600, 'Geçersiz istek');
  if (m.id === undefined) return undefined; // bildirim (notifications/initialized gibi)
  switch (m.method) {
    case 'initialize':
      return { jsonrpc: '2.0', id, result: {
        protocolVersion: typeof m.params?.protocolVersion === 'string' ? m.params.protocolVersion : MCP_SURUMU,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'denk', title: URUN.ad, version: '1.0.0' },
        instructions: `${URUN.ad} muhasebe programındaki verileri yalnız okur. Tutarlar kuruştur (100 kuruş = 1 TL). Kayıt yazamaz, belge gönderemez.`,
      } };
    case 'ping': return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: ARACLAR.map(a => ({ name: a.ad, title: a.baslik, description: a.aciklama, inputSchema: a.girdi, annotations: { readOnlyHint: true, openWorldHint: false } })) } };
    case 'tools/call': {
      const a = ARACLAR.find(x => x.ad === m.params?.name);
      if (!a) return hata(-32602, `Bilinmeyen araç: ${String(m.params?.name)}`);
      const g = (m.params?.arguments ?? {}) as Record<string, unknown>;
      for (const r of a.girdi.required ?? []) if (typeof g[r] !== 'string' || !g[r]) return hata(-32602, `${r} eksik`);
      try {
        const v = await oku(a.yol(g));
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(v) }], isError: false } };
      } catch (e) {
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: (e as Error).message }], isError: true } };
      }
    }
    default: return hata(-32601, `Desteklenmeyen yöntem: ${m.method}`);
  }
}
