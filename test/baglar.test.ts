import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HIZMETLER, MEVZUAT, KAYNAKLAR, YUKUMLULUKLER, REFERANS_VERILER, ARASTIRMA_KUYRUGU, MIHSAP, MIHSAP_SITE, DIGER_RAKIPLER, BIZE_OZGU,
  hizmet, hizmetinYukumlulukleri, yukumlulukDegeri, hizmetiAnlat, asistanBaglami,
} from '../src/bilgi/index.ts';
import { KURAL_TABLOLARI } from '../src/cekirdek/kurallar.ts';

const varMi = (kod: string) => assert.ok(hizmet(kod), `tanımsız hizmet: ${kod}`);

test('bağ: her yükümlülük var olan hizmete, mevzuata, kaynağa ve araştırma maddesine bağlı', () => {
  const kimlikler = new Set<string>();
  for (const y of YUKUMLULUKLER) {
    assert.ok(!kimlikler.has(y.kimlik), `tekrar: ${y.kimlik}`); kimlikler.add(y.kimlik);
    assert.ok(y.hizmetler.length && y.mevzuat.length && y.kaynaklar.length, `${y.kimlik}: bağ eksik`);
    y.hizmetler.forEach(varMi);
    for (const m of y.mevzuat) assert.ok(MEVZUAT.has(m), `${y.kimlik}: mevzuat ${m}`);
    for (const k of y.kaynaklar) assert.ok(KAYNAKLAR.has(k), `${y.kimlik}: kaynak ${k}`);
    for (const a of y.arastirma ?? []) assert.ok(ARASTIRMA_KUYRUGU.some(x => x.no === a), `${y.kimlik}: araştırma ${a}`);
    if (y.kuralTablosu) assert.ok(y.kuralTablosu in KURAL_TABLOLARI);
  }
});

test('bağ: rehberdeki yasal çerçevenin 11 kuralının hepsi programda', () => {
  for (const k of ['fatura-7-gun', 'fatura-siniri', 'dogrudan-gider', 'supheli-alacak', 'bilanco-siniri', 'saklama', 'ebelge-zorunlulugu', 'e-irsaliye', 'nace-kdv', 'ubl-tr', 'e-defter-berat', 'dbs', 'tevkifat', 'kdv-gut-degisiklik', 'hesap-plani-cezasi']) {
    assert.ok(YUKUMLULUKLER.some(y => y.kimlik === k), k);
  }
});

test('bağ: rakamlar kural tablosundan okunur ve rehberle aynı', () => {
  const t = '2026-06-15';
  const d = (k: string) => yukumlulukDegeri(YUKUMLULUKLER.find(y => y.kimlik === k)!, t) as any;
  assert.equal(d('fatura-siniri').faturaSiniri, 1_200_000n); // 12.000 TL
  assert.equal(d('dogrudan-gider').dogrudanGiderSiniri, 1_200_000n);
  assert.equal(d('supheli-alacak').supheliAlacakSiniri, 2_500_000n); // 25.000 TL
  assert.deepEqual(d('bilanco-siniri'), { alis: 250_000_000n, satis: 350_000_000n, hizmet: 120_000_000n, karma: 250_000_000n }); // VUK GT 588
  assert.deepEqual(d('saklama'), { vuk: 5, ttk: 10, sgk: 10, amortismanSonrasi: 5 });
  assert.equal(d('fatura-7-gun').gun, 7);
  assert.equal(d('fatura-7-gun').uyariGunu, 5);
  assert.equal(d('e-irsaliye').eIrsaliyeHasilat, 1_000_000_000n); // 10 milyon TL
  assert.equal(d('e-irsaliye').eIrsaliyeBaslangic, '2026-07-01');
  assert.equal(d('ebelge-zorunlulugu').kagitFaturaIstisnasi, 300_000n); // 3.000 TL
  assert.equal(d('hesap-plani-cezasi').hesapPlaniUyumsuzlugu, 11_000_000n); // 110.000 TL
  assert.equal(d('tevkifat').get('temizlik'), 9);
  assert.equal(d('tevkifat').get('isgucu'), 9);
  assert.equal(d('tevkifat').get('yapim'), 4);
  // 2027'de kâğıt fatura istisnası yok, 2026 tutarları geçerli değil (sessizce kullanılmaz)
  assert.equal((yukumlulukDegeri(YUKUMLULUKLER.find(y => y.kimlik === 'ebelge-zorunlulugu')!, '2027-01-05') as any).kagitFaturaIstisnasi, null);
  assert.throws(() => yukumlulukDegeri(YUKUMLULUKLER.find(y => y.kimlik === 'bilanco-siniri')!, '2027-01-05'));
});

