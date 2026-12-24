import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, calisan, simdi, hata } from './yardim/ortam.ts';
import { TrendyolIstemci, kurusa, type TrendyolPaketi } from '../src/pazaryeri/trendyol.ts';
import { eTicaretStopaji } from '../src/vergi/stopaj.ts';
import { pazaryeriTaslak, pazaryeriFaturala, trendyolCek, trendyolFaturala, trendyolOtomatikFaturala, pazaryeriAyarla, pazaryeriPaketi, trendyolFinansCek, trendyolOdemeleri, trendyolOdemeKaydet, trendyolLinkBildir, dikkatKapat } from '../src/pazaryeri/pazaryeri.ts';
import { stokKartiAc, stokHareketiYaz, stokDurumu, miktarOku } from '../src/stok/stok.ts';
import { faturalar } from '../src/belge/fatura.ts';
import { cariler } from '../src/kartlar/cari.ts';
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';

// Alan adları developers.trendyol.com örneklerinden (11.12.2026); tutarlar uydurma.
const paket = (id: number, g: Partial<TrendyolPaketi> = {}): TrendyolPaketi => ({
  shipmentPackageId: id, orderNumber: `100${id}`, orderDate: Date.parse('2026-11-28T10:00:00Z'), status: 'Picking', customerId: 77, customerFirstName: 'Ayşe', customerLastName: 'Yılmaz',
  identityNumber: '11111111111', lastModifiedDate: Date.parse('2026-11-28T11:00:00Z'), currencyCode: 'TRY',
  invoiceAddress: { fullName: 'Ayşe Yılmaz', fullAddress: 'Bağdat Cd. 5 Kadıköy İstanbul', city: 'İstanbul', district: 'Kadıköy', countryCode: 'TR' },
  lines: [
    { lineId: 1, quantity: 2, productName: 'Filtre kahve 250 g', barcode: '8690000000017', lineUnitPrice: 150, lineGrossAmount: 300, lineSellerDiscount: 30, lineTyDiscount: 20, vatRate: 1 },
    { lineId: 2, quantity: 1, productName: 'Kupa', barcode: 'YOK-123', lineUnitPrice: 120, lineGrossAmount: 120, vatRate: 20 },
  ],
  ...g,
});

function sahteSunucu(durum: { paketler: TrendyolPaketi[]; finans?: { settlements: unknown[]; otherfinancials: unknown[] }; istekler: Request[]; ilk429?: boolean }) {
  return async (url: string | URL | Request, init?: RequestInit) => {
    const r = new Request(url, init);
    durum.istekler.push(r);
    assert.equal(r.headers.get('User-Agent'), '4321 - SelfIntegration');
    assert.equal(r.headers.get('Authorization'), `Basic ${Buffer.from('k:s').toString('base64')}`);
    if (durum.ilk429) { durum.ilk429 = false; return new Response('{}', { status: 429 }); }
    const u = new URL(r.url);
    assert.equal(u.host, 'stageapigw.trendyol.com');
    if (u.pathname === '/integration/order/sellers/4321/v2/orders') {
      const bas = Number(u.searchParams.get('startDate')), bit = Number(u.searchParams.get('endDate'));
      assert.ok(bit - bas <= 14 * 86_400_000, 'en çok 2 hafta');
      const page = Number(u.searchParams.get('page'));
      const l = durum.paketler.filter(p => p.orderDate >= bas && p.orderDate < bit);
      return Response.json({ content: l.slice(page, page + 1), totalPages: l.length, page, size: 1 });
    }
    const f = /^\/integration\/finance\/che\/sellers\/4321\/(settlements|otherfinancials)$/.exec(u.pathname);
    if (f) {
      assert.ok(Number(u.searchParams.get('endDate')) - Number(u.searchParams.get('startDate')) <= 15 * 86_400_000);
      return Response.json({ content: Number(u.searchParams.get('page')) ? [] : (durum.finans as any)[f[1]!], totalPages: 1 });
    }
    if (u.pathname === '/integration/sellers/4321/seller-invoice-links') return new Response(null, { status: 201 });
    return new Response('yok', { status: 404 });
  };
}

const istemci = (d: Parameters<typeof sahteSunucu>[0]) => new TrendyolIstemci({ saticiId: '4321', apiAnahtari: 'k', apiSirri: 's', ortam: 'test', fetch: sahteSunucu(d) as typeof fetch, bekle: async () => {} });

