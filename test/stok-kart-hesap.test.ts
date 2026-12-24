import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { altHesapAc, altHesapDurumu, hesapPlaniListesi } from '../src/kartlar/altHesap.ts';
import { stokKartiAc, stokKartiGuncelle, faturaAdiEkle, faturaAdindanBul, barkodGecerliMi, barkodSahibi, icBarkodUret, stokHareketiYaz, miktarOku } from '../src/stok/stok.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const kasiyer: Kullanici = { id: 'u3', ad: 'Ali', rol: 'calisan' };
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

test('hesap planı: grup alt hesabı (153.01), elle kod, tekrar ve yetki; liste cari alt hesaplarını da gösterir', () => {
  const depo = new SqliteDepo(':memory:');
  const icecek = altHesapAc(depo, { ust: '153', ad: 'İçecekler' }, mert);
  assert.equal(icecek.kod, '153.01');
  assert.equal(altHesapAc(depo, { ust: '153', ad: 'Temizlik' }, mert).kod, '153.02');
  assert.equal(altHesapAc(depo, { ust: '770', ad: 'Kira giderleri', kod: '770.10' }, mert).kod, '770.10');
  assert.throws(() => altHesapAc(depo, { ust: '770', ad: 'Yine', kod: '770.10' }, mert), hata('TEKRAR'));
  assert.throws(() => altHesapAc(depo, { ust: '770', ad: 'Yanlış', kod: '153.05' }, mert), hata('HESAP'));
  assert.throws(() => altHesapAc(depo, { ust: '999', ad: 'Yok' }, mert), hata('HESAP'));
  assert.throws(() => altHesapAc(depo, { ust: '153', ad: 'Kasiyer' }, kasiyer), hata('YETKI'));
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, new Date('2026-11-30T09:00:00Z'));
  const plan = hesapPlaniListesi(depo);
  const h153 = plan.find(h => h.kod === '153')!;
  assert.deepEqual(h153.alt.map(a => [a.kod, a.ad, a.kaynak]), [['153.01', 'İçecekler', 'elle'], ['153.02', 'Temizlik', 'elle']]);
  assert.ok(plan.find(h => h.kod === '120')!.alt.some(a => a.kod === c.alacakHesabi && a.ad === 'Ayşe Demir' && a.kaynak === 'cari'));
  assert.equal(altHesapDurumu(depo, '153.02', true, mert).pasif, true);
});

test('stok kartı: barkod kontrol hanesi, ek barkodlar tekrar etmez, iç barkod, faturadaki adlar, hesaplar', () => {
  const depo = new SqliteDepo(':memory:');
  assert.equal(barkodGecerliMi('8690504000017'), false);
  assert.equal(barkodGecerliMi('4006381333931'), true);
  assert.equal(barkodGecerliMi('ICKOD-12'), true, 'sayısal olmayan iç kod serbest');
  altHesapAc(depo, { ust: '153', ad: 'İçecekler' }, mert);
  assert.doesNotThrow(() => stokKartiAc(depo, { ad: 'Kola eski', birim: 'C62', kdvOrani: 20n, barkod: '4006381333932' }, mert), 'kontrol hanesi tutmayan barkod engellenmez, ekran uyarır');
  const kola = stokKartiAc(depo, { ad: 'Kola 330 ml', birim: 'C62', kdvOrani: 20n, stokHesabi: '153.01', barkod: '4006381333931', barkodlar: ['96385074'], satisHesabi: '600', maliyetHesabi: '621' }, mert);
  assert.equal(barkodSahibi(depo, '96385074')!.kod, kola.kod);
  assert.throws(() => stokKartiAc(depo, { ad: 'Başka', birim: 'C62', kdvOrani: 20n, barkodlar: ['96385074'] }, mert), hata('TEKRAR'));
  assert.throws(() => stokKartiAc(depo, { ad: 'Yanlış hesap', birim: 'C62', kdvOrani: 20n, satisHesabi: '770' }, mert), hata('HESAP'));
  const ic = icBarkodUret(depo);
  assert.match(ic, /^20\d{11}$/); assert.ok(barkodGecerliMi(ic));
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Toptancı A.Ş.', vergiNo: '4567890128' }, mert, new Date('2026-11-30T09:00:00Z'));
  faturaAdiEkle(depo, kola.kod, 'COCA COLA KUTU 330ML', t.kod, mert);
  faturaAdiEkle(depo, kola.kod, 'coca cola kutu 330ml', t.kod, mert);
  assert.equal(stokKartiGuncelle(depo, kola.kod, {}, mert).faturaAdlari!.length, 1, 'aynı satıcıyla aynı ad bir kez');
  assert.equal(faturaAdindanBul(depo, 'Coca Cola Kutu 330ml', t.kod)!.kod, kola.kod);
  assert.equal(faturaAdindanBul(depo, 'kola 330 ml')!.kod, kola.kod, 'kart adıyla da bulunur');
  // Hareketten sonra birim ve ana hesap değişmez, alt hesap değişebilir.
  stokHareketiYaz(depo, { stokKodu: kola.kod, tarih: '2026-11-01', tur: 'giris', miktar: miktarOku('10'), tutar: 10_000n, belge: 'A1' }, mert);
  assert.throws(() => stokKartiGuncelle(depo, kola.kod, { birim: 'KGM' }, mert), hata('STOK'));
  assert.throws(() => stokKartiGuncelle(depo, kola.kod, { stokHesabi: '150' }, mert), hata('HESAP'));
  assert.equal(stokKartiGuncelle(depo, kola.kod, { stokHesabi: '153', satisFiyati: 2_500n }, mert).satisFiyati, 2_500n);
});
