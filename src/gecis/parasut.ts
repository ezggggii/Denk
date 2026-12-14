import { createHash, randomBytes } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariBul, cariler } from '../kartlar/cari.ts';
import { firmaOku } from '../kartlar/firma.ts';
import {
  GECIS_FATURA, aktarilanFaturalar, birimKodu, carileriAktar, denetim, faturalariAktar, stoklariAktar, yetki,
  type AktarilanFatura, type KartAktarimSonucu,
} from './gecis.ts';

/**
 * Paraşüt'ten API ile doğrudan aktarım (hizmet: genel.gecis). Paraşüt'ü kullanan işletme dosya indirip yüklemeden,
 * Paraşüt hesabıyla giriş yapıp carilerini, ürünlerini, satış ve alış faturalarını, kasa/banka bakiyelerini Denk'e alır.
 *
 * Kaynak: Paraşüt API v4 resmî belgesi (devhub.parasut.com, openapi.json 4.1.0, 14 Ara 2026 okundu):
 * - Adres https://api.parasut.com/v4/{firma_no}/..., JSON:API biçimi; listelerde page[number], page[size] (en çok 25),
 *   cevapta meta.total_pages; ilişkiler include= ile aynı cevapta "included" altında gelir.
 * - Giriş OAuth 2.0 Authorization Code + PKCE (S256 zorunlu), kapsam "openid offline_access". Masaüstü uygulaması
 *   sır taşımayan "public client" kullanır. Erişim jetonu expires_in (300 sn) kadar geçerli, yenileme jetonu 30 gün
 *   kullanılmazsa düşer. Kullanıcının Paraşüt'te "Uygulama Entegrasyonları" yetkisi yoksa istekler 403 döner.
 * - İstek sınırı pakete göre (10 saniyede ve ayda); dolunca HTTP 429 ve bekleme süresi döner.
 * - e-Fatura / e-Arşiv imzalı UBL'i /e_invoices/{id}/signed_ubl ve /e_archives/{id}/signed_ubl'den gelir; hazır değilse
 *   düz metin 404 ("signed ubl is not ready") döner ve Paraşüt arka planda hazırlar.
 *
 * Paraşüt ön muhasebe programıdır; yevmiye fişi API'si yoktur. Bu yüzden defter (açılış bakiyeleri, geçmiş fişler) mali
 * müşavirin programından gelir (e-Defter dosyası ya da bakiye listesi, src/gecis/gecis.ts). Paraşüt'ten gelenler: cari ve
 * ürün kartları, faturalar (e-belgeler özgün imzalı XML'iyle, kâğıt faturalar Paraşüt'teki tutarlarıyla), kasa/banka ve
 * cari bakiyeleri (açılıştan sonra mutabakat için). Jetonlar diske yazılmaz: aktarım tek oturumda biter.
 *
 * Mihsap: herkese açık API'si (mihsap.com/gelistiriciler, Postman koleksiyonları 14 Ara 2026 okundu) yalnız belge
 * yükleyip muhasebe verisini geri almak içindir (authenticate, syncFileUploadForEntegrasyon, banka PDF okuma); müşterinin
 * kayıtlarını dışarı veren bir ucu yoktur. Mihsap fişleri müşavirin defter programına (Luca, Zirve, Logo...) aktarır;
 * Mihsap kullanan işletmenin geçişi o programın e-Defter dosyalarıyla ve belgelerin UBL XML'leriyle yapılır.
 */

export const PARASUT = {
  api: 'https://api.parasut.com/v4',
  yetki: 'https://id.parasut.com/realms/parasut/protocol/openid-connect/auth',
  jeton: 'https://id.parasut.com/realms/parasut/protocol/openid-connect/token',
  kapsam: 'openid offline_access',
  sayfa: 25,
} as const;

// ───────────────────────── Giriş (OAuth 2.0 + PKCE) ─────────────────────────

export interface Pkce { dogrulayici: string; meydan: string; durum: string }
const b64url = (b: Uint8Array) => Buffer.from(b).toString('base64url');

