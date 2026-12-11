import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, asistan, simdi, hata } from './yardim/ortam.ts';
import { stokKartiAc, stokHareketiYaz, stokDurumu, stokHareketleri, lotDurumu, miktarOku as m, envanterYontemiYaz, MIKTAR_OLCEGI } from '../src/stok/stok.ts';
import { depoAc, depoKapat, depoYenidenAc, depolar, depoTransferi, depoStoklari } from '../src/stok/depolar.ts';
import { fiyatListesiKaydet, fiyatBul } from '../src/stok/fiyat.ts';
import { merkezAc, satirEtiketle, kuralEkle, merkezRaporu, butceKaydet, butceKarsilastir, DAGITILMAMIS } from '../src/rapor/masrafMerkezi.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, alisFaturasiKaydet, faturaIptalEt } from '../src/belge/fatura.ts';

const bir = MIKTAR_OLCEGI;

ornek(['stok.depo'], 'çoklu depo: girişler depoya, transfer maliyeti korur ve fiş yazmaz, depoda olmayan mal çıkamaz, dolu depo kapanmaz', () => {
  const { depo, defter } = ortam();
  envanterYontemiYaz(depo, 'surekli', mert);
  const sube = depoAc(depo, { kod: 'SUBE1', ad: 'Moda şube' }, mert);
  assert.deepEqual(depolar(depo).map(d => d.kod), ['MERKEZ', 'SUBE1']);
  assert.throws(() => depoAc(depo, { kod: 'MERKEZ', ad: 'x' }, mert), hata('TEKRAR'));
  const k = stokKartiAc(depo, { ad: 'Kahve', birim: 'KGM', kdvOrani: 10n }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 100_000n, belge: 'A1' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'giris', miktar: m('10'), tutar: 140_000n, belge: 'A2', depoKodu: 'SUBE1' }, mert);
  assert.equal(stokDurumu(depo, k.kod, undefined, 'SUBE1').miktar, m('10'));
  assert.equal(stokDurumu(depo, k.kod, undefined, 'SUBE1').tutar, 120_000n, 'depo tutarı işletme ortalamasıyla');
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-03', tur: 'cikis', miktar: m('11'), belge: 'S1', depoKodu: 'SUBE1' }, mert), hata('STOK_EKSI'));
  const fisSayisi = depo.fisler().length;
  const t = depoTransferi(depo, { stokKodu: k.kod, tarih: '2026-11-03', kaynak: 'MERKEZ', hedef: 'SUBE1', miktar: m('4'), belge: 'TR-1' }, mert);
  assert.equal(depo.fisler().length, fisSayisi, 'transfer muhasebe fişi yazmaz (sürekli envanterde de)');
  assert.equal(t.cikis.tutar, t.giris.tutar); assert.equal(t.cikis.transferNo, t.giris.transferNo);
  assert.equal(stokDurumu(depo, k.kod).miktar, m('20')); assert.equal(stokDurumu(depo, k.kod).tutar, 240_000n, 'toplam değişmez');
  assert.equal(stokDurumu(depo, k.kod, undefined, 'MERKEZ').miktar, m('6'));
  assert.deepEqual(depoStoklari(depo).map(x => [x.depoKodu, x.miktar]), [['MERKEZ', m('6')], ['SUBE1', m('14')]]);
  assert.throws(() => depoTransferi(depo, { stokKodu: k.kod, tarih: '2026-11-03', kaynak: 'MERKEZ', hedef: 'MERKEZ', miktar: bir, belge: 'x' }, mert), hata('DEPO'));
  assert.throws(() => depoTransferi(depo, { stokKodu: k.kod, tarih: '2026-11-03', kaynak: 'MERKEZ', hedef: 'YOK', miktar: bir, belge: 'x' }, mert), hata('BULUNAMADI'));
  assert.throws(() => depoKapat(depo, 'SUBE1', mert), hata('DEPO'));
  assert.throws(() => depoAc(depo, { kod: 'X1', ad: 'x' }, asistan), hata('YETKI'));
  // Fatura depodan satar; iptal aynı depoya geri koyar.
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-04', kalemler: [{ aciklama: 'Kahve', miktar: '14', birim: 'KGM', birimFiyat: 20_000n, kdvOrani: 10n, stokKodu: k.kod, depoKodu: 'SUBE1' }] }, mert, simdi);
  assert.equal(stokDurumu(depo, k.kod, undefined, 'SUBE1').miktar, 0n);
  depoKapat(depo, 'SUBE1', mert);
  assert.deepEqual(depolar(depo).map(d => d.kod), ['MERKEZ']);
  assert.throws(() => faturaIptalEt(depo, defter, f.fatura.no, '2026-11-05', 'deneme', mert), hata('PASIF'), 'kapalı depoya geri giriş yapılamaz');
  depoYenidenAc(depo, 'SUBE1', mert);
  faturaIptalEt(depo, defter, f.fatura.no, '2026-11-05', 'deneme', mert);
  assert.equal(stokDurumu(depo, k.kod, undefined, 'SUBE1').miktar, m('14'));
});

