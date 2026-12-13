import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ortam, mert, calisan, simdi, hata } from './yardim/ortam.ts';
import { cariAc, cariOku } from '../src/kartlar/cari.ts';
import { stokKartiAc, stokHareketiYaz, miktarOku, stokDurumu, irsaliyeStokGunu, irsaliyeStokGunuYaz } from '../src/stok/stok.ts';
import { satisBelgesiOlustur, teklifSonuclandir, sonrakiBelge, belgedenFatura, irsaliyeIptal, faturalanmamisIrsaliyeler, satisBelgesi, eIrsaliyeZorunluMu } from '../src/satis/siparis.ts';
import { carileriIceAl, carilerDisa, stoklariIceAl, yevmiyeDisa, BOM } from '../src/genel/excel.ts';
import { bildir, bildirimler, okundu } from '../src/genel/bildirim.ts';
import { KISAYOLLAR } from '../src/genel/kisayol.ts';
import { baglantiKaydet } from '../src/genel/baglanti.ts';
import { yedekAl, yedekDogrula, maskele, maskeyiAc, kvkkBasvurusu, kisiselVeriEnvanteri } from '../src/guvenlik/guvenlik.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { HIZMETLER } from '../src/bilgi/index.ts';

ornek(['satis.siparis-irsaliye', 'fatura-7-gun'], 'teklif → sipariş → kısmi irsaliye → fatura; stok faturayla düşer, 7 gün uyarısı', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const s = stokKartiAc(depo, { ad: 'Kahve', birim: 'KGM', kdvOrani: 10n }, mert);
  stokHareketiYaz(depo, { stokKodu: s.kod, tarih: '2026-11-01', tur: 'giris', miktar: miktarOku('100'), tutar: 1_000_000n, belge: 'A' }, mert);
  const kal = [{ aciklama: 'Kahve', miktar: '10', birim: 'KGM', birimFiyat: 20_000n, kdvOrani: 10n, stokKodu: s.kod }];
  const t = satisBelgesiOlustur(depo, { tur: 'teklif', cariKodu: m.kod, tarih: '2026-11-02', kalemler: kal, gecerlilik: '2026-11-15' }, mert);
  assert.equal(t.no, 'TKL2026000000001');
  assert.throws(() => sonrakiBelge(depo, t.no, 'siparis', '2026-11-03', mert), hata('DURUM'));
  teklifSonuclandir(depo, t.no, true, mert);
  const sip = sonrakiBelge(depo, t.no, 'siparis', '2026-11-03', mert);
  assert.equal(satisBelgesi(depo, t.no)!.durum, 'tamam');
  const irs = sonrakiBelge(depo, sip.no, 'irsaliye', '2026-11-04', mert, ['4'], '2026-11-04');
  assert.equal(satisBelgesi(depo, sip.no)!.durum, 'kismi');
  assert.throws(() => sonrakiBelge(depo, sip.no, 'irsaliye', '2026-11-04', mert, ['7'], '2026-11-04'), hata('MIKTAR'));
  assert.deepEqual(faturalanmamisIrsaliyeler(depo, '2026-11-09').map(x => x.durum), ['yaklasti']);
  assert.deepEqual(faturalanmamisIrsaliyeler(depo, '2026-11-12').map(x => x.durum), ['sure-gecti']);
  const f = belgedenFatura(depo, defter, irs.no, '2026-11-08', mert, simdi);
  assert.equal(f.fatura.toplam.matrah, 80_000n);
  assert.equal(stokDurumu(depo, s.kod).miktar, miktarOku('96'));
  assert.deepEqual(faturalanmamisIrsaliyeler(depo, '2026-11-12'), []);
  assert.equal(eIrsaliyeZorunluMu(depo, '2026-08-01', 2_000_000_000n).zorunlu, true);
  // GT 509 IV.3.6: 2025 hasılatı eşiği aşan, 1.7.2026'dan önce zorunlu değil; iki yıl önce aşan zaten zorunlu
  const once = eIrsaliyeZorunluMu(depo, '2026-03-01', 2_000_000_000n);
  assert.deepEqual([once.zorunlu, once.baslangic], [false, '2026-07-01']);
  assert.equal(eIrsaliyeZorunluMu(depo, '2026-03-01', 0n, 2_000_000_000n).zorunlu, true);
  assert.equal(eIrsaliyeZorunluMu(depo, '2026-08-01', 999_999_999n).zorunlu, false);
});

