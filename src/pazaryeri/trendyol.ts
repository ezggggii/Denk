/**
 * Trendyol satıcı API istemcisi (hizmet: entegrasyon.pazaryeri, rakip eksiği R17).
 *
 * Kaynak: developers.trendyol.com (okundu 11.12.2026):
 *  - Kimlik: Basic (API anahtarı : API gizli anahtarı). Bilgiler satıcı panelinde Hesap Bilgilerim > Entegrasyon Bilgileri'nde,
 *    yalnız ana yönetici (admin) girişinde görünür. Canlı ve test bilgileri farklıdır.
 *  - Her istekte User-Agent zorunlu: "<Satıcı Id> - SelfIntegration" (satıcının kendi yazılımı) ya da "<Satıcı Id> - <Firma>";
 *    yoksa 403. Aynı uca 10 saniyede 50'den çok istek 429 döner.
 *  - Canlı https://apigw.trendyol.com, test https://stageapigw.trendyol.com (test ortamı sabit çıkış IP'si yetkisi ister).
 *  - Sipariş paketleri: GET /integration/order/sellers/{id}/v2/orders (15.10.2026'dan beri zorunlu v2). Tarih aralığı en çok
 *    2 hafta, yalnız son 1 ay sorgulanır, sayfa en çok 200.
 *  - Cari hesap ekstresi: GET /integration/finance/che/sellers/{id}/settlements ve /otherfinancials; aralık en çok 15 gün,
 *    sayfa 500 ya da 1000.
 *  - Fatura bağlantısı: POST /integration/sellers/{id}/seller-invoice-links (201; 409 = pakette zaten fatura var).
 *
 * Gerçek hesapla denenmedi; sınamalar belgelerdeki alan adlarıyla kurulmuş sahte sunucuyla yapılır.
 */

export interface TrendyolAyari {
  saticiId: string;
  apiAnahtari: string;
  apiSirri: string;
  ortam?: 'test' | 'canli';
  /** User-Agent'taki ad; satıcının kendi bilgisayarında kendi anahtarıyla çalıştığı için varsayılan SelfIntegration */
  entegrasyonAdi?: string;
  fetch?: typeof fetch;
  zamanAsimiMs?: number;
  /** 429'da bekleme (testte anında) */
  bekle?: (ms: number) => Promise<void>;
}

export interface TrendyolAdres {
  fullName?: string; firstName?: string; lastName?: string; company?: string;
  fullAddress?: string; address1?: string; city?: string; district?: string; countryCode?: string;
  taxOffice?: string; taxNumber?: string;
}
export interface TrendyolSatir {
  lineId?: number;
  quantity: number;
  productName: string;
  stockCode?: string;
  barcode?: string;
  /** KDV dahil birim satış fiyatı */
  lineUnitPrice?: number;
  /** KDV dahil indirimsiz satır toplamı */
  lineGrossAmount?: number;
  lineSellerDiscount?: number;
  lineTyDiscount?: number;
  lineTotalDiscount?: number;
  vatRate: number;
  commission?: number;
  orderLineItemStatusName?: string;
}
export interface TrendyolPaketi {
  shipmentPackageId: number;
  orderNumber: string;
  /** Milisaniye; Trendyol'a göre GMT+3 */
  orderDate: number;
  status: string;
  shipmentPackageStatus?: string;
  customerId?: number;
  customerFirstName?: string;
  customerLastName?: string;
  customerEmail?: string;
  taxNumber?: string;
  identityNumber?: string;
  commercial?: boolean;
  currencyCode?: string;
  invoiceAddress?: TrendyolAdres;
  lines: TrendyolSatir[];
  packageTotalPrice?: number;
  lastModifiedDate?: number;
  cargoTrackingNumber?: string | number;
}
export interface TrendyolFinans {
  id: string;
  transactionDate: number;
  transactionType: string;
  description?: string;
  debt?: number;
  credit?: number;
  commissionRate?: number;
  commissionAmount?: number;
  sellerRevenue?: number;
  orderNumber?: string;
  shipmentPackageId?: number;
  paymentOrderId?: number;
  paymentDate?: number;
  receiptId?: number;
}