test('bağ: hiçbir kural doğrulanmış gösterilmez ve her kuralın mevzuatı tanımlı', () => {
  for (const [ad, tablo] of Object.entries(KURAL_TABLOLARI)) for (const k of tablo.tumu()) {
    assert.equal(k.dogrulandi, false, `${ad} SMMM onayı olmadan doğrulandı işaretlenemez`);
    assert.ok(k.mevzuat && MEVZUAT.has(k.mevzuat), `${ad}: mevzuat bağı`);
    assert.ok(k.kaynak.length > 3, `${ad}: kaynak yazılı değil`);
  }
});

test('bağ: referans veriler ve araştırma kuyruğu hizmetlere bağlı', () => {
  assert.equal(REFERANS_VERILER.length, 15);
  for (const r of REFERANS_VERILER) {
    assert.ok(KAYNAKLAR.get(r.kaynak)?.tur === 'resmi', `${r.kimlik}: resmî kaynak bağı`);
    r.hizmetler.forEach(varMi);
    if (r.kuralTablosu) assert.ok(r.kuralTablosu in KURAL_TABLOLARI);
  }
  assert.deepEqual(ARASTIRMA_KUYRUGU.map(a => a.no), Array.from({ length: ARASTIRMA_KUYRUGU.length }, (_, i) => i + 1));
  assert.ok(ARASTIRMA_KUYRUGU.length >= 28);
  for (const a of ARASTIRMA_KUYRUGU) a.hizmetler.forEach(varMi);
});

test('bağ: rehberde okunan 24 sayfa ve rakip kaynakları kayıtlı, adresleri geçerli', () => {
  const kaynaklar = [...KAYNAKLAR.values()];
  assert.equal(kaynaklar.filter(k => k.tur === 'ikincil' && k.okundu === '2026-11-28').length, 18); // rehberde okunanlar; sonra eklenenler ayrı tarihli
  assert.equal(kaynaklar.filter(k => k.tur === 'rakip' && !k.kimlik.startsWith('mihsap') && k.okundu === '2026-11-28').length, 6); // 18 + 6 = rehberdeki 24 sayfa
  assert.ok(kaynaklar.filter(k => k.tur === 'resmi').length >= 6);
  for (const k of kaynaklar) assert.doesNotThrow(() => new URL(k.adres), k.kimlik);
});

test('bağ: rakiplerin her özelliği bizde bir hizmete bağlı (Mihsap 70 + 3 hesaplayıcı)', () => {
  assert.equal(MIHSAP.filter(x => x.grup !== 'Müşavir hesaplayıcıları').length, 70);
  assert.equal(MIHSAP.filter(x => x.grup === 'Müşavir hesaplayıcıları').length, 3);
  for (const x of [...MIHSAP, ...MIHSAP_SITE, ...DIGER_RAKIPLER]) {
    assert.ok(x.hizmetler.length > 0, `${x.rakip}: ${x.ozellik} karşılıksız`);
    x.hizmetler.forEach(varMi);
    assert.ok(KAYNAKLAR.has(x.kaynak), x.kaynak);
  }
  for (const b of BIZE_OZGU) b.hizmetler.forEach(varMi);
});

test('bağ: asistan hizmeti anlatırken yasal yükümlülüğünü de söyler', () => {
  assert.ok(hizmetinYukumlulukleri('fatura.satis').length >= 4);
  const metin = hizmetiAnlat(hizmet('fatura.satis')!);
  assert.ok(metin.includes('7 gün'));
  assert.ok(metin.includes('kâğıt fatura modülü hiç yapılmaz'));
  for (const y of YUKUMLULUKLER) assert.ok(asistanBaglami().includes(y.kural), y.kimlik);
});

test('bağ: her hizmet en az bir kaynağa izlenebilir (mevzuat, yükümlülük veya rakip)', () => {
  const rakipte = new Set([...MIHSAP, ...MIHSAP_SITE, ...DIGER_RAKIPLER].flatMap(x => x.hizmetler));
  for (const h of HIZMETLER) {
    assert.ok(h.mevzuat.length || hizmetinYukumlulukleri(h.kod).length || rakipte.has(h.kod), `${h.kod}: kaynaksız hizmet`);
  }
});

test('bağ: Mihsap sitesinin diğer sayfaları da eksiksiz eşlendi (fiyat tablosu 20, SSS 48)', () => {
  const say = (g: string) => MIHSAP_SITE.filter(x => x.grup === g).length;
  assert.equal(say('Fiyat karşılaştırma tablosu'), 20);
  assert.equal(say('Sık sorulan sorular'), 48);
  assert.ok(say('Defter-Beyan Sistemi sayfası') >= 10);
  assert.ok(say('Geliştiriciler / API') >= 4);
  const ozellikler = new Set(MIHSAP_SITE.map(x => x.grup + x.ozellik));
  assert.equal(ozellikler.size, MIHSAP_SITE.length, 'tekrar eden satır');
});