test('kurusa: kayan nokta hatası olmadan', () => {
  assert.equal(kurusa(0.1 + 0.2), 30n);
  assert.equal(kurusa(149.99), 14999n);
  assert.equal(kurusa(-12.5), -1250n);
  assert.equal(kurusa(undefined), 0n);
});

test('istemci: kimlik, User-Agent, 2 haftalık parçalar, sayfalama, 429 bekleme', async () => {
  const d = { paketler: [paket(1), paket(2, { orderDate: Date.parse('2026-11-05T10:00:00Z') })], istekler: [] as Request[], ilk429: true };
  const l = await istemci(d).paketler(new Date('2026-11-01T00:00:00Z'), new Date('2026-11-30T00:00:00Z'));
  assert.deepEqual(l.map(p => p.shipmentPackageId).sort(), [1, 2]);
  assert.ok(d.istekler.length >= 4, 'üç parça + sayfalar + 429 tekrarı');
  assert.throws(() => new TrendyolIstemci({ saticiId: 'abc', apiAnahtari: 'k', apiSirri: 's' }), /sayı/);
});

ornek(['satis.pazaryeri', 'fatura.satis'], 'sipariş → fatura: satıcı indirimi düşülür, stok düşer, alacak Trendyol carisine geçer, ikinci kez kesilmez', async () => {
  const { depo, defter } = ortam();
  const kahve = stokKartiAc(depo, { ad: 'Filtre kahve', birim: 'C62', kdvOrani: 1n, barkod: '8690000000017' }, mert);
  stokHareketiYaz(depo, { stokKodu: kahve.kod, tarih: '2026-11-01', tur: 'giris', miktar: miktarOku('10'), tutar: 50_000n, belge: 'A1' }, mert, defter);
  const d = { paketler: [paket(1)], istekler: [] as Request[] };
  const ist = istemci(d);
  assert.deepEqual(await trendyolCek(depo, ist, new Date('2026-11-20T00:00:00Z'), simdi, simdi), { yeni: 1, guncellenen: 0, dikkat: 0 });
  assert.equal(pazaryeriPaketi(depo, '1')!.tutar, 39_000n, '300 − 30 satıcı indirimi + 120; Trendyol indirimi düşülmez');

  assert.throws(() => trendyolFaturala(depo, defter, '1', { id: 'x', ad: 'X', rol: 'salt-okunur' } as any, simdi), hata('YETKI'));
  const r = trendyolFaturala(depo, defter, '1', calisan, simdi);
  const f = faturalar(depo, 'satis').find(x => x.no === r.faturaNo)!;
  assert.equal(f.belgeTuru, 'e-arsiv');
  // 270 TL %1 KDV dahil, 2 adet: birim matrah 133,66 ya da 133,67 ile tam 270,00 tutmaz; en yakın (269,99) seçilir, uyarı verilir.
  assert.equal(f.toplam.odenecekTL, 38_999n);
  assert.deepEqual(f.kalemler.map(k => [k.matrah, k.kdv]), [[26_732n, 267n], [10_000n, 2_000n]]);
  assert.ok(r.uyarilar.some(u => /0,01 TL az/.test(u)), r.uyarilar.join(' | '));
  assert.ok(r.uyarilar.some(u => /Kupa.*stok kartı bulunamadı/.test(u)));
  assert.equal(stokDurumu(depo, kahve.kod).miktar, miktarOku('8'));
  const ty = cariler(depo).find(c => c.unvan === 'Trendyol (pazaryeri)')!;
  const alici = cariler(depo).find(c => c.unvan === 'Ayşe Yılmaz')!;
  assert.equal(alici.vergiNo, undefined, '11111111111 cari anahtarı yapılmaz');
  assert.equal(hesapBakiyesi(depo.fisler(), ty.alacakHesabi!, '2026-12-31'), 38_999n);
  assert.equal(hesapBakiyesi(depo.fisler(), alici.alacakHesabi!, '2026-12-31'), 0n);
  assert.throws(() => trendyolFaturala(depo, defter, '1', mert, simdi), hata('MUKERRER'));

  // Aynı müşterinin ikinci siparişi aynı cariye gider.
  d.paketler.push(paket(3, { orderNumber: '1003' }));
  await trendyolCek(depo, ist, new Date('2026-11-20T00:00:00Z'), simdi, simdi);
  trendyolFaturala(depo, defter, '3', mert, simdi);
  assert.equal(cariler(depo).filter(c => c.unvan === 'Ayşe Yılmaz').length, 1);

  // Faturalı paket iptal olursa dikkat listesine düşer; kendiliğinden ters kayıt yazılmaz.
  d.paketler[0] = paket(1, { status: 'Cancelled', lastModifiedDate: Date.parse('2026-11-29T00:00:00Z') });
  const c2 = await trendyolCek(depo, ist, new Date('2026-11-20T00:00:00Z'), simdi, simdi);
  assert.equal(c2.dikkat, 1);
  assert.match(pazaryeriPaketi(depo, '1')!.dikkat!, /iptal edilmeli/);
  dikkatKapat(depo, '1', 'fatura iptal edildi', mert, simdi);
  assert.equal(pazaryeriPaketi(depo, '1')!.durum, 'iptal');

  // Fatura bağlantısı Trendyol'a bildirilir.
  assert.equal(await trendyolLinkBildir(depo, ist, '3', 'https://earsiv.ornek/fatura/3', simdi), 'gonderildi');
  const istek = d.istekler.at(-1)!;
  const govde = JSON.parse(await istek.text());
  assert.equal(govde.shipmentPackageId, 3);
  assert.match(govde.invoiceNumber, /^[A-Z0-9]{3}20\d{11}$/);
});