/** PKCE çifti (RFC 7636): 32 rastgele bayttan 43 karakterlik doğrulayıcı ve onun SHA-256'sı (S256). */
export function pkceUret(rastgele: (n: number) => Uint8Array = randomBytes): Pkce {
  const dogrulayici = b64url(rastgele(32));
  return { dogrulayici, meydan: b64url(createHash('sha256').update(dogrulayici).digest()), durum: b64url(rastgele(16)) };
}

/** Kullanıcının tarayıcıda açacağı Paraşüt giriş adresi. Dönüş adresi masaüstünde yerel (http://127.0.0.1:port/...). */
export function yetkiAdresi(istemciNo: string, donus: string, p: Pkce): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: istemciNo, redirect_uri: donus, scope: PARASUT.kapsam, state: p.durum, code_challenge: p.meydan, code_challenge_method: 'S256' });
  return `${PARASUT.yetki}?${q}`;
}

export interface Jeton { erisim: string; yenileme?: string; /** ms (Date.now ölçeğinde) */ bitis: number }
type Getir = (adres: string, ayar?: RequestInit) => Promise<Response>;

async function jetonIstegi(f: Getir, govde: Record<string, string>, simdi: number): Promise<Jeton> {
  const r = await f(PARASUT.jeton, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(govde).toString() });
  const j = await r.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new DefterHatasi('PARASUT', `Paraşüt girişi başarısız (${r.status}${j.error ? `: ${j.error_description ?? j.error}` : ''})`);
  return { erisim: j.access_token, ...(j.refresh_token ? { yenileme: j.refresh_token } : {}), bitis: simdi + (j.expires_in ?? 300) * 1000 };
}

/** Girişten dönen kodu jetona çevirir. Gizli istemcide (sunucu) istemci sırrı da verilir. */
export function jetonAl(f: Getir, istemciNo: string, kod: string, donus: string, p: Pkce, donenDurum: string, o: { istemciSirri?: string; simdi?: number } = {}): Promise<Jeton> {
  if (donenDurum !== p.durum) throw new DefterHatasi('PARASUT', 'Giriş dönüşündeki durum (state) tutmuyor; işlem durduruldu');
  return jetonIstegi(f, { grant_type: 'authorization_code', client_id: istemciNo, code: kod, redirect_uri: donus, code_verifier: p.dogrulayici, ...(o.istemciSirri ? { client_secret: o.istemciSirri } : {}) }, o.simdi ?? Date.now());
}

export function jetonYenile(f: Getir, istemciNo: string, yenileme: string, o: { istemciSirri?: string; simdi?: number } = {}): Promise<Jeton> {
  return jetonIstegi(f, { grant_type: 'refresh_token', client_id: istemciNo, refresh_token: yenileme, ...(o.istemciSirri ? { client_secret: o.istemciSirri } : {}) }, o.simdi ?? Date.now());
}

// ───────────────────────── İstemci ─────────────────────────

export interface JsonApiKaynak { id: string; type: string; attributes: Record<string, unknown>; relationships?: Record<string, { data?: { id: string; type: string } | { id: string; type: string }[] | null }> }
export interface ParasutAyar {
  istemciNo: string; firmaNo: string; jeton: Jeton; istemciSirri?: string;
  getir?: Getir; bekle?: (ms: number) => Promise<void>; saat?: () => number;
  /** Jeton yenilenince çağrılır (oturum boyunca bellekte tutmak için). */
  jetonDegisti?: (j: Jeton) => void;
}

/** 429 cevabındaki bekleme süresi (ms): Retry-After başlığı, yoksa gövdedeki ilk saniye sayısı, yoksa 10 sn. */
export function beklemeSuresi(basliklar: Headers, govde: string): number {
  const ra = basliklar.get('retry-after');
  if (ra && /^\d+$/.test(ra.trim())) return Number(ra) * 1000;
  if (ra) { const t = Date.parse(ra); if (!Number.isNaN(t)) return Math.max(0, t - Date.now()); }
  const m = /(\d+)\s*(sn|saniye|sec|second|s\b)/i.exec(govde) ?? /"(?:retry_after|wait|seconds)"\s*:\s*(\d+)/i.exec(govde);
  return m ? Number(m[1]) * 1000 : 10_000;
}