ornek(['stok.lot'], 'lot: girişte lot zorunlu, çıkışta son kullanma tarihi en yakın lot önce (FEFO), elde olmayan lot çıkamaz', () => {
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Süt', birim: 'LTR', kdvOrani: 1n, takip: 'lot' }, mert);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 1000n, belge: 'A1' }, mert), hata('LOT'));
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 1000n, belge: 'A1', lotlar: [{ no: 'L1', miktar: m('9') }] }, mert), hata('LOT'), 'toplam eşit olmalı');
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 1000n, belge: 'A1', lotlar: [{ no: 'L-GEC', miktar: m('6'), skt: '2026-11-20' }, { no: 'L-ERKEN', miktar: m('4'), skt: '2026-11-10' }] }, mert);
  const c = stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'cikis', miktar: m('5'), belge: 'S1' }, mert);
  assert.deepEqual(c.hareket.lotlar, [{ no: 'L-ERKEN', miktar: m('4'), skt: '2026-11-10' }, { no: 'L-GEC', miktar: m('1'), skt: '2026-11-20' }]);
  assert.deepEqual(lotDurumu(depo, k.kod).map(l => [l.no, l.miktar]), [['L-GEC', m('5')]]);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-03', tur: 'cikis', miktar: m('1'), belge: 'S2', lotlar: [{ no: 'L-ERKEN', miktar: m('1') }] }, mert), hata('STOK_EKSI'));
});

test('lot: geriye tarihli çıkış sonradan o lottan yapılmış çıkışı eksiye düşürmez (FEFO ve elle seçim)', () => {
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Yoğurt', birim: 'KGM', kdvOrani: 1n, takip: 'lot' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('20'), tutar: 2000n, belge: 'A1', lotlar: [{ no: 'LA', miktar: m('10'), skt: '2026-11-10' }, { no: 'LB', miktar: m('10'), skt: '2026-11-20' }] }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-05', tur: 'cikis', miktar: m('10'), belge: 'S1', lotlar: [{ no: 'LA', miktar: m('10') }] }, mert);
  const c = stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-03', tur: 'cikis', miktar: m('10'), belge: 'S0' }, mert);
  assert.deepEqual(c.hareket.lotlar!.map(l => [l.no, l.miktar]), [['LB', m('10')]], 'LA 5 Kasım\'da zaten çıkmış');
  assert.deepEqual(lotDurumu(depo, k.kod), []);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-06', tur: 'giris', miktar: m('5'), tutar: 500n, belge: 'A2', lotlar: [{ no: 'LA', miktar: m('5') }] }, mert);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'cikis', miktar: m('1'), belge: 'S9', lotlar: [{ no: 'LA', miktar: m('1') }] }, mert), hata('STOK_EKSI'));
});