test('kurumsal alıcı vergi numarasıyla, iptal paket faturalanmaz, otomatik fatura yalnız sahip açar ve onaysız paketi beklemeye bırakır', async () => {
  const { depo, defter } = ortam();
  const d = { paketler: [
    paket(10, { commercial: true, customerId: 5, invoiceAddress: { company: 'Örnek Kırtasiye A.Ş.', fullName: 'Can Er', taxNumber: '9876543217', taxOffice: 'Maltepe', fullAddress: 'X', city: 'İstanbul', countryCode: 'TR' } }),
    paket(11, { status: 'Cancelled' }),
    paket(12, { status: 'Created' }),
  ], istekler: [] as Request[] };
  await trendyolCek(depo, istemci(d), new Date('2026-11-20T00:00:00Z'), simdi, simdi);
  assert.throws(() => trendyolFaturala(depo, defter, '11', mert, simdi), hata('DURUM'));
  assert.equal(pazaryeriPaketi(depo, '11')!.durum, 'iptal');
  assert.throws(() => pazaryeriAyarla(depo, { otomatikFatura: true }, calisan, simdi), hata('YETKI'));
  pazaryeriAyarla(depo, { otomatikFatura: true }, mert, simdi);
  const o = trendyolOtomatikFaturala(depo, defter, simdi);
  assert.equal(o.kesilen.length, 1, JSON.stringify(o.atlanan));
  assert.equal(pazaryeriPaketi(depo, '12')!.durum, 'bekliyor', 'Created paketi hazırlanana kadar bekler');
  const kurum = cariler(depo).find(c => c.vergiNo === '9876543217')!;
  assert.equal(kurum.unvan, 'Örnek Kırtasiye A.Ş.');
  assert.equal(kurum.vergiDairesi, 'Maltepe');
});

