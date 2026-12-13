import type { OrtakPaket, PaketKaynagi } from './pazaryeri.ts';
import { HttpKatmani, PazaryeriHatasi, kurusaMetin, tlSayi, type HttpAyari } from './ortakIstemci.ts';

/**
 * Hepsiburada satıcı (OMS) API istemcisi (hizmet: satis.pazaryeri).
 *
 * Bilinenler (ikincil kaynaklar, okundu 11.12.2026; resmî belge sitesi developers.hepsiburada.com yalnız tarayıcıda açılıyor):
 *  - Kimlik: HTTP Basic, kullanıcı adı satıcı (merchant) kimliği, parola servis anahtarı; User-Agent başlığında entegratör
 *    kullanıcı adı. 401 = kimlik/anahtar hatalı, 403 = satıcı bu entegratöre izin vermemiş.
 *  - Liste uçları offset + limit ile sayfalanır; sipariş tarih aralığı "yyyy-MM-dd HH:mm" (Türkiye saati), en çok 24 saat.
 *  - Ortamlar: canlı oms-external.hepsiburada.com, test oms-external-sit.hepsiburada.com.
 * DOĞRULANACAK: uç yolları ve alan adları HB_UCLAR ve hepsiburadaPaketi içinde tek yerde; gerçek hesapla denemeden önce resmî
 * belgeyle karşılaştırılacak (sorulacaklar: pazaryeri-hb-n11). Sınama sahte sunucuyla.
 */
export const HB_UCLAR = {
  odenmis: (m: string) => `/orders/merchantid/${m}`,
  iptal: (m: string) => `/orders/merchantid/${m}/cancelled`,
};
export interface HepsiburadaAyari extends HttpAyari { saticiId: string; servisAnahtari: string; entegratorAdi: string; ortam?: 'test' | 'canli' }
interface Tutar { amount?: number | string; currency?: string }
export interface HbKalem {
  lineItemId?: string; id?: string; merchantSku?: string; hbSku?: string; sku?: string; barcode?: string; productName?: string; name?: string;
  quantity: number; price?: Tutar; unitPrice?: Tutar; totalPrice?: Tutar; merchantDiscount?: Tutar; vatRate?: number; vat?: number;
}
export interface HbSiparis {
  orderNumber: string; packageNumber?: string; orderDate: string; lastStatusUpdateDate?: string; status?: string;
  customer?: { customerId?: string; name?: string };
  invoice?: { turkishIdentityNumber?: string; taxNumber?: string; taxOffice?: string; address?: { name?: string; address?: string; city?: string; district?: string; countryCode?: string } };
  items: HbKalem[];
}