test('stok çıkış günü irsaliye seçilirse stok sevk gününde düşer, fatura tekrar düşürmez; irsaliye iptali geri alır', () => {
  const { depo, defter } = ortam();
  const m = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  const s = stokKartiAc(depo, { ad: 'Kahve', birim: 'KGM', kdvOrani: 10n }, mert);
  stokHareketiYaz(depo, { stokKodu: s.kod, tarih: '2026-11-01', tur: 'giris', miktar: miktarOku('100'), tutar: 1_000_000n, belge: 'A' }, mert);
  assert.equal(irsaliyeStokGunu(depo), 'fatura');
  assert.throws(() => irsaliyeStokGunuYaz(depo, 'irsaliye', calisan, false), hata('YETKI'));
  irsaliyeStokGunuYaz(depo, 'irsaliye', mert, false);
  const kal = [{ aciklama: 'Kahve', miktar: '10', birim: 'KGM', birimFiyat: 20_000n, kdvOrani: 10n, stokKodu: s.kod }];
  const sip = satisBelgesiOlustur(depo, { tur: 'siparis', cariKodu: m.kod, tarih: '2026-11-02', kalemler: kal }, mert);
  const irs = sonrakiBelge(depo, sip.no, 'irsaliye', '2026-11-04', mert, ['4'], '2026-11-04');
  assert.equal(stokDurumu(depo, s.kod, '2026-11-04').miktar, miktarOku('96'));
  assert.throws(() => irsaliyeStokGunuYaz(depo, 'fatura', mert, faturalanmamisIrsaliyeler(depo, '2026-11-30').length > 0), hata('YONTEM'));
  belgedenFatura(depo, defter, irs.no, '2026-11-08', mert, simdi);
  assert.equal(stokDurumu(depo, s.kod).miktar, miktarOku('96'), 'fatura stoğu ikinci kez düşürmez');
  // Faturalanmamış irsaliyenin iptali stoğu ve siparişin açık miktarını geri açar
  const irs2 = sonrakiBelge(depo, sip.no, 'irsaliye', '2026-11-09', mert, ['3'], '2026-11-09');
  assert.equal(stokDurumu(depo, s.kod).miktar, miktarOku('93'));
  assert.throws(() => irsaliyeIptal(depo, irs.no, '2026-11-10', 'x', mert), hata('DURUM'));
  irsaliyeIptal(depo, irs2.no, '2026-11-10', 'Müşteri vazgeçti', mert);
  assert.equal(stokDurumu(depo, s.kod).miktar, miktarOku('96'));
  assert.equal(satisBelgesi(depo, sip.no)!.aktarilan[0], miktarOku('4'));
  assert.equal(satisBelgesi(depo, irs2.no)!.durum, 'iptal');
});

ornek(['genel.excel'], 'excel: cari içe aktarımı satır satır doğrular, dışa aktarım BOM ve ; ile', () => {
  const { depo, defter } = ortam();
  const csv = 'Tür;Unvan;Vergi No;İl\nmüşteri;"Kafe; Ltd.";9876543217;İzmir\ntedarikçi;Hatalı;123\n;Ayşe Demir;10000000146;';
  const r = carileriIceAl(depo, csv, mert);
  assert.equal(r.eklenen, 2);
  assert.equal(r.hatalar[0]!.satir, 3);
  const d = carilerDisa(depo);
  assert.ok(d.startsWith(BOM) && d.includes('"Kafe; Ltd."'));
  assert.equal(stoklariIceAl(depo, 'Kod;Ad;Birim;KDV\nK1;Kahve;KGM;10\nK2;Çay;KGM;18', mert).eklenen, 1);
  satisFaturasiKes(depo, defter, { cariKodu: 'C00001', tarih: '2026-11-02', kalemler: [{ aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 100n, kdvOrani: 20n }] }, mert, simdi);
  assert.match(yevmiyeDisa(defter.fisler(), '2026-01-01', '2026-12-31'), /120\.0001;1,20;0,00/);
});

