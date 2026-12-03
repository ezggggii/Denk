import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, mm, asistan, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, faturaIptalEt, faturaOku } from '../src/belge/fatura.ts';
import { ublCoz, karekodCoz, ublOku, ublTutar } from '../src/ebelge/ubl.ts';
import { xmlOku } from '../src/ebelge/xml.ts';
import { TestEntegratoru, ebelgeHazirla, ebelgeGonder, gelenleriCek, durumlariGuncelle, ticariYanit, ebelgeOku } from '../src/ebelge/entegrator.ts';
import { belgeEkle, belgeOnayla, belgeSil, copuGeriAl, copuTemizle, kuyrukDurumu, otomatikOnayAyarla, otomatikOnayla, belgeDuzelt } from '../src/belge/kuyruk.ts';
import { mizanCikar } from '../src/cekirdek/mizan.ts';

test('UBL: satış faturası üretilir ve geri okunduğunda tutarlar kuruşu kuruşuna aynı', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Kafe Ltd. & Ort.', vergiNo: '9876543217', eFatura: true, il: 'İzmir' }, mert, simdi);
  const f = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: [
    { aciklama: 'Temizlik hizmeti <aylık>', miktar: '1', birim: 'C62', birimFiyat: 5_000_000n, kdvOrani: 20n, tevkifatIsTuru: 'temizlik' },
    { aciklama: 'Kitap', miktar: '2.5', birim: 'C62', birimFiyat: 10_000n, kdvOrani: 10n, iskonto: '10' },
  ] }, mert, simdi).fatura;
  const k = ebelgeHazirla(depo, f.no, mert, simdi);
  assert.equal(ebelgeHazirla(depo, f.no, mert, simdi).ettn, k.ettn, 'ETTN bir kez verilir');
  assert.ok(k.xml.includes('&lt;aylık&gt;') && k.xml.includes('Yıldız Kafe Ltd. &amp; Ort.'));
  const o = ublCoz(k.xml);
  assert.equal(o.no, f.no); assert.equal(o.ettn, k.ettn); assert.equal(o.senaryo, 'TICARIFATURA'); assert.equal(o.tip, 'TEVKIFAT');
  assert.equal(o.satici.vkn, '1234567890'); assert.equal(o.alici.unvan, 'Yıldız Kafe Ltd. & Ort.');
  assert.deepEqual(o.toplam, { matrah: f.toplam.matrah, kdv: f.toplam.kdv, tevkifat: f.toplam.tevkifat, odenecek: f.toplam.odenecek });
  assert.deepEqual(o.uyarilar, []);
  assert.equal(o.kalemler[1]!.miktar, '2.5');
  assert.equal(ublOku('12.345'), 1235n); assert.equal(ublTutar(-5n), '-0.05');
  assert.throws(() => xmlOku('<a><b></a>'));
});

test('e-belge: gönderim, e-Fatura kayıtlı değilse hata, iptal edilen gönderilmez, durum güncelleme', async () => {
  const { depo, defter } = ortam();
  const ent = new TestEntegratoru();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  const k = cariAc(depo, { tur: 'musteri', unvan: 'Ayşe Demir', vergiNo: '10000000146' }, mert, simdi);
  const kalem = [{ aciklama: 'x', miktar: '1', birim: 'C62', birimFiyat: 1000n, kdvOrani: 20n }];
  const f1 = satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: kalem }, mert, simdi).fatura;
  assert.equal((await ebelgeGonder(depo, ent, f1.no, mert, simdi)).durum, 'hata');
  ent.kayitli.add('9876543217');
  assert.equal((await ebelgeGonder(depo, ent, f1.no, mert, simdi)).durum, 'gonderildi');
  await assert.rejects(ebelgeGonder(depo, ent, f1.no, mert, simdi), hata('GONDERILDI'));
  const f2 = satisFaturasiKes(depo, defter, { cariKodu: k.kod, tarih: '2026-11-02', kalemler: kalem }, mert, simdi).fatura;
  assert.equal((await ebelgeGonder(depo, ent, f2.no, mert, simdi)).belgeTuru, 'e-arsiv');
  assert.equal(await durumlariGuncelle(depo, ent, simdi), 2);
  assert.equal(ebelgeOku(depo, f1.no)!.durum, 'teslim');
  const f3 = satisFaturasiKes(depo, defter, { cariKodu: k.kod, tarih: '2026-11-03', kalemler: kalem }, mert, simdi).fatura;
  faturaIptalEt(depo, defter, f3.no, '2026-11-03', 'hata', mert);
  assert.throws(() => ebelgeHazirla(depo, f3.no, mert, simdi), hata('IPTAL'));
});