test('seri numarası: adet birimi, her numara bir birim ve tek, çıkışta seçim zorunlu; fatura seriyle satar', () => {
  const { depo, defter } = ortam();
  assert.throws(() => stokKartiAc(depo, { ad: 'Kablo', birim: 'MTR', kdvOrani: 20n, takip: 'seri' }, mert), hata('STOK'));
  const k = stokKartiAc(depo, { ad: 'Telefon', birim: 'C62', kdvOrani: 20n, takip: 'seri' }, mert);
  const t = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  alisFaturasiKaydet(depo, defter, { cariKodu: t.kod, no: 'KGT2026000000001', tarih: '2026-11-01', kalemler: [{ aciklama: 'Telefon', miktar: '2', birim: 'C62', birimFiyat: 1_000_000n, kdvOrani: 20n, stokKodu: k.kod, lotlar: [{ no: 'IMEI-1', miktar: '1' }, { no: 'IMEI-2', miktar: '1' }] }] }, mert, simdi);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'giris', miktar: bir, tutar: 1n, belge: 'A2', lotlar: [{ no: 'IMEI-1', miktar: bir }] }, mert), /zaten stokta/);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'giris', miktar: m('2'), tutar: 1n, belge: 'A2', lotlar: [{ no: 'X', miktar: m('2') }] }, mert), /tek bir birimdir/);
  assert.throws(() => stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'cikis', miktar: bir, belge: 'S1' }, mert), /seri numaraları seçilmeli/);
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-03', kalemler: [{ aciklama: 'Telefon', miktar: '1', birim: 'C62', birimFiyat: 1_500_000n, kdvOrani: 20n, stokKodu: k.kod, lotlar: [{ no: 'IMEI-2', miktar: '1' }] }] }, mert, simdi);
  assert.deepEqual(lotDurumu(depo, k.kod).map(l => l.no), ['IMEI-1']);
  faturaIptalEt(depo, defter, f.fatura.no, '2026-11-04', 'müşteri vazgeçti', mert);
  assert.deepEqual(lotDurumu(depo, k.kod).map(l => l.no), ['IMEI-1', 'IMEI-2'], 'iptal aynı seri numarasını geri koyar');
  assert.equal(stokHareketleri(depo, k.kod).length, 3);
});

ornek(['stok.fiyat'], 'fiyat listesi: cari listesi > genel liste > kart; miktar basamağı; KDV dahil liste; yeni liste eskisini geçer', () => {
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Çay', birim: 'KGM', kdvOrani: 20n, satisFiyati: 30_000n }, mert);
  const bayi = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd. Şti.', vergiNo: '9876543217' }, mert, simdi);
  assert.equal(fiyatBul(depo, k.kod, { tarih: '2026-11-01' })!.kaynak, 'stok-karti');
  fiyatListesiKaydet(depo, { kod: 'GENEL', ad: 'Perakende', paraBirimi: 'TRY', kdvDahil: true, baslangic: '2026-01-01', satirlar: [{ stokKodu: k.kod, fiyat: 36_000n }] }, mert);
  fiyatListesiKaydet(depo, { kod: 'ZAM', ad: 'Aralık zammı', paraBirimi: 'TRY', kdvDahil: true, baslangic: '2026-12-01', satirlar: [{ stokKodu: k.kod, fiyat: 42_000n }] }, mert);
  fiyatListesiKaydet(depo, { kod: 'BAYI', ad: 'Bayi', paraBirimi: 'TRY', kdvDahil: false, baslangic: '2026-01-01', bitis: '2026-12-31', cariKodlari: [bayi.kod],
    satirlar: [{ stokKodu: k.kod, fiyat: 25_000n }, { stokKodu: k.kod, fiyat: 22_000n, enAzMiktar: m('100') }] }, mert);
  assert.deepEqual(fiyatBul(depo, k.kod, { tarih: '2026-11-01' }), { birimFiyat: 30_000n, paraBirimi: 'TRY', kaynak: 'genel-liste', listeKodu: 'GENEL' }, 'KDV dahil 360 → hariç 300');
  assert.equal(fiyatBul(depo, k.kod, { tarih: '2026-12-05' })!.birimFiyat, 35_000n, 'yeni zam listesi');
  assert.equal(fiyatBul(depo, k.kod, { tarih: '2026-11-01', cariKodu: bayi.kod, miktar: m('10') })!.birimFiyat, 25_000n);
  assert.equal(fiyatBul(depo, k.kod, { tarih: '2026-11-01', cariKodu: bayi.kod, miktar: m('150') })!.birimFiyat, 22_000n);
  assert.equal(fiyatBul(depo, k.kod, { tarih: '2027-01-05', cariKodu: bayi.kod })!.kaynak, 'genel-liste', 'süresi biten bayi listesi');
  assert.equal(fiyatBul(depo, k.kod, { tarih: '2026-11-01', paraBirimi: 'EUR' }), undefined);
  assert.throws(() => fiyatListesiKaydet(depo, { kod: 'X1', ad: 'x', paraBirimi: 'TRY', kdvDahil: false, baslangic: '2026-01-01', satirlar: [{ stokKodu: k.kod, fiyat: 1n }, { stokKodu: k.kod, fiyat: 2n }] }, mert), hata('FIYAT'));
});