export class ParasutIstemci {
  private jeton: Jeton;
  private readonly getir: Getir;
  private readonly bekle: (ms: number) => Promise<void>;
  private readonly saat: () => number;
  private readonly a: ParasutAyar;
  istekSayisi = 0;
  constructor(a: ParasutAyar) {
    this.a = a;
    if (!/^\d+$/.test(a.firmaNo)) throw new DefterHatasi('PARASUT', 'Paraşüt firma numarası sayı olmalı');
    this.jeton = a.jeton;
    this.getir = a.getir ?? ((u, o) => fetch(u, o));
    this.bekle = a.bekle ?? (ms => new Promise(r => setTimeout(r, ms)));
    this.saat = a.saat ?? Date.now;
  }

  private async yenile(): Promise<void> {
    if (!this.jeton.yenileme) throw new DefterHatasi('PARASUT', 'Paraşüt oturumu bitti; yeniden giriş yapın');
    this.jeton = await jetonYenile(this.getir, this.a.istemciNo, this.jeton.yenileme, { ...(this.a.istemciSirri ? { istemciSirri: this.a.istemciSirri } : {}), simdi: this.saat() });
    this.a.jetonDegisti?.(this.jeton);
  }

  /** Tek istek: jeton bitmek üzereyse önce yenilenir, 401'de bir kez yenilenip tekrarlanır, 429 ve 5xx'te beklenip tekrarlanır. */
  async istek(yol: string, sorgu: Record<string, string> = {}): Promise<Response> {
    const q = new URLSearchParams(sorgu).toString();
    const adres = `${PARASUT.api}/${this.a.firmaNo}${yol}${q ? `?${q}` : ''}`;
    let yenilendi = false, deneme = 0;
    for (;;) {
      if (this.jeton.bitis - 30_000 <= this.saat() && this.jeton.yenileme && !yenilendi) { await this.yenile(); yenilendi = true; }
      this.istekSayisi++;
      const r = await this.getir(adres, { headers: { Authorization: `Bearer ${this.jeton.erisim}`, Accept: 'application/json' } });
      if (r.status === 401 && !yenilendi) { await this.yenile(); yenilendi = true; continue; }
      if (r.status === 429 || r.status >= 500) {
        if (++deneme > 6) throw new DefterHatasi('PARASUT', `Paraşüt ${r.status} döndü, ${deneme - 1} kez denendi; daha sonra tekrar deneyin`);
        const govde = await r.text().catch(() => '');
        await this.bekle(r.status === 429 ? beklemeSuresi(r.headers, govde) : 2 ** deneme * 1000);
        continue;
      }
      if (r.status === 403) throw new DefterHatasi('PARASUT', 'Paraşüt erişimi reddetti (403): Paraşüt kullanıcınızın "Uygulama Entegrasyonları" yetkisi ya da paketinizin API izni yok');
      return r;
    }
  }

  /** Listenin bütün sayfaları; her kaynak, aynı sayfanın included kaynaklarıyla birlikte. */
  async *liste(kaynak: string, sorgu: Record<string, string> = {}): AsyncGenerator<{ veri: JsonApiKaynak; dahil: ReadonlyMap<string, JsonApiKaynak> }> {
    for (let sayfa = 1; ; sayfa++) {
      const r = await this.istek(`/${kaynak}`, { ...sorgu, 'page[number]': String(sayfa), 'page[size]': String(PARASUT.sayfa) });
      if (!r.ok) throw new DefterHatasi('PARASUT', `Paraşüt ${kaynak} listesi alınamadı (${r.status})`);
      const j = await r.json() as { data: JsonApiKaynak[]; included?: JsonApiKaynak[]; meta?: { total_pages?: number } };
      const dahil = new Map((j.included ?? []).map(x => [`${x.type}:${x.id}`, x]));
      for (const veri of j.data) yield { veri, dahil };
      if (!j.data.length || sayfa >= (j.meta?.total_pages ?? 1)) return;
    }
  }