export class TrendyolHatasi extends Error {
  readonly kod: number;
  constructor(kod: number, mesaj: string) { super(mesaj); this.name = 'TrendyolHatasi'; this.kod = kod; }
}

const GUN = 86_400_000;
export const SIPARIS_ARALIGI = 14 * GUN;
export const FINANS_ARALIGI = 15 * GUN;
export const SETTLEMENT_TURLERI = ['Sale', 'Return', 'Discount', 'DiscountCancel', 'Coupon', 'CouponCancel', 'ProvisionPositive', 'ProvisionNegative', 'ManualRefund', 'ManualRefundCancel'];
export const DIGER_FINANS_TURLERI = ['PaymentOrder', 'DeductionInvoices', 'ReturnInvoice', 'CommissionAgreementInvoice', 'Stoppage', 'CashAdvance', 'WireTransfer', 'IncomingTransfer'];

/** Trendyol'un ondalık TL tutarını kuruşa çevirir (kayan nokta hatası olmadan). */
export function kurusa(x: number | undefined): bigint {
  if (x === undefined || x === null || !Number.isFinite(x)) return 0n;
  const [t, k = ''] = Math.abs(x).toFixed(2).split('.');
  const v = BigInt(t!) * 100n + BigInt(k.padEnd(2, '0'));
  return x < 0 ? -v : v;
}

export class TrendyolIstemci {
  readonly saticiId: string;
  private readonly kok: string;
  private readonly yetki: string;
  private readonly ua: string;
  private readonly f: typeof fetch;
  private readonly sure: number;
  private readonly bekle: (ms: number) => Promise<void>;

  constructor(a: TrendyolAyari) {
    if (!/^\d{1,15}$/.test(a.saticiId ?? '')) throw new TrendyolHatasi(0, 'Trendyol satıcı ID sayı olmalı');
    if (!a.apiAnahtari?.trim() || !a.apiSirri?.trim()) throw new TrendyolHatasi(0, 'Trendyol API anahtarı ve gizli anahtarı verilmedi');
    const ad = a.entegrasyonAdi ?? 'SelfIntegration';
    if (!/^[A-Za-z0-9]{1,30}$/.test(ad)) throw new TrendyolHatasi(0, 'Entegrasyon adı en çok 30 harf ya da rakam olmalı');
    this.saticiId = a.saticiId;
    this.kok = a.ortam === 'canli' ? 'https://apigw.trendyol.com' : 'https://stageapigw.trendyol.com';
    this.yetki = `Basic ${Buffer.from(`${a.apiAnahtari.trim()}:${a.apiSirri.trim()}`).toString('base64')}`;
    this.ua = `${a.saticiId} - ${ad}`;
    this.f = a.fetch ?? fetch;
    this.sure = a.zamanAsimiMs ?? 30_000;
    this.bekle = a.bekle ?? (ms => new Promise(r => setTimeout(r, ms)));
  }

  private async istek(yol: string, secenek: RequestInit = {}): Promise<Response> {
    for (let deneme = 0; ; deneme++) {
      const h = new Headers(secenek.headers);
      h.set('Authorization', this.yetki);
      h.set('User-Agent', this.ua);
      h.set('Accept', 'application/json');
      const r = await this.f(this.kok + yol, { ...secenek, headers: h, signal: AbortSignal.timeout(this.sure) });
      // Hız sınırı: 10 saniyelik pencere; 3 kez beklenip yeniden denenir.
      if (r.status === 429 && deneme < 3) { await r.body?.cancel().catch(() => {}); await this.bekle(10_000 * (deneme + 1)); continue; }
      return r;
    }
  }

  private async hata(r: Response, is: string): Promise<TrendyolHatasi> {
    const metin = (await r.text().catch(() => '')).trim();
    let ayrinti = metin.slice(0, 300);
    try {
      const j = JSON.parse(metin) as { errors?: { message?: string; key?: string }[]; message?: string; exception?: string };
      ayrinti = j.errors?.map(e => e.message ?? e.key).filter(Boolean).join('; ') || j.message || j.exception || ayrinti;
    } catch { /* düz metin */ }
    const neden = r.status === 401 ? 'API anahtarı ya da gizli anahtar hatalı'
      : r.status === 403 ? 'erişim reddedildi (anahtar yetkisi ya da User-Agent)'
      : r.status === 503 && this.kok.includes('stage') ? 'test ortamı bu bilgisayarın IP adresine yetki vermemiş' : '';
    return new TrendyolHatasi(r.status, `Trendyol ${is} ${r.status}${neden ? ` (${neden})` : ''}${ayrinti ? `: ${ayrinti}` : ''}`);
  }

