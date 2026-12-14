import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, calisan, simdi, hata } from './yardim/ortam.ts';
import { cariAc, cariBul, cariOku } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { ebelgeHazirla } from '../src/ebelge/entegrator.ts';
import { stokDurumu } from '../src/stok/stok.ts';
import { aktarilanFaturalar } from '../src/gecis/gecis.ts';
import { tamPaket } from '../src/gecis/disa.ts';
import { zipAc } from '../src/genel/xlsx.ts';
import {
  PARASUT, pkceUret, yetkiAdresi, jetonAl, sayiKurus, beklemeSuresi, ParasutIstemci, parasuttanCek, parasutAktar, type JsonApiKaynak,
} from '../src/gecis/parasut.ts';

test('Paraşüt: tutarlar kayan nokta hatasına düşmeden kuruşa çevrilir', () => {
  // 1,005 TL: ikili gösterimde 1.00499..., ondalık metinden okununca 3. hane 5 → 1,01
  assert.equal(sayiKurus(1.005), 101n);
  assert.equal(sayiKurus(1200.5), 120_050n);
  assert.equal(sayiKurus(0.1 + 0.2), 30n); // 0.30000000000000004
  assert.equal(sayiKurus(-12.345), -1235n);
  assert.equal(sayiKurus('590.0'), 59_000n);
  assert.equal(sayiKurus(null), 0n);
  assert.throws(() => sayiKurus('12,5'), hata('PARASUT'));
  assert.equal(beklemeSuresi(new Headers({ 'Retry-After': '7' }), ''), 7000);
  assert.equal(beklemeSuresi(new Headers(), '{"errors":[{"detail":"12 saniye sonra tekrar deneyin"}]}'), 12_000);
  assert.equal(beklemeSuresi(new Headers(), ''), 10_000);
});

