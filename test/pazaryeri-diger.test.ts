import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { AmazonIstemci, amazonPaketi } from '../src/pazaryeri/amazon.ts';
import { HepsiburadaIstemci } from '../src/pazaryeri/hepsiburada.ts';
import { N11Istemci } from '../src/pazaryeri/n11.ts';
import { kurusaMetin, oranBul } from '../src/pazaryeri/ortakIstemci.ts';
import { pazaryeriCek, pazaryeriFaturala, pazaryeriPaketi } from '../src/pazaryeri/pazaryeri.ts';
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';
import { cariler } from '../src/kartlar/cari.ts';

// Hepsiburada, n11 ve Amazon: sahte sunucuyla. Amazon alan adları SP-API Orders v0 modelinden; HB ve n11 ikincil kaynaklardan.
const bekle = async () => {};

ornek(['satis.pazaryeri'], 'Amazon: LWA girişi, sipariş ve kalem sayfaları; 240 TL (2 adet, KDV 40) − 24 TL indirim = 216 TL fatura, matrah 180 + KDV 36', async () => {
  const istekler: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const r = new Request(url, init); const u = new URL(r.url); istekler.push(u.pathname);
    if (u.host === 'api.amazon.com') { assert.match(await r.text(), /grant_type=refresh_token/); return Response.json({ access_token: 'erisim', expires_in: 3600 }); }
    assert.equal(u.host, 'sandbox.sellingpartnerapi-eu.amazon.com');
    assert.equal(r.headers.get('x-amz-access-token'), 'erisim');
    if (u.pathname === '/orders/v0/orders') {
      assert.equal(u.searchParams.get('MarketplaceIds'), 'A33AVAJ2PDY3EV');
      if (!u.searchParams.get('NextToken')) return Response.json({ payload: { Orders: [{ AmazonOrderId: '403-1', PurchaseDate: '2026-11-28T10:00:00Z', LastUpdateDate: '2026-11-28T11:00:00Z', OrderStatus: 'Unshipped', OrderTotal: { CurrencyCode: 'TRY', Amount: '216.00' } }], NextToken: 'S2' } });
      return Response.json({ payload: { Orders: [{ AmazonOrderId: '403-2', PurchaseDate: '2026-11-28T12:00:00Z', LastUpdateDate: '2026-11-28T12:30:00Z', OrderStatus: 'Canceled' }] } });
    }
    if (u.pathname === '/orders/v0/orders/403-1/orderItems') return Response.json({ payload: { OrderItems: [{ OrderItemId: 'a', SellerSKU: 'KAHVE-250', Title: 'Filtre kahve', QuantityOrdered: 2, ItemPrice: { CurrencyCode: 'TRY', Amount: '240.00' }, ItemTax: { CurrencyCode: 'TRY', Amount: '40.00' }, PromotionDiscount: { CurrencyCode: 'TRY', Amount: '24.00' } }] } });
    if (u.pathname === '/orders/v0/orders/403-2/orderItems') return Response.json({ payload: { OrderItems: [] } });
    return new Response('yok', { status: 404 });
  }) as typeof fetch;
  const ist = new AmazonIstemci({ istemciKimligi: 'c', istemciSirri: 's', yenilemeBelirteci: 'r', fetch: f, bekle });
  const { depo, defter } = ortam();
  const r = await pazaryeriCek(depo, ist, new Date('2026-11-27T00:00:00Z'), new Date('2026-11-29T00:00:00Z'), simdi);
  assert.deepEqual(r, { yeni: 2, guncellenen: 0, dikkat: 0 });
  assert.equal(istekler.filter(p => p === '/auth/o2/token').length, 1, 'belirteç bir kez alınır');
  const k = pazaryeriPaketi(depo, 'amazon-403-1')!;
  assert.deepEqual([k.pazaryeri, k.trendyolDurumu, k.durum, k.tutar], ['amazon', 'Picking', 'bekliyor', 21_600n]);
  assert.equal(pazaryeriPaketi(depo, 'amazon-403-2')!.durum, 'iptal');
  const fat = pazaryeriFaturala(depo, defter, 'amazon-403-1', mert, simdi);
  // 216 × 100/120 = 180,00 matrah; birim 90,00; KDV 36,00.
  const amazon = cariler(depo).find(c => c.unvan === 'Amazon (pazaryeri)')!;
  assert.equal(hesapBakiyesi(depo.fisler(), amazon.alacakHesabi!), 21_600n);
  assert.ok(fat.uyarilar.every(u => !/tutarından/.test(u)), 'yuvarlama farkı yok');
});