  private async json<T>(yol: string, is: string): Promise<T> {
    const r = await this.istek(yol);
    if (!r.ok) throw await this.hata(r, is);
    return await r.json() as T;
  }

  /** [bas, bit] aralığındaki paketler; 2 haftalık parçalarla, sayfa sayfa (son değişiklik tarihine göre). */
  async paketler(bas: Date, bit: Date, status?: string): Promise<TrendyolPaketi[]> {
    const l: TrendyolPaketi[] = [];
    for (let b = bas.getTime(); b < bit.getTime(); b += SIPARIS_ARALIGI) {
      const s = Math.min(b + SIPARIS_ARALIGI, bit.getTime());
      for (let page = 0; ; page++) {
        const q = new URLSearchParams({ startDate: String(b), endDate: String(s), page: String(page), size: '200', orderByField: 'PackageLastModifiedDate', orderByDirection: 'ASC', ...(status ? { status } : {}) });
        const j = await this.json<{ content?: TrendyolPaketi[]; totalPages?: number }>(`/integration/order/sellers/${this.saticiId}/v2/orders?${q}`, 'sipariş çekme');
        l.push(...(j.content ?? []));
        if (page + 1 >= (j.totalPages ?? 1) || !j.content?.length) break;
      }
    }
    // Aynı paket iki parçada gelebilir (son değişiklik sınırda): sonuncusu kalır.
    return [...new Map(l.map(p => [p.shipmentPackageId, p])).values()];
  }

  /** Cari hesap ekstresi; 15 günlük parçalarla. */
  async finans(tur: 'settlements' | 'otherfinancials', bas: Date, bit: Date, turler: string[]): Promise<TrendyolFinans[]> {
    const l: TrendyolFinans[] = [];
    for (let b = bas.getTime(); b < bit.getTime(); b += FINANS_ARALIGI) {
      const s = Math.min(b + FINANS_ARALIGI, bit.getTime());
      for (let page = 0; ; page++) {
        const q = new URLSearchParams({ startDate: String(b), endDate: String(s), page: String(page), size: '500', transactionTypes: turler.join(',') });
        const j = await this.json<{ content?: TrendyolFinans[]; totalPages?: number }>(`/integration/finance/che/sellers/${this.saticiId}/${tur}?${q}`, 'cari hesap ekstresi');
        l.push(...(j.content ?? []));
        if (page + 1 >= (j.totalPages ?? 1) || !j.content?.length) break;
      }
    }
    return [...new Map(l.map(x => [String(x.id), x])).values()];
  }

  /** Kesilen e-Arşiv/e-Fatura bağlantısını pakete bildirir. 409 (zaten bildirildi) başarı sayılır. */
  async faturaLinki(g: { shipmentPackageId: number; invoiceLink: string; invoiceNumber?: string; invoiceDateTime?: number }): Promise<'gonderildi' | 'zaten-var'> {
    if (!/^https:\/\//.test(g.invoiceLink)) throw new TrendyolHatasi(0, 'Fatura bağlantısı https ile başlamalı');
    if (g.invoiceNumber && !/^[A-Za-z0-9]{3}20[2-9]\d{10}$/.test(g.invoiceNumber)) throw new TrendyolHatasi(0, `Fatura numarası GİB biçiminde değil: ${g.invoiceNumber}`);
    const r = await this.istek(`/integration/sellers/${this.saticiId}/seller-invoice-links`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(g),
    });
    if (r.status === 409) { await r.body?.cancel().catch(() => {}); return 'zaten-var'; }
    if (!r.ok) throw await this.hata(r, 'fatura bağlantısı');
    await r.body?.cancel().catch(() => {});
    return 'gonderildi';
  }
}