test('kuyruk: gelen e-Fatura okunur, onaylanınca alış faturası olur, ikinci kez gelirse mükerrer; öğrenme ve otomatik onay', async () => {
  // Satıcı tarafında fatura üret, alıcı tarafında oku
  const satici = ortam({ vergiNo: '9876543217', unvan: 'Toptancı A.Ş.' } as any);
  const alici = cariAc(satici.depo, { tur: 'musteri', unvan: 'Lezzet Durağı', vergiNo: '1234567890', eFatura: true }, mert, simdi);
  const sf = satisFaturasiKes(satici.depo, satici.defter, { cariKodu: alici.kod, tarih: '2026-11-02', kalemler: [{ aciklama: 'Kahve', miktar: '3', birim: 'KGM', birimFiyat: 50_000n, kdvOrani: 10n }] }, mert, simdi).fatura;
  const xml = ebelgeHazirla(satici.depo, sf.no, mert, simdi).xml;

  const { depo, defter } = ortam();
  const ent = new TestEntegratoru();
  ent.gelen.push({ ettn: 'e1', xml, geldi: '2026-11-02T10:00:00Z' });
  const g = await gelenleriCek(depo, ent);
  assert.equal(g.yeni.length, 1);
  assert.equal((await gelenleriCek(depo, ent)).yeni.length, 0);
  await ticariYanit(depo, ent, 'e1', true, undefined, mert, new Date('2026-11-05T10:00:00Z'));
  await assert.rejects(ticariYanit(depo, ent, 'e1', false, 'fiyat hatalı', mert, new Date('2026-11-20T10:00:00Z')), hata('SURE'));

  const b = belgeEkle(depo, { kanal: 'e-fatura', dosyaAdi: 'e1.xml', icerik: xml }, simdi);
  assert.equal(b.durum, 'okundu'); assert.equal(b.okunan!.toplam, 165_000n); assert.equal(b.oneri!.giderHesabi, '770');
  assert.throws(() => belgeOnayla(depo, defter, b.id, {}, asistan, simdi), hata('YETKI'));
  const r = belgeOnayla(depo, defter, b.id, { giderHesabi: '153' }, mert, simdi);
  assert.deepEqual(r.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['153', 150_000n, 0n], ['191.10', 15_000n, 0n], ['320.0001', 0n, 165_000n]]);
  const tekrar = belgeEkle(depo, { kanal: 'whatsapp', dosyaAdi: 'foto.jpg', icerik: xml }, simdi);
  assert.equal(tekrar.durum, 'mukerrer');
  assert.throws(() => belgeSil(depo, b.id, mert), hata('KESIN'));

  // Öğrenme: aynı satıcının yeni belgesi 153 önerilir; otomatik onay ayarıyla sistem onaylar
  const qr = JSON.stringify({ vkntckn: '9876543217', no: 'TOP2026000000099', tarih: '2026-11-10', malhizmettoplam: '100.00', 'hesaplanankdv(10)': '10.00', odenecek: '110.00' });
  const b2 = belgeEkle(depo, { kanal: 'qr', dosyaAdi: 'qr', icerik: qr }, simdi);
  assert.equal(b2.oneri!.giderHesabi, '153');
  assert.throws(() => otomatikOnayAyarla(depo, { acik: true, enAzGuven: 90, azamiTutar: 100_000n, turler: ['alis-faturasi'] }, mert), hata('YETKI'));
  otomatikOnayAyarla(depo, { acik: true, enAzGuven: 90, azamiTutar: 100_000n, turler: ['alis-faturasi'] }, mm, simdi);
  const oo = otomatikOnayla(depo, defter, simdi);
  assert.deepEqual(oo.onaylanan, [b2.id]);
  assert.equal(mizanCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
  assert.deepEqual(karekodCoz(qr).kdvler.get(10n), 1000n);
});

test('kuyruk: okunamayan belge, düzeltme, Z raporu, çöp kutusu ve durum sayıları', () => {
  const { depo, defter } = ortam();
  const b = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'bulanik.jpg', gonderen: 'Ali' }, simdi);
  assert.equal(b.durum, 'okunamadi');
  const z = belgeDuzelt(depo, b.id, { tur: 'z-raporu', no: 'Z-0042', tarih: '2026-11-29', kdvGruplari: [{ oran: 10n, matrah: 100_000n, kdv: 10_000n }, { oran: 20n, matrah: 50_000n, kdv: 10_000n }], toplam: 170_000n, guven: 60 }, mert);
  const r = belgeOnayla(depo, defter, z.id, { karsiHesap: '100' }, mert, simdi);
  assert.deepEqual(r.fis.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [['100', 170_000n, 0n], ['600', 0n, 100_000n], ['391.10', 0n, 10_000n], ['600', 0n, 50_000n], ['391.20', 0n, 10_000n]]);
  const s = belgeEkle(depo, { kanal: 'eposta', dosyaAdi: 'x.pdf' }, simdi);
  belgeSil(depo, s.id, mert, simdi);
  copuGeriAl(depo, s.id);
  belgeSil(depo, s.id, mert, simdi);
  assert.equal(copuTemizle(depo, new Date('2027-01-15T00:00:00Z')), 0, 'okunmamış belgede silinecek içerik yok');
  const d = kuyrukDurumu(depo);
  assert.deepEqual(d.durum, { onaylandi: 1, silindi: 1 });
  assert.equal(d.kanal.mobil, 1);
});