ornek(['satis.pazaryeri', 'banka.hareket', 'STOPAJ_ORANLARI'], 'hakediş: ödeme talimatı başına brüt, komisyon, kesinti, e-ticaret stopajı, net; banka tutmazsa kaydedilmez', async () => {
  const { depo, defter } = ortam();
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'İş Bankası', paraBirimi: 'TRY', iban: 'TR330006100519786457841326' } as any, mert);
  const d = { paketler: [paket(1)], istekler: [] as Request[], finans: {
    settlements: [
      { id: 's1', transactionDate: Date.parse('2026-11-28'), transactionType: 'Sale', credit: 390, debt: 0, commissionAmount: 46.8, sellerRevenue: 343.2, paymentOrderId: 900, paymentDate: Date.parse('2026-12-05T09:00:00Z'), shipmentPackageId: 1 },
      { id: 's2', transactionDate: Date.parse('2026-11-29'), transactionType: 'Return', credit: 0, debt: 120, commissionAmount: 14.4, sellerRevenue: -105.6, paymentOrderId: 900, paymentDate: Date.parse('2026-12-05T09:00:00Z') },
    ],
    otherfinancials: [
      { id: 'o1', transactionDate: Date.parse('2026-11-30'), transactionType: 'DeductionInvoices', debt: 35.5, credit: 0, paymentOrderId: 900 },
      // e-Ticaret stopajı: KDV dahil 270 TL (%20) → KDV hariç 225; %1 = 2,25 TL
      { id: 'o3', transactionDate: Date.parse('2026-11-30'), transactionType: 'Stoppage', debt: 2.25, credit: 0, paymentOrderId: 900 },
      { id: 'o2', transactionDate: Date.parse('2026-12-05'), transactionType: 'PaymentOrder', debt: 0, credit: 199.85, paymentOrderId: 900 },
    ],
  } };
  const ist = istemci(d);
  await trendyolCek(depo, ist, new Date('2026-11-20T00:00:00Z'), simdi, simdi);
  trendyolFaturala(depo, defter, '1', mert, simdi);
  assert.equal((await trendyolFinansCek(depo, ist, new Date('2026-11-20T00:00:00Z'), new Date('2026-12-10T00:00:00Z'), simdi)).yeni, 5);
  assert.equal((await trendyolFinansCek(depo, ist, new Date('2026-11-20T00:00:00Z'), new Date('2026-12-10T00:00:00Z'), simdi)).yeni, 0, 'tekrar çekim çift yazmaz');
  const [o] = trendyolOdemeleri(depo);
  // Net: 270 − 32,40 komisyon − 35,50 kesinti − 2,25 stopaj = 199,85
  assert.deepEqual([o!.brut, o!.komisyon, o!.kesinti, o!.stopaj, o!.net, o!.odemeGunu], [27_000n, 3_240n, 3_550n, 225n, 19_985n, '2026-12-05']);
  assert.equal(eTicaretStopaji(o!.brut, 20n, '2026-11-30').stopaj, o!.stopaj, 'Trendyol kesintisi %1 hesabıyla tutuyor');
  assert.throws(() => trendyolOdemeKaydet(depo, defter, { odemeNo: 900, bankaHesabi: banka.hesap, tarih: '2026-12-05', bankayaGelen: 20_000n }, mert, simdi), hata('TUTAR'));
  const f = trendyolOdemeKaydet(depo, defter, { odemeNo: 900, bankaHesabi: banka.hesap, tarih: '2026-12-05', bankayaGelen: 19_985n }, mert, simdi);
  assert.deepEqual(f.satirlar.filter(x => x.hesap === '193').map(x => x.borc), [225n], 'stopaj 193 peşin ödenen vergiye');
  assert.equal(f.satirlar.reduce((a, s) => a + s.borc - s.alacak, 0n), 0n);
  assert.throws(() => trendyolOdemeKaydet(depo, defter, { odemeNo: 900, bankaHesabi: banka.hesap, tarih: '2026-12-05', bankayaGelen: 19_985n }, mert, simdi), hata('MUKERRER'));
  assert.equal(trendyolOdemeleri(depo)[0]!.islendi, f.yevmiyeNo);
});

ornek(['satis.pazaryeri', 'fatura.satis'], '"Faturalandır": taslak hiçbir şey yazmaz, kişinin düzelttiği numara/not/satırlarla kesilir', async () => {
  const { depo, defter } = ortam();
  const d = { paketler: [paket(5)], istekler: [] as Request[] };
  await trendyolCek(depo, istemci(d), new Date('2026-11-20T00:00:00Z'), simdi, simdi);
  const cariSayisi = cariler(depo).length;
  const t = pazaryeriTaslak(depo, '5', simdi);
  assert.equal(cariler(depo).length, cariSayisi, 'taslak cari açmaz');
  assert.equal(faturalar(depo, 'satis').length, 0);
  assert.equal(t.kalemler.length, 2);
  assert.equal(t.alici.ad, 'Ayşe Yılmaz');
  assert.ok(t.uyarilar.some(u => /stok kartı bulunamadı/.test(u)));
  const kalemler = [{ ...t.kalemler[1]!, birimFiyat: 9_000n }];
  const r = pazaryeriFaturala(depo, defter, '5', mert, simdi, { kalemler, not: 'Kontrol edildi' });
  const f = faturalar(depo, 'satis').find(x => x.no === r.faturaNo)!;
  assert.equal(f.kalemler.length, 1);
  assert.equal(f.kalemler[0]!.matrah, 9_000n);
  assert.equal(f.ekBilgi?.siparisNo, '1005');
  assert.equal(pazaryeriPaketi(depo, '5')!.faturaNo, r.faturaNo);
  assert.throws(() => pazaryeriTaslak(depo, '5', simdi), hata('MUKERRER'));
});