  /** İmzalı UBL; Paraşüt henüz hazırlamadıysa undefined (Paraşüt arka planda hazırlar, sonra tekrar denenir). */
  async ubl(tur: 'e_invoices' | 'e_archives', id: string): Promise<string | undefined> {
    const r = await this.istek(`/${tur}/${encodeURIComponent(id)}/signed_ubl`);
    if (r.status === 404) return undefined;
    if (!r.ok) throw new DefterHatasi('PARASUT', `e-Belge XML'i alınamadı (${tur} ${id}: ${r.status})`);
    return r.text();
  }
}

// ───────────────────────── Çekme ─────────────────────────

export interface ParasutFatura { id: string; yon: 'satis' | 'alis'; a: Record<string, unknown>; cariId?: string; eBelge?: { tur: 'e_invoices' | 'e_archives' | 'e_smms'; id: string }; kalem: number }
export interface ParasutVerisi {
  firmaNo: string;
  cariler: JsonApiKaynak[]; urunler: JsonApiKaynak[]; hesaplar: JsonApiKaynak[]; faturalar: ParasutFatura[];
  /** Paraşüt fatura id → imzalı UBL */
  ubller: Map<string, string>;
  /** XML'i henüz hazır olmayan e-belgeli faturalar (Paraşüt id) */
  bekleyenUbl: string[];
  istek: number;
}

const ilisik = (k: JsonApiKaynak, ad: string) => { const d = k.relationships?.[ad]?.data; return d && !Array.isArray(d) ? d : undefined; };
const ilisikler = (k: JsonApiKaynak, ad: string) => { const d = k.relationships?.[ad]?.data; return Array.isArray(d) ? d : []; };
/** Şablon, tekrarlı ve iptal kayıtlar fatura değildir. */
const FATURA_TURLERI = new Set(['invoice', 'export', 'refund', 'purchase_bill']);

export async function parasuttanCek(ist: ParasutIstemci, firmaNo: string, o: { ubl?: boolean; ilerleme?: (ileti: string) => void } = {}): Promise<ParasutVerisi> {
  const topla = async (kaynak: string, sorgu: Record<string, string> = {}) => { const x: { veri: JsonApiKaynak; dahil: ReadonlyMap<string, JsonApiKaynak> }[] = []; for await (const k of ist.liste(kaynak, sorgu)) x.push(k); o.ilerleme?.(`${kaynak}: ${x.length}`); return x; };
  const cariler = (await topla('contacts')).map(x => x.veri);
  const urunler = (await topla('products')).map(x => x.veri);
  const hesaplar = (await topla('accounts')).map(x => x.veri);
  const faturalar: ParasutFatura[] = [];
  const ekle = (yon: 'satis' | 'alis', cariAdi: string) => ({ veri, dahil: _d }: { veri: JsonApiKaynak; dahil: ReadonlyMap<string, JsonApiKaynak> }) => {
    if (!FATURA_TURLERI.has(String(veri.attributes.item_type))) return;
    const e = ilisik(veri, 'active_e_document');
    faturalar.push({
      id: veri.id, yon, a: veri.attributes, kalem: ilisikler(veri, 'details').length,
      ...(ilisik(veri, cariAdi) ? { cariId: ilisik(veri, cariAdi)!.id } : {}),
      ...(e && (e.type === 'e_invoices' || e.type === 'e_archives' || e.type === 'e_smms') ? { eBelge: { tur: e.type, id: e.id } } : {}),
    });
  };
  (await topla('sales_invoices', { include: 'details,active_e_document', sort: 'issue_date' })).forEach(ekle('satis', 'contact'));
  (await topla('purchase_bills', { include: 'details,active_e_document', sort: 'issue_date' })).forEach(ekle('alis', 'supplier'));
  const ubller = new Map<string, string>(), bekleyenUbl: string[] = [];
  if (o.ubl !== false) {
    for (const f of faturalar) {
      if (!f.eBelge || f.eBelge.tur === 'e_smms') continue;
      const x = await ist.ubl(f.eBelge.tur, f.eBelge.id);
      if (x) ubller.set(f.id, x); else bekleyenUbl.push(f.id);
    }
    o.ilerleme?.(`e-belge XML: ${ubller.size}, bekleyen ${bekleyenUbl.length}`);
  }
  return { firmaNo, cariler, urunler, hesaplar, faturalar, ubller, bekleyenUbl, istek: ist.istekSayisi };
}