ornek(['genel.gecis'], 'Paraşüt girişi: PKCE S256 (RFC 7636 örneği), giriş adresi ve durum (state) denetimi', async () => {
  // RFC 7636 Ek B: bu 32 bayt → doğrulayıcı dBjf..., meydan okuma E9Me...
  const rfc = new Uint8Array([116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121]);
  const p = pkceUret(n => (n === 32 ? rfc : new Uint8Array(n).fill(1)));
  assert.equal(p.dogrulayici, 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
  assert.equal(p.meydan, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const u = new URL(yetkiAdresi('denk-masaustu', 'http://127.0.0.1:53682/parasut', p));
  assert.equal(`${u.origin}${u.pathname}`, PARASUT.yetki);
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('scope'), 'openid offline_access');
  const gonderilen: string[] = [];
  const f = async (_u: string, o?: RequestInit) => { gonderilen.push(String(o?.body)); return Response.json({ access_token: 'E1', refresh_token: 'R1', expires_in: 300 }); };
  assert.throws(() => jetonAl(f, 'denk-masaustu', 'KOD', 'http://127.0.0.1:53682/parasut', p, 'baska-durum'), hata('PARASUT'));
  const j = await jetonAl(f, 'denk-masaustu', 'KOD', 'http://127.0.0.1:53682/parasut', p, p.durum, { simdi: 1_000_000 });
  // Jeton 300 sn geçerli: 1.000.000 + 300.000 ms
  assert.deepEqual(j, { erisim: 'E1', yenileme: 'R1', bitis: 1_300_000 });
  const g = new URLSearchParams(gonderilen[0]);
  assert.equal(g.get('code_verifier'), p.dogrulayici); assert.equal(g.get('client_secret'), null, 'masaüstü sır taşımaz');
});

/** Paraşüt'ü taklit eden sunucu: sayfalama, included, 401 → yenileme, 429 → bekleme, hazır olmayan UBL. */
function sahteParasut(ubl: Record<string, string>) {
  const k = (type: string, id: string, attributes: Record<string, unknown>, relationships: JsonApiKaynak['relationships'] = {}): JsonApiKaynak => ({ id, type, attributes, relationships });
  const kaynaklar: Record<string, JsonApiKaynak[]> = {
    contacts: [
      k('contacts', '11', { name: 'Yıldız Ltd.', tax_number: '9876543217', tax_office: 'Beşiktaş', account_type: 'customer', city: 'İstanbul', email: 'muhasebe@yildiz.test', trl_balance: '1200.0' }),
      k('contacts', '12', { name: 'Ak Tedarik A.Ş.', tax_number: '4567890128', account_type: 'supplier', trl_balance: -590 }),
      k('contacts', '13', { name: 'Ayşe Kaya', tax_number: '', account_type: 'customer', trl_balance: 0 }),
    ],
    products: [
      k('products', '21', { code: 'U1', name: 'Çay', unit: 'Adet', vat_rate: 20, list_price: 50, currency: 'TRL', inventory_tracking: true, stock_count: 10, buying_price_in_trl: 30.5 }),
      k('products', '22', { code: 'U2', name: 'Kurulum', unit: 'Saat başı', vat_rate: 20, list_price: 0, inventory_tracking: false }),
    ],
    accounts: [
      k('accounts', '31', { name: 'Merkez Kasa', account_type: 'cash', currency: 'TRL', balance: 1500.25 }),
      k('accounts', '32', { name: 'Ziraat TL', account_type: 'bank', currency: 'TRL', balance: 20000, iban: 'TR33 0006 1005 1978 6457 8413 26' }),
      k('accounts', '33', { name: 'Sistem', account_type: 'sys', currency: 'TRL', balance: 0 }),
    ],
    sales_invoices: [
      k('sales_invoices', '41', { item_type: 'invoice', invoice_series: 'A', invoice_id: 7, issue_date: '2026-03-01', currency: 'TRL', net_total: 1200, total_vat: 200, before_taxes_total: 1000, total_vat_withholding: 0 }, { contact: { data: { id: '11', type: 'contacts' } }, details: { data: [{ id: '401', type: 'sales_invoice_details' }] } }),
      k('sales_invoices', '42', { item_type: 'invoice', invoice_no: 'GIB2026000000001', issue_date: '2026-03-02', currency: 'TRL', net_total: 12000, total_vat: 2000 }, { contact: { data: { id: '11', type: 'contacts' } }, active_e_document: { data: { id: '501', type: 'e_archives' } } }),
      k('sales_invoices', '43', { item_type: 'estimate', issue_date: '2026-03-03', net_total: 99 }),
      k('sales_invoices', '44', { item_type: 'invoice', invoice_no: 'GIB2026000000002', issue_date: '2026-03-04', net_total: 10 }, { active_e_document: { data: { id: '502', type: 'e_invoices' } } }),
    ],
    purchase_bills: [
      k('purchase_bills', '51', { item_type: 'purchase_bill', invoice_no: 'AK-77', issue_date: '2026-03-05', currency: 'TRL', net_total: '590.0', total_vat: '90.0' }, { supplier: { data: { id: '12', type: 'contacts' } }, details: { data: [{ id: '601', type: 'purchase_bill_details' }, { id: '602', type: 'purchase_bill_details' }] } }),
    ],
  };
  const kayit: string[] = [], beklemeler: number[] = [];
  let ilk401 = true, ilk429 = true, jeton = 'E1';
  const getir = async (adres: string, o?: RequestInit): Promise<Response> => {
    if (adres === PARASUT.jeton) { jeton = 'E2'; kayit.push('yenile'); return Response.json({ access_token: 'E2', refresh_token: 'R2', expires_in: 300 }); }
    const u = new URL(adres);
    kayit.push(u.pathname.replace('/v4/777/', '') + (u.searchParams.get('page[number]') ? `#${u.searchParams.get('page[number]')}` : ''));
    if ((o?.headers as Record<string, string>).Authorization !== `Bearer ${jeton}`) return new Response('', { status: 401 });
    if (ilk401) { ilk401 = false; return new Response('', { status: 401 }); }
    const ubl1 = /^\/v4\/777\/(e_invoices|e_archives)\/(\d+)\/signed_ubl$/.exec(u.pathname);
    if (ubl1) return ubl[ubl1[2]!] ? new Response(ubl[ubl1[2]!], { headers: { 'Content-Type': 'application/xml' } }) : new Response('signed ubl is not ready', { status: 404 });
    const ad = u.pathname.replace('/v4/777/', '');
    if (ad === 'sales_invoices' && ilk429) { ilk429 = false; return new Response('', { status: 429, headers: { 'Retry-After': '3' } }); }
    assert.equal(u.searchParams.get('page[size]'), '25');
    // Her sayfada 2 kayıt: sayfalama gerçekten izlensin
    const hepsi = kaynaklar[ad]!, sayfa = Number(u.searchParams.get('page[number]'));
    return Response.json({ data: hepsi.slice((sayfa - 1) * 2, sayfa * 2), included: [], meta: { current_page: sayfa, total_pages: Math.max(1, Math.ceil(hepsi.length / 2)), per_page: 2 } });
  };
  return { getir, kayit, beklemeler, bekle: async (ms: number) => { beklemeler.push(ms); } };
}

ornek(['genel.gecis', 'UBL-TR'], 'Paraşüt API: cariler, ürünler, faturalar ve bakiyeler çekilip aktarılır; tekrar çalıştırmak ikilemez', async () => {
  // Paraşüt'te kesilmiş e-Arşiv faturasının imzalı UBL'i: 10.000,00 + %20 KDV = 12.000,00
  const s = ortam();
  const c = cariAc(s.depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const ef = satisFaturasiKes(s.depo, s.defter, { cariKodu: c.kod, tarih: '2026-03-02', kalemler: [{ aciklama: 'Danışmanlık', miktar: '1', birim: 'C62', birimFiyat: 1_000_000n, kdvOrani: 20n }] }, mert, simdi).fatura;
  const sahte = sahteParasut({ '501': ebelgeHazirla(s.depo, ef.no, mert, simdi).xml });
  const ist = new ParasutIstemci({ istemciNo: 'denk', firmaNo: '777', jeton: { erisim: 'E1', yenileme: 'R1', bitis: Date.now() + 3_600_000 }, getir: sahte.getir, bekle: sahte.bekle });
  const v = await parasuttanCek(ist, '777');
  assert.ok(sahte.kayit.includes('yenile'), '401 gelince jeton yenilenir');
  assert.deepEqual(sahte.beklemeler, [3000], '429 Retry-After: 3 sn beklenir');
  assert.ok(sahte.kayit.includes('contacts#2'), 'ikinci sayfa da istenir');
  assert.equal(v.cariler.length, 3); assert.equal(v.urunler.length, 2);
  assert.deepEqual(v.faturalar.map(f => f.id), ['41', '42', '44', '51'], 'teklif (estimate) fatura değildir');
  assert.deepEqual(v.bekleyenUbl, ['44']); assert.equal(v.ubller.size, 1);

  const { depo, defter } = ortam();
  await assert.rejects(async () => parasutAktar(depo, v, calisan, {}, simdi), hata('YETKI'));
  const r = parasutAktar(depo, v, mert, { acilisTarihi: '2026-03-01' }, simdi);
  assert.equal(r.cariler.eklenen, 3); assert.deepEqual(r.cariler.hatalar, []);
  assert.equal(cariOku(depo, cariBul(depo, '4567890128')!.kod)!.tur, 'tedarikci');
  // Stok: 10 adet × 30,50 = 305,00 TL açılış; "Saat başı" tanınmaz → adet + uyarı
  assert.equal(r.stoklar.eklenen, 2);
  assert.equal(r.stoklar.stokTutari, 30_500n);
  assert.equal(stokDurumu(depo, 'U1').tutar, 30_500n);
  assert.ok(r.uyarilar.some(u => u.includes('"Saat başı" tanınmadı')));
  assert.ok(r.uyarilar.some(u => u.includes('VUK 274')));
  // e-Arşiv özgün XML'iyle; kâğıt faturalar Paraşüt tutarlarıyla
  assert.equal(r.efatura.eklenen, 1);
  assert.equal(r.kagitFatura.eklenen, 2);
  assert.equal(r.bekleyenUbl, 1);
  const satis = aktarilanFaturalar(depo, 'satis'), alis = aktarilanFaturalar(depo, 'alis');
  const a7 = satis.find(f => f.no === 'A7')!;
  // Satış A7: matrah 1.000,00 + KDV 200,00 = 1.200,00
  assert.deepEqual([a7.matrah, a7.kdv, a7.odenecek, a7.senaryo, a7.cariKodu], [100_000n, 20_000n, 120_000n, 'KAGIT', cariBul(depo, '9876543217')!.kod]);
  assert.equal(satis.find(f => f.senaryo !== 'KAGIT')!.odenecek, 1_200_000n);
  // Alış AK-77: before_taxes_total yok → 590,00 − 90,00 KDV = 500,00 matrah; 2 kalem
  assert.deepEqual([alis[0]!.matrah, alis[0]!.kdv, alis[0]!.saticiVkn, alis[0]!.kalem], [50_000n, 9_000n, '4567890128', 2]);
  assert.equal(defter.fisler().length, 0, 'faturalar deftere yazılmaz (stok açılışı da fiş yazmaz)');
  // Bakiyeler: sistem hesabı ve sıfır bakiyeli cari listelenmez
  assert.deepEqual(r.kasaBanka.map(h => [h.ad, h.tur, h.bakiye, h.iban]), [['Merkez Kasa', 'kasa', 150_025n, undefined], ['Ziraat TL', 'banka', 2_000_000n, 'TR330006100519786457841326']]);
  assert.deepEqual(r.cariBakiyeleri.map(c => [c.unvan, c.bakiyeTL]), [['Yıldız Ltd.', 120_000n], ['Ak Tedarik A.Ş.', -59_000n]]);
  // Dışa aktarım paketinde kâğıt fatura yalnız listede, boş XML dosyası yok
  const p = zipAc(tamPaket(depo, mert, {}, simdi).zip);
  assert.ok(![...p.keys()].some(a => a.includes('onceki-program') && a.includes('A7')));
  assert.ok(new TextDecoder().decode(p.get('faturalar.csv')!).includes('A7'));

  // Tekrar: hiçbir şey ikilenmez; XML'i sonradan hazırlanan e-belge gelir
  const sahte2 = sahteParasut({ '501': ebelgeHazirla(s.depo, ef.no, mert, simdi).xml });
  const v2 = await parasuttanCek(new ParasutIstemci({ istemciNo: 'denk', firmaNo: '777', jeton: { erisim: 'E1', yenileme: 'R1', bitis: Date.now() + 3_600_000 }, getir: sahte2.getir, bekle: sahte2.bekle }), '777');
  const r2 = parasutAktar(depo, v2, mert, {}, simdi);
  assert.deepEqual([r2.cariler.eklenen, r2.cariler.atlanan.length, r2.stoklar.eklenen, r2.efatura.eklenen, r2.efatura.atlanan, r2.kagitFatura.eklenen, r2.kagitFatura.atlanan], [0, 3, 0, 0, 1, 0, 2]);
  assert.equal(aktarilanFaturalar(depo).length, 3);
});

test('Paraşüt istemcisi: süresi biten jeton istekten önce yenilenir; 403 yetki iletisi; firma no sayı olmalı', async () => {
  let yenilendi = 0;
  const getir = async (adres: string) => {
    if (adres === PARASUT.jeton) { yenilendi++; return Response.json({ access_token: 'E2', expires_in: 300 }); }
    return new Response('', { status: 403 });
  };
  const ist = new ParasutIstemci({ istemciNo: 'denk', firmaNo: '777', jeton: { erisim: 'E1', yenileme: 'R1', bitis: 0 }, getir, saat: () => 1000 });
  await assert.rejects(ist.istek('/contacts'), (e: unknown) => hata('PARASUT')(e) && /Uygulama Entegrasyonları/.test((e as Error).message));
  assert.equal(yenilendi, 1);
  assert.throws(() => new ParasutIstemci({ istemciNo: 'd', firmaNo: '../x', jeton: { erisim: 'E', bitis: 0 } }), hata('PARASUT'));
});
