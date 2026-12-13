/**
 * REST tabanlı özel entegratörler için ortak HTTP istemcisi: Bearer anahtar, zaman aşımı, hata metni ve
 * gönderim cevabını Entegrator sözleşmesine çevirme. Nilvera ve NES bağlayıcıları bunu kullanır.
 */
export class EntegratorHatasi extends Error {
  readonly entegrator: string;
  readonly kod: number;
  constructor(entegrator: string, kod: number, mesaj: string) { super(mesaj); this.name = 'EntegratorHatasi'; this.entegrator = entegrator; this.kod = kod; }
}

export interface RestAyarlari {
  /** Entegratör portalında üretilen API anahtarı. Veritabanına yazılmaz, anahtar zincirinden okunur. */
  anahtar: string;
  ortam?: 'test' | 'canli';
  /** Testte sahte sunucu vermek için */
  fetch?: typeof fetch;
  zamanAsimiMs?: number;
  /**
   * Alıcının birden çok posta kutusu varsa seçim: kullanıcının seçip cari kartta sakladığı etiket (cariEtiketSecici).
   * undefined dönerse etiketSec tahmini kullanılır.
   */
  etiketSec?: (vkn: string, adaylar: EtiketAdayi[], tur?: 'fatura' | 'irsaliye') => string | undefined;
}

export class RestIstemci {
  readonly entegrator: string;
  private readonly kok: string;
  private readonly anahtar: string;
  private readonly f: typeof fetch;
  private readonly sure: number;
  constructor(entegrator: string, kok: string, anahtar: string, ayar: RestAyarlari) {
    if (!anahtar?.trim()) throw new Error(`${entegrator} API anahtarı verilmedi`);
    this.entegrator = entegrator; this.kok = kok; this.anahtar = anahtar;
    this.f = ayar.fetch ?? fetch;
    this.sure = ayar.zamanAsimiMs ?? 30_000;
  }

  /** Ağ hatası ve zaman aşımı istisna olarak yukarı çıkar (gönderimde "belirsiz" sayılır). */
  istek(yol: string, secenek: RequestInit = {}): Promise<Response> {
    const h = new Headers(secenek.headers);
    h.set('Authorization', `Bearer ${this.anahtar}`);
    if (!h.has('Accept')) h.set('Accept', 'application/json');
    return this.f(this.kok + yol, { ...secenek, headers: h, signal: AbortSignal.timeout(this.sure) });
  }

  static async hataMetni(r: Response): Promise<string> {
    const metin = (await r.text().catch(() => '')).trim();
    try {
      const j = JSON.parse(metin) as { Errors?: { Description?: string }[]; errors?: unknown; Message?: string; message?: string; title?: string; detail?: string };
      const liste = j.Errors?.map(e => e.Description).filter(Boolean).join('; ');
      // NES: {"message":"HATALI ISTEK","errors":[{"code":"1150","description":"SCHEMATRON_…","detail":"GONDERIM TIPI GECERSIZ"}]}
      const kucuk = Array.isArray(j.errors) ? (j.errors as { code?: string; description?: string; detail?: string }[])
        .map(e => [e.description, e.detail].filter(Boolean).join(': ')).filter(Boolean).join('; ') : '';
      return liste || kucuk || j.Message || j.message || j.detail || j.title || metin.slice(0, 300) || `HTTP ${r.status}`;
    } catch { return metin.slice(0, 300) || `HTTP ${r.status}`; }
  }

  async hata(r: Response, is: string): Promise<EntegratorHatasi> {
    return new EntegratorHatasi(this.entegrator, r.status, `${this.entegrator} ${is} ${r.status}: ${await RestIstemci.hataMetni(r)}`);
  }

  async json<T>(yol: string, is: string, secenek?: RequestInit): Promise<T> {
    const r = await this.istek(yol, secenek);
    if (!r.ok) throw await this.hata(r, is);
    return RestIstemci.govde<T>(r);
  }

  /** Boş gövdede undefined; JSON değilse ham metin. */
  static async govde<T>(r: Response): Promise<T> {
    const t = await r.text();
    if (!t) return undefined as T;
    try { return JSON.parse(t) as T; } catch { return t as T; }
  }

  /** 404'te undefined döner. */
  async jsonYoksaBos<T>(yol: string, is: string): Promise<T | undefined> {
    const r = await this.istek(yol);
    if (r.status === 404) return undefined;
    if (!r.ok) throw await this.hata(r, is);
    return RestIstemci.govde<T>(r);
  }

  /**
   * Gönderim cevabını sözleşmeye çevirir: 409 mükerrer, 429/5xx geçici (yeniden denenir), 401/403 anahtar sorunu,
   * 400/422 kalıcı ret (belge düzeltilmeli).
   */
  async gonderimSonucu(r: Response, ettn: string, donenEttn?: string, belgeNo?: string): Promise<{ basarili: boolean; mesaj?: string; gecici?: boolean; mukerrer?: boolean }> {
    if (r.ok) {
      if (donenEttn && donenEttn.toLowerCase() !== ettn.toLowerCase()) return { basarili: true, mesaj: `Uyarı: ${this.entegrator} farklı ETTN döndü (${donenEttn})` };
      return { basarili: true, ...(belgeNo ? { mesaj: `${this.entegrator} belge no: ${belgeNo}` } : {}) };
    }
    const m = await RestIstemci.hataMetni(r);
    if (r.status === 409) return { basarili: false, mukerrer: true, mesaj: `${this.entegrator} bu belgeyi zaten almış: ${m}` };
    if (r.status === 429 || r.status >= 500) return { basarili: false, gecici: true, mesaj: `${this.entegrator} geçici hata (${r.status}): ${m}` };
    if (r.status === 401 || r.status === 403) return { basarili: false, mesaj: `${this.entegrator} anahtarı geçersiz ya da yetkisiz (${r.status}); Ayarlar > e-Belge'dan kontrol edin` };
    return { basarili: false, mesaj: `${this.entegrator} belgeyi kabul etmedi (${r.status}): ${m}` };
  }
}

/** UBL dosyasını multipart alanına koyar. */
export function xmlEkle(form: FormData, alan: string, xml: string, ettn: string) {
  form.append(alan, new Blob([xml], { type: 'application/xml' }), `${ettn}.xml`);
}

/** Posta kutusu etiketi adayı (mükellef sorgusundan). */
export interface EtiketAdayi { etiket: string; olusturma?: string }

/**
 * Bir VKN'nin birden çok alıcı posta kutusu (PK) etiketi olabilir (şube, entegratör değişikliği). Tek etiket varsa o;
 * çoksa "defaultpk" olanlar arasından en yeni kaydedilen seçilir. Bu bir tahmindir: kesin seçim için kullanıcıya
 * sorulmalı (bağlayıcıya `etiketSec` verilerek). NES test ortamında bir test VKN'sinde 279 etiket görüldü (2026-12-09).
 */
export function etiketSec(adaylar: EtiketAdayi[]): string | undefined {
  if (adaylar.length <= 1) return adaylar[0]?.etiket;
  const varsayilan = adaylar.filter(a => /defaultpk/i.test(a.etiket));
  const havuz = varsayilan.length ? varsayilan : adaylar;
  return [...havuz].sort((a, b) => (b.olusturma ?? '').localeCompare(a.olusturma ?? ''))[0]!.etiket;
}