ornek(['satis.pazaryeri'], 'Hepsiburada: Basic (satıcı:servis anahtarı), User-Agent, 24 saatlik parçalar; 3 × 50 − 15 indirim = 135 TL', async () => {
  const pencereler: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const r = new Request(url, init); const u = new URL(r.url);
    assert.equal(r.headers.get('Authorization'), `Basic ${Buffer.from('M1:anahtar').toString('base64')}`);
    assert.equal(r.headers.get('User-Agent'), 'denk_dev');
    pencereler.push(`${u.pathname} ${u.searchParams.get('begindate')}`);
    if (u.pathname === '/orders/merchantid/M1' && u.searchParams.get('begindate') === '2026-11-28 03:00')
      return Response.json({ items: [{ orderNumber: 'HB1', orderDate: '2026-11-28 10:00', customer: { customerId: 'c9', name: 'Ali Veli' }, items: [{ lineItemId: 'L1', merchantSku: 'KUPA', productName: 'Kupa', quantity: 3, price: { amount: 50, currency: 'TRY' }, merchantDiscount: { amount: 15 }, vatRate: 10 }] }], totalCount: 1 });
    return Response.json({ items: [], totalCount: 0 });
  }) as typeof fetch;
  const ist = new HepsiburadaIstemci({ saticiId: 'M1', servisAnahtari: 'anahtar', entegratorAdi: 'denk_dev', fetch: f, bekle });
  const l = await ist.paketler(new Date('2026-11-27T00:00:00Z'), new Date('2026-11-29T00:00:00Z'));
  assert.equal(pencereler.length, 4, '2 gün × (ödenmiş + iptal)');
  assert.deepEqual(l.map(p => [p.shipmentPackageId, p.status, p.lines[0]!.lineGrossAmount, p.lines[0]!.lineSellerDiscount]), [['HB1', 'Picking', 150, 15]]);
  const { depo, defter } = ortam();
  await pazaryeriCek(depo, ist, new Date('2026-11-27T00:00:00Z'), new Date('2026-11-29T00:00:00Z'), simdi);
  assert.equal(pazaryeriPaketi(depo, 'hepsiburada-HB1')!.tutar, 13_500n);
  // 135 × 100/110 = 122,727 → birim 40,91; 3 × 40,91 = 122,73 + KDV 12,27 = 135,00
  const fat = pazaryeriFaturala(depo, defter, 'hepsiburada-HB1', mert, simdi);
  assert.ok(fat.uyarilar.every(u => !/tutarından/.test(u)));
});

ornek(['satis.pazaryeri'], 'n11: appkey/appsecret başlıkları, 15 günlük parçalar, sayfa 0\'dan; durum ve alanlar ortak pakete', async () => {
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const r = new Request(url, init); const u = new URL(r.url);
    assert.equal(u.host, 'api.n11.com');
    assert.deepEqual([r.headers.get('appkey'), r.headers.get('appsecret')], ['ak', 'as']);
    assert.ok(Number(u.searchParams.get('endDate')) - Number(u.searchParams.get('startDate')) <= 15 * 86_400_000);
    if (u.searchParams.get('page') === '0' && Number(u.searchParams.get('startDate')) === Date.parse('2026-11-01T00:00:00Z'))
      return Response.json({ content: [{ id: 555, orderNumber: 'N1', orderDate: Date.parse('2026-11-05T09:00:00Z'), shipmentPackageStatus: 'Shipped', customerId: 3, billingAddress: { fullName: 'Can Demir', city: 'İzmir', taxId: '9876543217', taxHouse: 'Konak' }, lines: [{ productName: 'Çay', stockCode: 'CAY1', quantity: 1, price: 100, vatRate: 1 }] }], totalPages: 1 });
    return Response.json({ content: [], totalPages: 0 });
  }) as typeof fetch;
  const l = await new N11Istemci({ appKey: 'ak', appSecret: 'as', fetch: f, bekle }).paketler(new Date('2026-11-01T00:00:00Z'), new Date('2026-11-30T00:00:00Z'));
  assert.deepEqual(l.map(p => [p.shipmentPackageId, p.status, p.taxNumber, p.invoiceAddress?.taxOffice, p.lines[0]!.vatRate]), [[555, 'Shipped', '9876543217', 'Konak', 1]]);
});

ornek(['satis.pazaryeri'], 'ortak yardımcılar: metin tutar kuruşa, KDV oranı dahil tutardan bulunur; Amazon durumları', () => {
  assert.deepEqual(['216.00', '0.105', '12,5', ''].map(x => kurusaMetin(x)), [21_600n, 11n, 1_250n, 0n]);
  assert.deepEqual([oranBul(24_000n, 4_000n), oranBul(11_000n, 1_000n), oranBul(10_100n, 100n), oranBul(5_000n, 0n)], [20, 10, 1, 0]);
  const p = amazonPaketi({ AmazonOrderId: 'X', PurchaseDate: '2026-11-28T10:00:00Z', LastUpdateDate: '2026-11-28T10:00:00Z', OrderStatus: 'Unfulfillable' }, []);
  assert.equal(p.status, 'UnSupplied');
});
