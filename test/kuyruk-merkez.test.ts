import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { belgeEkle, belgeOnayla, otomatikOnayAyarla, otomatikOnayla } from '../src/belge/kuyruk.ts';
import { metindenOku } from '../src/belge/okuyucu.ts';
import { merkezAc, merkezRaporu } from '../src/rapor/masrafMerkezi.ts';

const fis = (odeme: string) => ['ÖRNEK GIDA MARKET LTD. ŞTİ.', 'Kadıköy V.D. 9876543217', 'TARİH: 05.11.2026', 'FİŞ NO: 0042', 'Z NO: 12',
  'KDV %20 *20,00', 'TOPKDV *20,00', 'TOPLAM *120,00', odeme].join('\n');

test('metindenOku: fişte ödeme şekli (nakit, kart, parçalı) okunur', () => {
  assert.equal(metindenOku(fis('NAKİT *120,00')).odeme, 'nakit');
  assert.equal(metindenOku(fis('KREDİ KARTI *120,00')).odeme, 'kart');
  assert.equal(metindenOku(fis('BANKA KARTI\n*120,00')).odeme, 'kart', 'tutar alt satırda');
  assert.equal(metindenOku(fis('NAKİT *20,00\nKREDİ KARTI *100,00')).odeme, undefined, 'parçalı ödemede karar kullanıcıda');
  assert.equal(metindenOku(fis('KREDİ KARTI *0,00\nNAKİT *120,00')).odeme, 'nakit', 'sıfır tutarlı satır sayılmaz');
  assert.equal(metindenOku(fis('')).odeme, undefined);
  assert.equal(metindenOku('XYZ A.Ş.\nFATURA\nKREDİ KARTI 10,00').odeme, undefined, 'yalnız perakende fişte');
});

ornek(['belge.yukle', 'rapor.masraf-merkezi'], 'kartla ödenen fiş kasadan düşülmez; seçilen hesap ve masraf merkezi satıcıdan öğrenilir', () => {
  const { depo, defter } = ortam();
  merkezAc(depo, { kod: 'SUBE-1', ad: 'Kadıköy şubesi' }, mert);
  const b1 = belgeEkle(depo, { kanal: 'yukleme', dosyaAdi: 'f1.jpg', okunan: metindenOku(fis('KREDİ KARTI *120,00')) }, simdi);
  assert.equal(b1.oneri?.karsiHesap, undefined);
  assert.throws(() => belgeOnayla(depo, defter, b1.id, {}, mert, simdi), hata('ALAN'));
  const r1 = belgeOnayla(depo, defter, b1.id, { giderHesabi: '770', karsiHesap: '300', merkez: 'SUBE-1' }, mert, simdi);
  assert.equal(r1.fis.satirlar.at(-1)!.hesap, '300');

  // İkinci fiş: hesap, kart hesabı ve merkez önerilir; otomatik onay da öğrenileni kullanır.
  const ikinci = metindenOku(fis('KREDİ KARTI *120,00').replace('FİŞ NO: 0042', 'FİŞ NO: 0043'));
  const b2 = belgeEkle(depo, { kanal: 'yukleme', dosyaAdi: 'f2.jpg', okunan: { ...ikinci, guven: 99 } }, simdi);
  assert.deepEqual([b2.oneri?.giderHesabi, b2.oneri?.karsiHesap, b2.oneri?.merkez], ['770', '300', 'SUBE-1']);
  otomatikOnayAyarla(depo, { acik: true, enAzGuven: 90, azamiTutar: 100_000n, turler: ['perakende-fis'] }, mm, simdi);
  const oto = otomatikOnayla(depo, defter, simdi);
  assert.deepEqual(oto.onaylanan, [b2.id], JSON.stringify(oto.atlanan));

  const sube = merkezRaporu(depo, '2026-11-01', '2026-11-30').find(m => m.merkez === 'SUBE-1')!;
  assert.equal(sube.gider, 20_000n, 'iki fişin 100,00 TL matrahı merkeze');
  assert.ok(!defter.fisler().some(f => f.satirlar.some(s => s.hesap.startsWith('100'))), 'kasa kullanılmadı');
});

test('boş merkez öğrenilmiş merkezi kullanmaz; bilinmeyen merkez kaydı geri alır', () => {
  const { depo, defter } = ortam();
  merkezAc(depo, { kod: 'PROJE-A', ad: 'A projesi' }, mert);
  const fat = (no: string) => belgeEkle(depo, { kanal: 'yukleme', dosyaAdi: `${no}.pdf`, okunan: {
    tur: 'alis-faturasi', vkn: '9876543217', no, tarih: '2026-11-02', kdvGruplari: [{ oran: 20n, matrah: 100_000n, kdv: 20_000n }], toplam: 120_000n, guven: 100,
  } }, simdi);
  const a = fat('TOP2026000000001');
  assert.throws(() => belgeOnayla(depo, defter, a.id, { merkez: 'YOK' }, mert, simdi), hata('BULUNAMADI'));
  assert.equal(defter.fisler().length, 0, 'işlem geri alındı');
  belgeOnayla(depo, defter, a.id, { merkez: 'PROJE-A' }, mert, simdi);
  const b = fat('TOP2026000000002');
  assert.equal(b.oneri?.merkez, 'PROJE-A');
  belgeOnayla(depo, defter, b.id, { merkez: '' }, mert, simdi);
  const r = merkezRaporu(depo, '2026-11-01', '2026-11-30');
  assert.equal(r.find(m => m.merkez === 'PROJE-A')!.gider, 100_000n);
  assert.equal(fat('TOP2026000000003').oneri?.merkez, undefined, 'boş seçim öğrenilir');
});

ornek(['stok.lot', 'asistan.mevzuat-uyari'], 'son kullanma tarihi: 30 gün kala uyarı, geçince kritik; tükenen lot uyarı vermez', async () => {
  const { stokKartiAc, stokHareketiYaz, miktarOku: m } = await import('../src/stok/stok.ts');
  const { uyarilariUret } = await import('../src/asistan/uyarilar.ts');
  const { bildirimler } = await import('../src/genel/bildirim.ts');
  const { depo } = ortam();
  const k = stokKartiAc(depo, { ad: 'Süt', birim: 'LTR', kdvOrani: 1n, takip: 'lot' }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-01', tur: 'giris', miktar: m('9'), tutar: 900n, belge: 'A1', lotlar: [
    { no: 'L-ESKI', miktar: m('2'), skt: '2026-11-05' }, { no: 'L-YAKIN', miktar: m('3'), skt: '2026-11-25' }, { no: 'L-UZAK', miktar: m('3'), skt: '2027-03-01' }, { no: 'L-BITEN', miktar: m('1'), skt: '2026-11-04' },
  ] }, mert);
  stokHareketiYaz(depo, { stokKodu: k.kod, tarih: '2026-11-02', tur: 'cikis', miktar: m('1'), belge: 'S1', lotlar: [{ no: 'L-BITEN', miktar: m('1') }] }, mert);
  uyarilariUret(depo, '2026-11-10');
  const lot = bildirimler(depo).filter(b => b.tur === 'son-kullanma').map(b => [b.baslik, b.onem]).sort();
  assert.deepEqual(lot, [['Süt L-ESKI son kullanma tarihi geçti', 'kritik'], ['Süt L-YAKIN son kullanma tarihi yaklaşıyor', 'uyari']]);
});