ornek(['genel.bildirim', 'genel.kisayol', 'ayar.baglanti'], 'bildirim tekrar etmez; kısayollar çakışmaz ve var olan hizmete bağlı; bağlantıya gizli anahtar yazılmaz', () => {
  const { depo } = ortam();
  assert.equal(bildir(depo, { anahtar: 'kdv-2026-11', tur: 'vergi', baslik: 'KDV', metin: '28 Kasım', onem: 'uyari', tarih: '2026-11-20', hizmet: 'vergi.takvim' }), true);
  assert.equal(bildir(depo, { anahtar: 'kdv-2026-11', tur: 'vergi', baslik: 'KDV', metin: '28 Kasım', onem: 'uyari', tarih: '2026-11-20', hizmet: 'vergi.takvim' }), false);
  okundu(depo, 'kdv-2026-11', 'u1');
  assert.equal(bildirimler(depo, 'u1', true).length, 0);
  assert.equal(bildirimler(depo, 'u2', true).length, 1);
  assert.equal(new Set(KISAYOLLAR.map(k => k.tus)).size, KISAYOLLAR.length);
  for (const k of KISAYOLLAR) assert.ok(HIZMETLER.some(h => h.kod === k.hizmet), k.hizmet);
  assert.throws(() => baglantiKaydet(depo, { kod: 'ENT', tur: 'entegrator', ad: 'X', acik: true, ayarlar: { apiKey: 'abc' } }, mert), hata('GIZLI'));
  assert.throws(() => baglantiKaydet(depo, { kod: 'AI', tur: 'yapay-zeka', ad: 'X', acik: true, ayarlar: { model: 'sk-abc123' } }, mert), hata('GIZLI'));
  assert.throws(() => baglantiKaydet(depo, { kod: 'AI', tur: 'yapay-zeka', ad: 'X', acik: true, ayarlar: {} }, calisan), hata('YETKI'));
  baglantiKaydet(depo, { kod: 'ENT', tur: 'entegrator', ad: 'X', acik: true, ayarlar: { kullanici: 'firma1' }, gizliAnahtar: 'denk/entegrator' }, mert);
});

ornek(['ayar.guvenlik'], 'yedek: şifreli ve şifresiz yedek, özet ve zincir doğrulaması, yanlış parola', () => {
  const { depo, defter } = ortam();
  cariAc(depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '9876543217' }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: 'C00001', tarih: '2026-11-02', kalemler: [{ aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 100n, kdvOrani: 20n }] }, mert, simdi);
  const dizin = mkdtempSync(join(tmpdir(), 'denk-'));
  const y1 = yedekAl(depo, join(dizin, 'y1.nzm'));
  const d1 = yedekDogrula(y1.yol, y1.ozet);
  assert.equal(d1.fisler().length, 1); d1.kapat();
  assert.throws(() => yedekAl(depo, y1.yol), hata('YEDEK'));
  const y2 = yedekAl(depo, join(dizin, 'y2.nzm'), 'çok-gizli-parola');
  assert.equal(y2.sifreli, true);
  assert.throws(() => yedekDogrula(y2.yol, y2.ozet, 'yanlış-parola-123'), hata('PAROLA'));
  const d2 = yedekDogrula(y2.yol, y2.ozet, 'çok-gizli-parola');
  assert.equal(d2.fisler().length, 1); d2.kapat();
  assert.throws(() => yedekDogrula(y1.yol, y2.ozet), hata('YEDEK'));
});

ornek(['KVKK', 'kvkk', 'ayar.guvenlik'], 'KVKK: maskeleme geri açılır; saklama süresi dolmadan silme reddedilir, kayıtsız kişi anonimleştirilir', () => {
  const m = maskele('Ayşe 10000000146 TR33 0006 1005 1978 6457 8413 26 ayse@ornek.com 0532 123 45 67 tutar 12345678901');
  assert.ok(!m.metin.includes('10000000146') && !m.metin.includes('ayse@') && m.metin.includes('12345678901'));
  assert.equal(maskeyiAc(m.metin, m.harita).includes('ayse@ornek.com'), true);
  const { depo, defter } = ortam();
  const k = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146', telefon: '05321234567' }, mert, simdi);
  const k2 = cariAc(depo, { tur: 'musteri', unvan: 'Veli Kaya', vergiNo: '10000000078' }, mert, simdi);
  assert.equal(kisiselVeriEnvanteri(depo).length, 2);
  satisFaturasiKes(depo, defter, { cariKodu: k.kod, tarih: '2026-11-02', kalemler: [{ aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 100n, kdvOrani: 20n }] }, mert, simdi);
  assert.match(kvkkBasvurusu(depo, k.kod, 'silme', mert, '2026-12-01').sonuc, /2037-01-01/);
  assert.equal(kvkkBasvurusu(depo, k2.kod, 'silme', mert, '2026-12-01').sonuc, 'Kişisel veriler anonimleştirildi');
  assert.equal(cariOku(depo, k2.kod)!.vergiNo, undefined);
});
