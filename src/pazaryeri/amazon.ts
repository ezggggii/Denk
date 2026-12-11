import type { OrtakPaket, PaketKaynagi } from './pazaryeri.ts';
import { HttpKatmani, PazaryeriHatasi, kurusaMetin, oranBul, tlSayi, type HttpAyari } from './ortakIstemci.ts';

/**
 * Amazon Selling Partner API (SP-API) sipariş istemcisi (hizmet: satis.pazaryeri).
 *
 * Kaynak: SP-API Orders v0 modeli (github.com/amzn/selling-partner-api-models, models/orders-api-model/ordersV0.json,
 * okundu 11.12.2026):
 *  - GET /orders/v0/orders: MarketplaceIds (Türkiye A33AVAJ2PDY3EV), LastUpdatedAfter/LastUpdatedBefore (ISO 8601),
 *    MaxResultsPerPage (en çok 100), NextToken. Yanıt payload.Orders[], payload.NextToken. Hız: 0,0167 istek/sn, 20 birikim.
 *  - GET /orders/v0/orders/{orderId}/orderItems: payload.OrderItems[] (SellerSKU, Title, QuantityOrdered, ItemPrice, ItemTax,
 *    PromotionDiscount, PromotionDiscountTax), payload.NextToken.
 *  - OrderStatus: Pending, Unshipped, PartiallyShipped, Shipped, Canceled, Unfulfillable, InvoiceUnconfirmed, PendingAvailability.
 *  - Kimlik: Login with Amazon yenileme belirteci (refresh token) ile POST https://api.amazon.com/auth/o2/token
 *    (grant_type=refresh_token) alınan erişim belirteci x-amz-access-token başlığında. Avrupa ucu sellingpartnerapi-eu.amazon.com,
 *    deneme ucu sandbox.sellingpartnerapi-eu.amazon.com.
 * Alıcı adı ve vergi numarası kısıtlı veri (RDT ister); bu istemci istemez, alıcı nihai tüketici sayılır.
 * Varsayım (SMMM'ye soruluyor): Avrupa pazarlarında ItemPrice KDV dahildir, ItemTax içindeki KDV'dir; oran bu ikisinden bulunur.
 * Gerçek hesapla denenmedi; sınama sahte sunucuyla.
 */
export const AMAZON_TR = 'A33AVAJ2PDY3EV';
export interface AmazonAyari extends HttpAyari {
  istemciKimligi: string; istemciSirri: string; yenilemeBelirteci: string;
  ortam?: 'test' | 'canli'; pazar?: string;
}
interface Para { CurrencyCode?: string; Amount?: string }
export interface AmazonSiparis { AmazonOrderId: string; PurchaseDate: string; LastUpdateDate: string; OrderStatus: string; OrderTotal?: Para; IsBusinessOrder?: boolean; ShippingAddress?: { City?: string; County?: string; CountryCode?: string } }
export interface AmazonKalem { OrderItemId: string; SellerSKU?: string; ASIN?: string; Title?: string; QuantityOrdered: number; ItemPrice?: Para; ItemTax?: Para; PromotionDiscount?: Para; PromotionDiscountTax?: Para }

const DURUM: Record<string, string> = {
  Pending: 'Created', PendingAvailability: 'Created', Unshipped: 'Picking', PartiallyShipped: 'Picking',
  Shipped: 'Shipped', InvoiceUnconfirmed: 'Shipped', Canceled: 'Cancelled', Unfulfillable: 'UnSupplied',
};

/** Amazon siparişini ortak pakete çevirir. Satır tutarı ItemPrice (KDV dahil, miktar toplamı), satıcı indirimi PromotionDiscount. */
export function amazonPaketi(o: AmazonSiparis, kalemler: AmazonKalem[]): OrtakPaket {
  return {
    shipmentPackageId: o.AmazonOrderId, orderNumber: o.AmazonOrderId, orderDate: Date.parse(o.PurchaseDate), lastModifiedDate: Date.parse(o.LastUpdateDate),
    status: DURUM[o.OrderStatus] ?? o.OrderStatus, currencyCode: o.OrderTotal?.CurrencyCode ?? 'TRY', commercial: o.IsBusinessOrder === true,
    ...(o.ShippingAddress ? { invoiceAddress: { ...(o.ShippingAddress.City ? { city: o.ShippingAddress.City } : {}), ...(o.ShippingAddress.County ? { district: o.ShippingAddress.County } : {}), countryCode: o.ShippingAddress.CountryCode ?? 'TR' } } : {}),
    lines: kalemler.filter(k => k.QuantityOrdered > 0).map(k => {
      const dahil = kurusaMetin(k.ItemPrice?.Amount);
      return {
        quantity: k.QuantityOrdered, productName: k.Title ?? k.SellerSKU ?? k.ASIN ?? 'Amazon ürünü', ...(k.SellerSKU ? { stockCode: k.SellerSKU } : {}),
        lineGrossAmount: tlSayi(dahil), lineSellerDiscount: tlSayi(kurusaMetin(k.PromotionDiscount?.Amount)),
        vatRate: oranBul(dahil, kurusaMetin(k.ItemTax?.Amount)),
      };
    }),
  };
}

