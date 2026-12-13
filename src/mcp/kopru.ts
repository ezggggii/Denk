import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { mcpIsle } from './sunucu.ts';

/**
 * MCP stdio köprüsü: yapay zekâ uygulaması bu süreci başlatır ve standart girdi/çıktı üzerinden JSON-RPC konuşur.
 * Köprü çalışan Denk motoruna 127.0.0.1'den salt okunur anahtarla bağlanır. Veritabanını kendisi açmaz.
 *   DENK_MCP_ANAHTAR  Denk'te Ayarlar > Yapay zekâ bağlantısı'nda bir kez gösterilen anahtar (zorunlu)
 *   DENK_MCP_PORT     motor portu; verilmezse <veri>.mcp.json dosyasından okunur (motor her açılışta yazar)
 */
export function mcpKopruCalistir(veri: string): void {
  const anahtar = process.env.DENK_MCP_ANAHTAR ?? '';
  const port = (): number => {
    if (process.env.DENK_MCP_PORT) return Number(process.env.DENK_MCP_PORT);
    try { return (JSON.parse(readFileSync(`${veri}.mcp.json`, 'utf8')) as { port: number }).port; }
    catch { throw new Error('Denk açık değil (motor portu bulunamadı); önce Denk programını açın'); }
  };
  const oku = async (yol: string): Promise<unknown> => {
    if (!anahtar) throw new Error('DENK_MCP_ANAHTAR tanımlı değil');
    const r = await fetch(`http://127.0.0.1:${port()}/api${yol}`, { headers: { 'x-denk-mcp': anahtar } });
    const v = await r.json().catch(() => ({})) as { hata?: string };
    if (!r.ok) throw new Error(v.hata ?? `Denk ${r.status} döndü`);
    return v;
  };
  const yaz = (v: unknown) => process.stdout.write(JSON.stringify(v) + '\n');
  createInterface({ input: process.stdin }).on('line', satir => {
    if (!satir.trim()) return;
    let m: Parameters<typeof mcpIsle>[0];
    try { m = JSON.parse(satir); } catch { yaz({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON okunamadı' } }); return; }
    // Beklenmeyen hata da JSON-RPC hatası olarak döner; yakalanmayan söz süreci düşürmesin.
    const id = typeof m === 'object' && m !== null && !Array.isArray(m) && (typeof m.id === 'string' || typeof m.id === 'number') ? m.id : null;
    void mcpIsle(m, oku).then(c => { if (c) yaz(c); }).catch((e: unknown) => yaz({ jsonrpc: '2.0', id, error: { code: -32603, message: e instanceof Error ? e.message : 'İç hata' } }));
  }).on('close', () => process.exit(0));
}