ornek(['rapor.masraf-merkezi', 'rapor.butce'], 'masraf merkezi: etiketle dağıtım, kural, dağıtılmamış; toplam dönem sonucuna eşit; bütçe karşılaştırması', () => {
  const { depo, defter } = ortam();
  merkezAc(depo, { kod: 'MAGAZA', ad: 'Mağaza' }, mert);
  merkezAc(depo, { kod: 'DEPO', ad: 'Depo' }, mert);
  const kira = defter.kaydet({ tarih: '2026-11-05', aciklama: 'Kasım kirası', satirlar: [{ hesap: '770', borc: 1_000_001n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1_000_001n }] }, mert);
  defter.kaydet({ tarih: '2026-11-06', aciklama: 'Kargo gideri', satirlar: [{ hesap: '760', borc: 50_000n, alacak: 0n }, { hesap: '100', borc: 0n, alacak: 50_000n }] }, mert);
  defter.kaydet({ tarih: '2026-11-07', aciklama: 'Kırtasiye', satirlar: [{ hesap: '770', borc: 20_000n, alacak: 0n }, { hesap: '100', borc: 0n, alacak: 20_000n }] }, mert);
  defter.kaydet({ tarih: '2026-11-08', aciklama: 'Satış', satirlar: [{ hesap: '100', borc: 300_000n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 300_000n }] }, mert);
  satirEtiketle(depo, kira.yevmiyeNo, 1, [{ merkez: 'MAGAZA', pay: 6000 }, { merkez: 'DEPO', pay: 4000 }], mert, simdi);
  assert.throws(() => satirEtiketle(depo, kira.yevmiyeNo, 1, [{ merkez: 'MAGAZA', pay: 5000 }], mert, simdi), hata('MERKEZ'));
  kuralEkle(depo, { hesapOneki: '760', merkez: 'DEPO' }, mert);
  kuralEkle(depo, { hesapOneki: '600', merkez: 'MAGAZA' }, mert);
  const r = merkezRaporu(depo, '2026-11-01', '2026-11-30');
  const bul = (k: string) => r.find(x => x.merkez === k)!;
  assert.equal(bul('MAGAZA').gider, 600_001n, 'kuruş son paya'); assert.equal(bul('DEPO').gider, 400_000n + 50_000n);
  assert.equal(bul('MAGAZA').gelir, 300_000n);
  assert.equal(bul(DAGITILMAMIS).gider, 20_000n);
  assert.equal(r.reduce((a, x) => a + x.sonuc, 0n), 300_000n - 1_000_001n - 50_000n - 20_000n, 'toplam = dönem sonucu');
  assert.equal(depo.fisler().find(f => f.yevmiyeNo === kira.yevmiyeNo)!.ozet, kira.ozet, 'yasal defter değişmedi');
  butceKaydet(depo, { kod: 'ANA', ad: '2026 bütçesi', yil: 2026, satirlar: [
    { hesap: '770', merkez: 'MAGAZA', aylar: Array(12).fill(500_000n) }, { hesap: '600', aylar: Array(12).fill(400_000n) }] }, mert);
  const b = butceKarsilastir(depo, 2026, 'ANA', 11);
  assert.deepEqual(b.map(x => [x.hesap, x.plan, x.gerceklesen, x.asim]), [['770', 5_500_000n, 600_001n, false], ['600', 4_400_000n, 300_000n, true]]);
  // İade (610) bütçede gider gibi izlenir: 400 TL plan, 100 TL iade → aşım yok
  defter.kaydet({ tarih: '2026-11-09', aciklama: 'İade', satirlar: [{ hesap: '610', borc: 10_000n, alacak: 0n }, { hesap: '100', borc: 0n, alacak: 10_000n }] }, mert);
  butceKaydet(depo, { kod: 'IADE', ad: 'iade', yil: 2026, satirlar: [{ hesap: '610', aylar: [...Array(10).fill(0n), 40_000n, 0n] }] }, mert);
  assert.deepEqual(butceKarsilastir(depo, 2026, 'IADE', 11).map(x => [x.gerceklesen, x.asim, x.gelir]), [[10_000n, false, false]]);
  // Kapanış fişi rapora girmez
  defter.kaydet({ tarih: '2026-11-30', aciklama: 'Kapanış', kaynakBelge: 'KAPANIS-2026', satirlar: [{ hesap: '600', borc: 300_000n, alacak: 0n }, { hesap: '690', borc: 0n, alacak: 300_000n }] }, mert);
  assert.equal(merkezRaporu(depo, '2026-11-01', '2026-11-30').find(x => x.merkez === 'MAGAZA')!.gelir, 300_000n);
  assert.throws(() => butceKaydet(depo, { kod: 'X', ad: 'x', yil: 2026, satirlar: [] }, mert), hata('BUTCE'));
  assert.throws(() => butceKaydet(depo, { kod: 'XX', ad: 'x', yil: 2026, satirlar: [{ hesap: '100', aylar: Array(12).fill(0n) }] }, mert), hata('HESAP'));
});