export class AmazonIstemci implements PaketKaynagi {
  readonly pazaryeri = 'amazon' as const;
  private readonly kok: string;
  private readonly http: HttpKatmani;
  private belirtec?: { deger: string; bitis: number };
  private readonly a: AmazonAyari;
  constructor(a: AmazonAyari) {
    this.a = a;
    if (!a.istemciKimligi?.trim() || !a.istemciSirri?.trim() || !a.yenilemeBelirteci?.trim()) throw new PazaryeriHatasi(0, 'Amazon LWA istemci kimliği, sırrı ve yenileme belirteci verilmeli');
    this.kok = a.ortam === 'canli' ? 'https://sellingpartnerapi-eu.amazon.com' : 'https://sandbox.sellingpartnerapi-eu.amazon.com';
    this.http = new HttpKatmani('Amazon', a, 60_000);
  }
  private async erisim(): Promise<string> {
    if (this.belirtec && this.belirtec.bitis > Date.now() + 60_000) return this.belirtec.deger;
    const j = await this.http.json<{ access_token: string; expires_in: number }>('https://api.amazon.com/auth/o2/token', 'giriş', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.a.yenilemeBelirteci, client_id: this.a.istemciKimligi, client_secret: this.a.istemciSirri }).toString(),
    });
    this.belirtec = { deger: j.access_token, bitis: Date.now() + j.expires_in * 1000 };
    return j.access_token;
  }
  private async al<T>(yol: string, is: string): Promise<T> {
    return this.http.json<T>(this.kok + yol, is, { headers: { 'x-amz-access-token': await this.erisim(), Accept: 'application/json' } });
  }
  async siparisler(bas: Date, bit: Date): Promise<AmazonSiparis[]> {
    const l: AmazonSiparis[] = [];
    // LastUpdatedBefore şimdiden en az 2 dakika önce olmalı.
    const ust = new Date(Math.min(bit.getTime(), Date.now() - 3 * 60_000));
    let sonraki: string | undefined;
    do {
      const q = new URLSearchParams(sonraki ? { MarketplaceIds: this.a.pazar ?? AMAZON_TR, NextToken: sonraki }
        : { MarketplaceIds: this.a.pazar ?? AMAZON_TR, LastUpdatedAfter: bas.toISOString(), LastUpdatedBefore: ust.toISOString(), MaxResultsPerPage: '100' });
      const j = await this.al<{ payload?: { Orders?: AmazonSiparis[]; NextToken?: string } }>(`/orders/v0/orders?${q}`, 'sipariş çekme');
      l.push(...(j.payload?.Orders ?? []));
      sonraki = j.payload?.NextToken;
    } while (sonraki);
    return l;
  }
  async kalemler(siparisNo: string): Promise<AmazonKalem[]> {
    const l: AmazonKalem[] = [];
    let sonraki: string | undefined;
    do {
      const q = sonraki ? `?${new URLSearchParams({ NextToken: sonraki })}` : '';
      const j = await this.al<{ payload?: { OrderItems?: AmazonKalem[]; NextToken?: string } }>(`/orders/v0/orders/${encodeURIComponent(siparisNo)}/orderItems${q}`, 'sipariş kalemleri');
      l.push(...(j.payload?.OrderItems ?? []));
      sonraki = j.payload?.NextToken;
    } while (sonraki);
    return l;
  }
  async paketler(bas: Date, bit: Date): Promise<OrtakPaket[]> {
    const r: OrtakPaket[] = [];
    for (const o of await this.siparisler(bas, bit)) r.push(amazonPaketi(o, await this.kalemler(o.AmazonOrderId)));
    return r;
  }
}
