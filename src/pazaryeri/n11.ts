import type { OrtakPaket, PaketKaynagi } from './pazaryeri.ts';
import { HttpKatmani, PazaryeriHatasi, kurusaMetin, tlSayi, type HttpAyari } from './ortakIstemci.ts';

/**
 * n11 REST sipariş istemcisi (hizmet: satis.pazaryeri).
 *
 * Bilinenler (ikincil kaynaklar, okundu 11.12.2026; resmî belge developer.n11.com bulut ortamından açılamıyor):
 *  - Kök https://api.n11.com; kimlik başlıkları appkey ve appsecret (satıcı panelinde API anahtarı).
 *  - Paket listesi tarihleri epoch milisaniye (Türkiye saati); tarih verilmezse son 15 gün, daha uzun aralık 15 güne kırpılır.
 *  - Sayfa 0'dan başlar, yanıtta totalPages; sayfada 100 paket. content boşsa durulur. Sipariş listesi dakikada 1.000 istek.
 *  - Paket durumları Created, Picking, Shipped, Delivered (Trendyol sözlüğüyle aynı).
 * DOĞRULANACAK: N11_UCLAR ve n11Paketi alan adları resmî belgeyle karşılaştırılacak (sorulacaklar: pazaryeri-hb-n11).
 */
export const N11_UCLAR = { paketler: '/rest/delivery/v1/shipmentPackages' };
export interface N11Ayari extends HttpAyari { appKey: string; appSecret: string }
export interface N11Satir { orderLineId?: number; productName?: string; stockCode?: string; barcode?: string; quantity: number; price?: number | string; totalPrice?: number | string; sellerInvoiceAmount?: number | string; totalSellerDiscountPrice?: number | string; sellerDiscount?: number | string; vatRate?: number; status?: string }
export interface N11Paket {
  id: number | string; orderNumber: string; orderDate?: number; lastModifiedDate?: number; shipmentPackageStatus?: string; status?: string;
  customerId?: number; customerfullName?: string; customerEmail?: string; tcIdentityNumber?: string; taxId?: string; taxOffice?: string;
  billingAddress?: { fullName?: string; address?: string; city?: string; district?: string; taxId?: string; taxHouse?: string; tcId?: string };
  lines: N11Satir[];
}
const DURUM: Record<string, string> = { Created: 'Created', Approved: 'Picking', Picking: 'Picking', Shipped: 'Shipped', Delivered: 'Delivered', Completed: 'Delivered', Cancelled: 'Cancelled', Rejected: 'Cancelled', UnPacked: 'Picking', UnSupplied: 'UnSupplied', Returned: 'Returned' };

export function n11Paketi(p: N11Paket): OrtakPaket {
  const b = p.billingAddress;
  const vkn = b?.taxId ?? p.taxId, tckn = b?.tcId ?? p.tcIdentityNumber;
  const ham = p.shipmentPackageStatus ?? p.status ?? 'Created';
  return {
    shipmentPackageId: p.id, orderNumber: p.orderNumber, orderDate: p.orderDate ?? p.lastModifiedDate ?? Date.now(), ...(p.lastModifiedDate ? { lastModifiedDate: p.lastModifiedDate } : {}),
    status: DURUM[ham] ?? ham, currencyCode: 'TRY', ...(p.customerId !== undefined ? { customerId: p.customerId } : {}),
    ...(vkn ? { taxNumber: vkn } : {}), ...(tckn ? { identityNumber: tckn } : {}),
    invoiceAddress: { ...(b?.fullName ?? p.customerfullName ? { fullName: b?.fullName ?? p.customerfullName } : {}), ...(b?.address ? { fullAddress: b.address } : {}), ...(b?.city ? { city: b.city } : {}), ...(b?.district ? { district: b.district } : {}), ...(b?.taxHouse ?? p.taxOffice ? { taxOffice: b?.taxHouse ?? p.taxOffice } : {}), countryCode: 'TR' },
    lines: p.lines.map(s => {
      const brut = s.totalPrice !== undefined ? kurusaMetin(s.totalPrice) : kurusaMetin(s.price) * BigInt(s.quantity);
      return {
        quantity: s.quantity, productName: s.productName ?? s.stockCode ?? 'n11 ürünü', ...(s.stockCode ? { stockCode: s.stockCode } : {}), ...(s.barcode ? { barcode: s.barcode } : {}),
        lineGrossAmount: tlSayi(brut), lineSellerDiscount: tlSayi(kurusaMetin(s.totalSellerDiscountPrice ?? s.sellerDiscount)), vatRate: s.vatRate ?? 20,
      };
    }),
  };
}

const ARALIK = 15 * 86_400_000;
export class N11Istemci implements PaketKaynagi {
  readonly pazaryeri = 'n11' as const;
  private readonly http: HttpKatmani;
  private readonly baslik: Record<string, string>;
  constructor(a: N11Ayari) {
    if (!a.appKey?.trim() || !a.appSecret?.trim()) throw new PazaryeriHatasi(0, 'n11 API anahtarı ve gizli anahtarı verilmeli');
    this.http = new HttpKatmani('n11', a);
    this.baslik = { appkey: a.appKey.trim(), appsecret: a.appSecret.trim(), Accept: 'application/json' };
  }
  async paketler(bas: Date, bit: Date): Promise<OrtakPaket[]> {
    const l: OrtakPaket[] = [];
    for (let b = bas.getTime(); b < bit.getTime(); b += ARALIK) {
      const s = Math.min(b + ARALIK, bit.getTime());
      for (let page = 0; ; page++) {
        const q = new URLSearchParams({ startDate: String(b), endDate: String(s), page: String(page), size: '100' });
        const j = await this.http.json<{ content?: N11Paket[]; totalPages?: number }>(`https://api.n11.com${N11_UCLAR.paketler}?${q}`, 'sipariş çekme', { headers: this.baslik });
        l.push(...(j.content ?? []).map(n11Paketi));
        if (!j.content?.length || page + 1 >= (j.totalPages ?? 1)) break;
      }
    }
    return [...new Map(l.map(p => [String(p.shipmentPackageId), p])).values()];
  }
}