const DURUM: Record<string, string> = { Open: 'Created', Unpacked: 'Picking', Packed: 'Picking', ReadyToShip: 'Picking', Shipped: 'Shipped', InTransit: 'Shipped', Intransit: 'Shipped', Delivered: 'Delivered', UnDelivered: 'UnDelivered', Cancelled: 'Cancelled', CancelledByMerchant: 'Cancelled', CancelledByCustomer: 'Cancelled', Returned: 'Returned' };
const tarihMs = (t: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t.replace(' ', 'T')}+03:00`);
const tutar = (t?: Tutar) => kurusaMetin(t?.amount as number | string | undefined);

export function hepsiburadaPaketi(o: HbSiparis, varsayilanDurum = 'Picking'): OrtakPaket {
  const adr = o.invoice?.address;
  return {
    shipmentPackageId: o.packageNumber ?? o.orderNumber, orderNumber: o.orderNumber, orderDate: tarihMs(o.orderDate),
    ...(o.lastStatusUpdateDate ? { lastModifiedDate: tarihMs(o.lastStatusUpdateDate) } : {}),
    status: (o.status && DURUM[o.status]) || varsayilanDurum, currencyCode: o.items[0]?.price?.currency ?? 'TRY',
    ...(o.customer?.customerId ? { customerId: o.customer.customerId as unknown as number } : {}),
    ...(o.invoice?.taxNumber ? { taxNumber: o.invoice.taxNumber } : {}), ...(o.invoice?.turkishIdentityNumber ? { identityNumber: o.invoice.turkishIdentityNumber } : {}),
    invoiceAddress: { ...(adr?.name ?? o.customer?.name ? { fullName: adr?.name ?? o.customer?.name } : {}), ...(adr?.address ? { fullAddress: adr.address } : {}), ...(adr?.city ? { city: adr.city } : {}), ...(adr?.district ? { district: adr.district } : {}), ...(o.invoice?.taxOffice ? { taxOffice: o.invoice.taxOffice } : {}), countryCode: adr?.countryCode ?? 'TR' },
    lines: o.items.map(k => {
      const brut = k.totalPrice ? tutar(k.totalPrice) : tutar(k.unitPrice ?? k.price) * BigInt(k.quantity);
      return {
        quantity: k.quantity, productName: k.productName ?? k.name ?? k.merchantSku ?? 'Hepsiburada ürünü', ...(k.merchantSku ?? k.sku ? { stockCode: k.merchantSku ?? k.sku } : {}), ...(k.barcode ? { barcode: k.barcode } : {}),
        lineGrossAmount: tlSayi(brut), lineSellerDiscount: tlSayi(tutar(k.merchantDiscount)), vatRate: k.vatRate ?? k.vat ?? 20,
      };
    }),
  };
}

const hbTarih = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

export class HepsiburadaIstemci implements PaketKaynagi {
  readonly pazaryeri = 'hepsiburada' as const;
  private readonly kok: string;
  private readonly http: HttpKatmani;
  private readonly baslik: Record<string, string>;
  private readonly a: HepsiburadaAyari;
  constructor(a: HepsiburadaAyari) {
    this.a = a;
    if (!a.saticiId?.trim() || !a.servisAnahtari?.trim()) throw new PazaryeriHatasi(0, 'Hepsiburada satıcı kimliği ve servis anahtarı verilmeli');
    if (!a.entegratorAdi?.trim()) throw new PazaryeriHatasi(0, 'Hepsiburada entegratör kullanıcı adı (User-Agent) verilmeli');
    this.kok = a.ortam === 'canli' ? 'https://oms-external.hepsiburada.com' : 'https://oms-external-sit.hepsiburada.com';
    this.http = new HttpKatmani('Hepsiburada', a);
    this.baslik = { Authorization: `Basic ${Buffer.from(`${a.saticiId.trim()}:${a.servisAnahtari.trim()}`).toString('base64')}`, 'User-Agent': a.entegratorAdi.trim(), Accept: 'application/json' };
  }
  private async liste(yol: string, bas: Date, bit: Date, durum: string): Promise<OrtakPaket[]> {
    const l: OrtakPaket[] = [];
    for (let b = bas.getTime(); b < bit.getTime(); b += 86_400_000) {
      const s = Math.min(b + 86_400_000, bit.getTime());
      for (let offset = 0; ; offset += 100) {
        const q = new URLSearchParams({ offset: String(offset), limit: '100', begindate: hbTarih(new Date(b)), enddate: hbTarih(new Date(s)) });
        const j = await this.http.json<{ items?: HbSiparis[]; totalCount?: number } | HbSiparis[]>(`${this.kok}${yol}?${q}`, 'sipariş çekme', { headers: this.baslik });
        const sayfa = Array.isArray(j) ? j : j.items ?? [];
        l.push(...sayfa.map(o => hepsiburadaPaketi(o, durum)));
        const toplam = Array.isArray(j) ? undefined : j.totalCount;
        if (sayfa.length < 100 || (toplam !== undefined && offset + 100 >= toplam)) break;
      }
    }
    return l;
  }
  async paketler(bas: Date, bit: Date): Promise<OrtakPaket[]> {
    const odenmis = await this.liste(HB_UCLAR.odenmis(this.a.saticiId), bas, bit, 'Picking');
    const iptal = await this.liste(HB_UCLAR.iptal(this.a.saticiId), bas, bit, 'Cancelled');
    return [...new Map([...odenmis, ...iptal].map(p => [String(p.shipmentPackageId), p])).values()];
  }
}