// ───────────────────────── Denk'e yazma ─────────────────────────

/**
 * JSON sayısını kuruşa çevirir; ikili kayan nokta yuvarlamasına düşmeden ondalık metinden okur (1.005 → 1,01).
 * Üçüncü ondalık sıfırdan uzağa yuvarlanır (esnekTutar ile aynı kural).
 */
export function sayiKurus(n: unknown): Kurus {
  if (n === null || n === undefined || n === '') return 0n;
  let s = typeof n === 'number' ? (Number.isFinite(n) ? (Math.abs(n) < 1e-6 && n !== 0 ? n.toFixed(8) : String(n)) : 'x') : String(n).trim();
  if (/e/i.test(s)) s = Number(s).toFixed(8);
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new DefterHatasi('PARASUT', `Paraşüt tutarı okunamadı: ${String(n)}`);
  const kesir = (m[3] ?? '').padEnd(3, '0');
  let k = BigInt(m[2]!) * 100n + BigInt(kesir.slice(0, 2));
  if (Number(kesir[2]) >= 5) k += 1n;
  return m[1] ? -k : k;
}

const yazi = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

export interface ParasutAktarimSonucu {
  cariler: KartAktarimSonucu; stoklar: KartAktarimSonucu & { stokTutari: Kurus; uyarilar: string[] };
  efatura: { eklenen: number; atlanan: number; hatalar: { dosya: string; hata: string }[] };
  kagitFatura: { eklenen: number; atlanan: number };
  bekleyenUbl: number;
  /** Açılıştan sonra mutabakat için: Paraşüt'teki kasa/banka ve cari bakiyeleri (TL karşılığı). */
  kasaBanka: { ad: string; tur: 'kasa' | 'banka'; paraBirimi: string; bakiye: Kurus; iban?: string }[];
  cariBakiyeleri: { cariKodu?: string; unvan: string; bakiyeTL: Kurus }[];
  uyarilar: string[];
}

/**
 * Çekilen Paraşüt verisini Denk'e yazar. Cari ve stoklar Denk'in kendi Excel geçiş kurallarından geçer (aynı vergi
 * numaralı cari, aynı kodlu stok atlanır; hatalı satır varsa o tür hiç yazılmaz). e-Belgeli faturalar imzalı UBL'leriyle
 * faturalariAktar'a gider; e-belgesi olmayan (kâğıt) faturalar Paraşüt'teki tutarlarıyla saklanır. Faturalar deftere
 * yazılmaz (defter müşavirin programından gelir). Tekrar çalıştırmak güvenlidir: daha önce gelen hiçbir şey ikilenmez,
 * XML'i sonradan hazırlanan e-belgeler ikinci çalıştırmada gelir.
 *
 * `acilisTarihi` verilirse stok takibi açık ürünlerin Paraşüt'teki güncel miktarı o tarihte açılış girişi olur; birim
 * maliyet olarak Paraşüt'ün son alış fiyatı (buying_price_in_trl) alınır. Bu VUK 274'teki maliyet bedeli değil, yaklaşık
 * değerdir: uyarı verilir, mali müşavir kontrol eder (sorular: parasut-stok-maliyet).
 */
