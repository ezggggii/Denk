import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AMAC, HIZMETLER, MEVZUAT, hizmetBul, hizmetinMevzuati, asistanBaglami, programiTanit, katalogMarkdown } from '../src/bilgi/index.ts';
import { KDV_ORANLARI, VUK_TUTARLARI } from '../src/cekirdek/kurallar.ts';

test('bilgi: her hizmetin kodu tekil ve zorunlu alanları dolu', () => {
  const kodlar = new Set<string>();
  for (const h of HIZMETLER) {
    assert.ok(!kodlar.has(h.kod), `tekrar eden kod: ${h.kod}`);
    kodlar.add(h.kod);
    assert.match(h.kod, /^[a-z]+\.[a-z-]+$/, h.kod);
    for (const alan of ['ad', 'amac', 'strateji', 'ekran'] as const) assert.ok(h[alan].trim().length > 3, `${h.kod}.${alan} boş`);
    assert.ok(h.kimKullanir.length > 0, `${h.kod}: kim kullanır boş`);
    assert.ok(h.neIcinKullanilir.length > 0, `${h.kod}: ne için kullanılır boş`);
    assert.ok(h.otomasyon.length > 0, `${h.kod}: otomasyon boş`);
  }
});

test('bilgi: hizmetlerin ve kural tablolarının mevzuat kimlikleri tanımlı', () => {
  for (const h of HIZMETLER) assert.doesNotThrow(() => hizmetinMevzuati(h), h.kod);
  for (const t of [KDV_ORANLARI, VUK_TUTARLARI]) for (const k of t.tumu()) {
    assert.ok(k.mevzuat && MEVZUAT.has(k.mevzuat), `${t.ad} ${k.baslangic}: mevzuat bağlantısı yok`);
  }
});

test('bilgi: doğrulanmamış mevzuat doğrulanmış gibi gösterilmez', () => {
  for (const m of MEVZUAT.values()) assert.equal(m.dogrulandi, false, `${m.kimlik} SMMM onayı olmadan doğrulandı işaretlenemez`);
});

test('bilgi: gereksinimlerdeki her ana ekranın en az bir hizmeti var', () => {
  const ekranlar = ['Faturalar', 'Giderler ve Fişler', 'Cari Hesaplar', 'Kasa ve Banka', 'Stok', 'Raporlar', 'e-Belgeler', 'Mali Müşavirim', 'Müşavir Paneli', 'Ayarlar', 'Ana Sayfa', 'Bildirimler'];
  for (const e of ekranlar) assert.ok(HIZMETLER.some(h => h.ekran.includes(e)), `${e} ekranı katalogda yok`);
});

test('bilgi: Mihsap hesaplayıcıları ve temel farklar katalogda', () => {
  const metin = JSON.stringify(HIZMETLER);
  for (const x of ['Gelir vergisi hesabı', 'Finansman gider kısıtlaması', 'Binek otomobil gider kısıtlaması', 'mükerrer', 'Z raporu', 'WhatsApp']) assert.ok(metin.includes(x), x);
  assert.ok(HIZMETLER.some(h => h.tur === 'temel') && HIZMETLER.some(h => h.tur === 'fark'));
});

test('bilgi: asistan soruyu doğru hizmete yönlendirir', () => {
  const ilk = (s: string) => hizmetBul(s)[0]?.kod;
  assert.equal(ilk('Z raporunu nasıl yüklerim?'), 'belge.yukle');
  assert.equal(ilk('Bu ay ne kadar KDV ödeyeceğim'), 'vergi.kdv');
  assert.equal(ilk('Yanlış faturayı nasıl iptal ederim'), 'defter.ters-kayit');
  assert.equal(ilk('Luca\'ya aktarım yapmak istiyorum'), 'musavir.aktarim');
  assert.equal(ilk('banka ekstresini eşleştir'), 'banka.hareket');
  assert.deepEqual(hizmetBul('xyzqw'), []);
});

test('bilgi: asistan bağlamı amacı, ilkeleri ve tüm hizmetleri içerir', () => {
  const b = asistanBaglami('tevkifatlı fatura nasıl kesilir');
  assert.ok(b.includes(AMAC.misyon));
  for (const i of AMAC.ilkeler) assert.ok(b.includes(i));
  for (const h of HIZMETLER) assert.ok(b.includes(`[${h.kod}]`), h.kod);
  assert.ok(b.includes('KDVK 9'), 'ilgili hizmetin mevzuatı eklenmeli');
  assert.ok(programiTanit().includes('Bunlara ek olarak'));
});

test('bilgi: docs/HIZMETLER.md katalogla güncel (npm run katalog)', () => {
  const dosya = readFileSync(new URL('../docs/HIZMETLER.md', import.meta.url), 'utf8');
  assert.equal(dosya, katalogMarkdown());
});

test('bilgi: sorulacaklar listesi hizmetlere bağlı, kimlikler tekil, docs/SORULACAKLAR.md güncel', async () => {
  const { SORULAR, sorularMarkdown, dogrulanacakKurallar } = await import('../src/bilgi/sorular.ts');
  const kodlar = new Set(HIZMETLER.map(h => h.kod));
  const kim = new Set<string>();
  for (const s of SORULAR) {
    assert.ok(!kim.has(s.kimlik), s.kimlik); kim.add(s.kimlik);
    for (const h of s.hizmetler) assert.ok(kodlar.has(h), `${s.kimlik}: ${h}`);
  }
  assert.ok(dogrulanacakKurallar().length > 20);
  assert.equal(readFileSync(new URL('../docs/SORULACAKLAR.md', import.meta.url), 'utf8'), sorularMarkdown());
});
