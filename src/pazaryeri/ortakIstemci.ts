/**
 * Pazaryeri istemcileri için ortak HTTP katmanı: zaman aşımı, 429'da artan bekleme, okunur hata.
 * Trendyol istemcisi kendi katmanını kullanır (önce yazıldı); Hepsiburada, n11 ve Amazon bunu kullanır.
 */
export class PazaryeriHatasi extends Error {
  readonly kod: number;
  constructor(kod: number, mesaj: string) { super(mesaj); this.name = 'PazaryeriHatasi'; this.kod = kod; }
}

export interface HttpAyari { fetch?: typeof fetch; zamanAsimiMs?: number; bekle?: (ms: number) => Promise<void> }

export class HttpKatmani {
  private readonly f: typeof fetch;
  private readonly sure: number;
  private readonly bekle: (ms: number) => Promise<void>;
  private readonly ad: string;
  private readonly beklemeMs: number;
  constructor(ad: string, a: HttpAyari, beklemeMs = 2_000) {
    this.ad = ad; this.beklemeMs = beklemeMs;
    this.f = a.fetch ?? fetch;
    this.sure = a.zamanAsimiMs ?? 30_000;
    this.bekle = a.bekle ?? (ms => new Promise(r => setTimeout(r, ms)));
  }
  async istek(url: string, secenek: RequestInit = {}): Promise<Response> {
    for (let deneme = 0; ; deneme++) {
      const r = await this.f(url, { ...secenek, signal: AbortSignal.timeout(this.sure) });
      if (r.status === 429 && deneme < 3) { await r.body?.cancel().catch(() => {}); await this.bekle(this.beklemeMs * (deneme + 1)); continue; }
      return r;
    }
  }
  async json<T>(url: string, is: string, secenek: RequestInit = {}): Promise<T> {
    const r = await this.istek(url, secenek);
    if (!r.ok) {
      const metin = (await r.text().catch(() => '')).trim().slice(0, 300);
      const neden = r.status === 401 ? ' (kimlik bilgileri hatalı)' : r.status === 403 ? ' (erişim reddedildi: yetki ya da entegratör izni)' : '';
      throw new PazaryeriHatasi(r.status, `${this.ad} ${is} ${r.status}${neden}${metin ? `: ${metin}` : ''}`);
    }
    return await r.json() as T;
  }
}

/** Ondalık sayı ya da metin tutarı kuruşa çevirir ("123.45", 123.45). */
export function kurusaMetin(x: number | string | undefined | null): bigint {
  if (x === undefined || x === null || x === '') return 0n;
  const s = typeof x === 'number' ? (Number.isFinite(x) ? x.toFixed(2) : '0') : x.trim().replace(',', '.');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return 0n;
  const k = (m[3] ?? '').padEnd(3, '0');
  let v = BigInt(m[2]!) * 100n + BigInt(k.slice(0, 2));
  if (Number(k[2]) >= 5) v += 1n;
  return m[1] ? -v : v;
}
export const tlSayi = (k: bigint) => Number(k) / 100;

/** KDV dahil tutar ve KDV'den oranı bulur; Türkiye'de geçerli oranlardan en yakını (0, 1, 10, 20). */
export function oranBul(dahil: bigint, kdv: bigint, varsayilan = 20): number {
  const matrah = dahil - kdv;
  if (matrah <= 0n) return varsayilan;
  if (kdv === 0n) return 0;
  const yuzde = Number(kdv * 10_000n / matrah) / 100;
  return [0, 1, 10, 20].reduce((a, b) => (Math.abs(b - yuzde) < Math.abs(a - yuzde) ? b : a));
}