export function parasutAktar(depo: TamDepo, v: ParasutVerisi, kim: Kullanici, o: { acilisTarihi?: string } = {}, zaman = new Date()): ParasutAktarimSonucu {
  yetki(kim);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Önce firma kartı doldurulmalı');
  const uyarilar: string[] = [];

  // Cariler: Denk'in sütun adlarıyla tablo kurulur, geçiş kuralları aynen uygulanır.
  const cariTablo: string[][] = [['Unvan', 'Vergi No', 'Vergi Dairesi', 'Tür', 'İl', 'İlçe', 'Adres', 'E-posta', 'Telefon', 'IBAN']];
  // Vergi numarası olmayan cari (ör. nihai tüketici) tekrar çalıştırmada unvanından tanınır; ikinci kez açılmaz.
  const unvanlar = new Set(cariler(depo, true).map(x => x.unvan));
  const vknsizAtlanan: { satir: number; neden: string }[] = [];
  for (const c of v.cariler) {
    const a = c.attributes;
    if (!yazi(a.tax_number) && unvanlar.has(yazi(a.name))) { vknsizAtlanan.push({ satir: 0, neden: `${yazi(a.name)} zaten var` }); continue; }
    cariTablo.push([yazi(a.name), yazi(a.tax_number).replace(/\s/g, ''), yazi(a.tax_office), a.account_type === 'supplier' ? 'Tedarikçi' : 'Müşteri', yazi(a.city), yazi(a.district), yazi(a.address), yazi(a.email), yazi(a.phone), yazi(a.iban).replace(/\s/g, '')]);
  }
  const cs0 = cariTablo.length > 1 ? carileriAktar(depo, cariTablo, kim, {}, zaman) : { eklenen: 0, atlanan: [], hatalar: [] };
  const cs: KartAktarimSonucu = { ...cs0, atlanan: [...cs0.atlanan, ...vknsizAtlanan] };
  // Paraşüt cari id → Denk carisi (vergi no, yoksa unvan)
  const cariKodu = (id?: string) => {
    const c = id ? v.cariler.find(x => x.id === id) : undefined;
    if (!c) return undefined;
    const vkn = yazi(c.attributes.tax_number).replace(/\s/g, '');
    return (vkn ? cariBul(depo, vkn) : undefined) ?? cariler(depo).find(x => x.unvan === yazi(c.attributes.name));
  };

  // Stoklar
  const stokTablo: string[][] = [['Stok Kodu', 'Stok Adı', 'Birim', 'KDV Oranı', 'Barkod', 'Satış Fiyatı', 'Miktar', 'Birim Maliyet']];
  let maliyetliStok = 0;
  for (const u of v.urunler) {
    const a = u.attributes;
    let birim = yazi(a.unit) || 'adet';
    if (!birimKodu(birim)) { uyarilar.push(`${yazi(a.name)}: Paraşüt birimi "${birim}" tanınmadı, adet yazıldı`); birim = 'adet'; }
    const satis = a.currency && a.currency !== 'TRL' ? a.list_price_in_trl : a.list_price;
    let miktar = '', maliyet = '';
    if (o.acilisTarihi && a.inventory_tracking && Number(a.stock_count) > 0) {
      const m = sayiKurus(a.buying_price_in_trl);
      if (m > 0n) { miktar = yazi(a.stock_count).replace('.', ','); maliyet = (Number(m) / 100).toFixed(2).replace('.', ','); maliyetliStok++; }
      else uyarilar.push(`${yazi(a.name)}: Paraşüt'te ${yazi(a.stock_count)} adet var ama alış fiyatı yok; açılış miktarı girilmedi`);
    }
    stokTablo.push([yazi(a.code), yazi(a.name), birim, yazi(a.vat_rate ?? 20), yazi(a.barcode), satis !== undefined && satis !== null && Number(satis) > 0 ? (Number(sayiKurus(satis)) / 100).toFixed(2).replace('.', ',') : '', miktar, maliyet]);
  }
  if (maliyetliStok) uyarilar.push(`${maliyetliStok} ürünün açılış maliyeti Paraşüt'ün son alış fiyatından alındı; VUK 274 maliyet bedeli için mali müşavir kontrol etmeli`);
  const ss = v.urunler.length ? stoklariAktar(depo, stokTablo, kim, o.acilisTarihi ? { acilisTarihi: o.acilisTarihi } : {}, zaman) : { eklenen: 0, atlanan: [], hatalar: [], stokTutari: 0n, uyarilar: [] };

  // e-Belgeli faturalar: özgün imzalı XML
  const xmller = [...v.ubller.entries()].map(([id, xml]) => ({ ad: `parasut-${id}.xml`, icerik: xml }));
  const ef = xmller.length ? faturalariAktar(depo, xmller, kim, zaman) : { eklenen: 0, atlanan: [], hatalar: [], acilanCari: [] };

  // e-Belgesi olmayan faturalar
  const kagit = { eklenen: 0, atlanan: 0 };
  const varOlan = new Set(aktarilanFaturalar(depo).map(f => f.anahtar));
  depo.islemde(() => {
    for (const f of v.faturalar) {
      if (f.eBelge) continue;
      const a = f.a;
      const no = yazi(a.invoice_no) || `${yazi(a.invoice_series)}${yazi(a.invoice_id)}` || `PARASUT-${f.id}`;
      const cari = cariKodu(f.cariId);
      const karsiVkn = cari?.vergiNo ?? '';
      const saticiVkn = f.yon === 'satis' ? firma.vergiNo : karsiVkn;
      const anahtar = `${f.yon}:${saticiVkn}:${no.toUpperCase()}`;
      if (varOlan.has(anahtar)) { kagit.atlanan++; continue; }
      const odenecek = sayiKurus(a.net_total), kdv = sayiKurus(a.total_vat);
      const matrah = a.before_taxes_total !== undefined && a.before_taxes_total !== null ? sayiKurus(a.before_taxes_total)
        : odenecek - kdv - sayiKurus(a.total_excise_duty) - sayiKurus(a.total_communications_tax) + sayiKurus(a.total_vat_withholding);
      const kayit: AktarilanFatura = {
        anahtar, yon: f.yon, ettn: '', no, tarih: yazi(a.issue_date), senaryo: 'KAGIT', tip: a.item_type === 'refund' ? 'IADE' : a.item_type === 'export' ? 'IHRACAT' : 'SATIS',
        paraBirimi: a.currency === 'TRL' || !a.currency ? 'TRY' : yazi(a.currency),
        saticiVkn, saticiUnvan: f.yon === 'satis' ? firma.unvan : cari?.unvan ?? '', aliciVkn: f.yon === 'satis' ? karsiVkn : firma.vergiNo, aliciUnvan: f.yon === 'satis' ? cari?.unvan ?? '' : firma.unvan,
        ...(cari ? { cariKodu: cari.kod } : {}),
        matrah, kdv, tevkifat: sayiKurus(a.total_vat_withholding), odenecek, kalem: f.kalem,
        ozet: createHash('sha256').update(JSON.stringify(a)).digest('hex'), xml: '', aktaran: `${kim.ad} (${kim.rol}), Paraşüt #${f.id}`, zaman: zaman.toISOString(),
      };
      depo.kartYaz(GECIS_FATURA, anahtar, kayit);
      varOlan.add(anahtar);
      kagit.eklenen++;
    }
    denetim(depo, kim, 'geçiş: Paraşüt', `firma ${v.firmaNo}: ${cs.eklenen} cari, ${ss.eklenen} stok, ${ef.eklenen} e-belge, ${kagit.eklenen} kâğıt fatura, ${v.bekleyenUbl.length} XML bekliyor`, zaman);
  });
  if (v.bekleyenUbl.length) uyarilar.push(`${v.bekleyenUbl.length} e-belgenin XML'ini Paraşüt henüz hazırlamadı; birkaç dakika sonra aktarımı tekrarlayın (gelenler ikilenmez)`);

  const kasaBanka = v.hesaplar.filter(h => h.attributes.account_type === 'cash' || h.attributes.account_type === 'bank').filter(h => !h.attributes.archived).map(h => ({
    ad: yazi(h.attributes.name), tur: h.attributes.account_type === 'cash' ? 'kasa' as const : 'banka' as const, paraBirimi: h.attributes.currency === 'TRL' ? 'TRY' : yazi(h.attributes.currency), bakiye: sayiKurus(h.attributes.balance),
    ...(yazi(h.attributes.iban) ? { iban: yazi(h.attributes.iban).replace(/\s/g, '') } : {}),
  }));
  const cariBakiyeleri = v.cariler.filter(c => sayiKurus(c.attributes.trl_balance) !== 0n).map(c => { const d = cariKodu(c.id); return { ...(d ? { cariKodu: d.kod } : {}), unvan: yazi(c.attributes.name), bakiyeTL: sayiKurus(c.attributes.trl_balance) }; });
  return {
    cariler: cs, stoklar: { ...ss, uyarilar: ss.uyarilar }, efatura: { eklenen: ef.eklenen, atlanan: ef.atlanan.length, hatalar: ef.hatalar }, kagitFatura: kagit,
    bekleyenUbl: v.bekleyenUbl.length, kasaBanka, cariBakiyeleri, uyarilar,
  };
}