test('motor: depo, transfer, fiyat, masraf merkezi uçları', async () => {
  const { motorBaslat } = await import('../src/arayuz/motor.ts');
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Kahve', birim: 'KGM', kdvOrani: 10n, satisFiyati: 50_000n }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('10'), tutar: 100_000n, belge: 'A1' }, mert);
  const mo = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, belirtec: 'b-stk', saat: () => simdi });
  const api = async (yol: string, govde?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${mo.port}/api${yol}`, govde === undefined ? { headers: { 'x-denk-belirtec': 'b-stk' } }
      : { method: 'POST', headers: { 'x-denk-belirtec': 'b-stk', 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify(govde) });
    return { kod: r.status, v: await r.json() as any };
  };
  try {
    assert.equal((await api('/depo', { kod: 'SUBE1', ad: 'Şube' })).kod, 200);
    assert.equal((await api('/depo/transfer', { stokKodu: k.kod, tarih: '2026-11-02', kaynak: 'MERKEZ', hedef: 'SUBE1', miktar: '3', belge: 'TR1' })).kod, 200);
    const d = await api('/depolar');
    assert.deepEqual(d.v.stoklar.map((x: any) => [x.depoKodu, x.miktar]), [['MERKEZ', '70000'], ['SUBE1', '30000']]);
    assert.equal((await api(`/fiyat?stok=${k.kod}`)).v.birimFiyat, '50000');
    assert.equal((await api('/masraf-merkezi', { kod: 'MAGAZA', ad: 'Mağaza' })).kod, 200);
    assert.equal((await api('/masraf-merkezleri')).v.merkezler.length, 1);
  } finally { mo.sunucu.close(); }
});
