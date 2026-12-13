import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { ortam, mert, mm, calisan, asistan, simdi, hata } from './yardim/ortam.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes, type FaturaKalemi } from '../src/belge/fatura.ts';
import { belgeEkle } from '../src/belge/kuyruk.ts';
import { evrakGir } from '../src/banka/cekSenet.ts';
import { arsiveEkle, arsivdenCikar, saklamaBitisi, arsivDogrula, arsivPaylas } from '../src/belge/arsiv.ts';
import { asistanaSor, yerelCevap, yurtDisiOnayiVer, asistanGunlugu, type YapayZekaIstemcisi } from '../src/asistan/asistan.ts';
import { uyarilariUret, kuralOnerisiEkle, kuralOnerisiKarar, kuralOnerileri } from '../src/asistan/uyarilar.ts';
import { bildirimler } from '../src/genel/bildirim.ts';
import { mukellefEkle, mukellefleriIceAl, calisanEkle, calisanAta, gorulebilirMukellefler, donemKontrol } from '../src/musavir/panel.ts';
import { talepAc, talepYanitla, talepKapat, acikTalepler, mesajGonder, mesajlar } from '../src/musavir/talep.ts';
import { sss, hataYardimi, destekKaydiAc, destekErisimIzni, destekErisimi } from '../src/genel/destek.ts';
import { HIZMETLER } from '../src/bilgi/index.ts';

const kalem = (birimFiyat: bigint): FaturaKalemi => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n });

test('arşiv: saklama süresi en uzun kanuna göre, süre dolmadan çıkarılamaz, mükerrer ve bütünlük', () => {
  const { depo } = ortam();
  assert.equal(saklamaBitisi('beyanname', '2026-03-26'), '2031-12-31');
  assert.equal(saklamaBitisi('sozlesme', '2026-01-01'), '2036-12-31');
  const b = arsiveEkle(depo, { tur: 'sozlesme', ad: 'Dükkan kira sözleşmesi', tarih: '2026-01-01', dosyaAdi: 'kira.pdf', icerik: 'PDF-ICERIK', onemliTarihler: [{ tarih: '2026-12-20', aciklama: 'Kira sözleşmesi yenileme' }] }, mert, simdi);
  assert.throws(() => arsiveEkle(depo, { tur: 'diger', ad: 'Aynı', tarih: '2026-01-02', dosyaAdi: 'x.pdf', icerik: 'PDF-ICERIK' }, mert, simdi), hata('MUKERRER'));
  assert.throws(() => arsiveEkle(depo, { tur: 'diger', ad: 'x', tarih: '2026-01-02', dosyaAdi: 'x.pdf', icerik: 'y' }, asistan, simdi), hata('YETKI'));
  assert.throws(() => arsivdenCikar(depo, b.no, mert, '2030-01-01'), hata('SAKLAMA'));
  assert.throws(() => arsivPaylas(depo, b.no, calisan), hata('YETKI'));
  assert.equal(arsivDogrula(b, 'PDF-ICERIK'), true);
  assert.equal(arsivDogrula(b, 'değişmiş'), false);
  arsivdenCikar(depo, b.no, mert, '2037-01-01');
});

ornek(['asistan.sohbet', 'KVKK'], 'asistan: KDV ve tahsilat sorusu yerelden, yapay zekâya yurt dışı onayı olmadan gidilmez, kişisel veri maskelenir', async () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-02', vadeTarihi: '2026-11-10', kalemler: [kalem(100_000n)] }, mert, simdi);
  const k = yerelCevap(depo, 'Bu ay ne kadar KDV öderim?', '2026-11-30')!;
  assert.match(k.cevap, /ödenecek KDV 200,00 TL/);
  assert.match(yerelCevap(depo, 'Kimler borçlu?', '2026-11-30')!.cevap, /Yıldız Ltd\.: 1\.200,00/);
  assert.match(yerelCevap(depo, 'Sen ne yaparsın?', '2026-11-30')!.cevap, /Bunlara ek olarak/);
  assert.ok(yerelCevap(depo, 'Z raporunu nasıl yüklerim?', '2026-11-30')!.hizmetler.length > 0);
  let giden = '';
  const sahte: YapayZekaIstemcisi = { ad: 'Sahte', async tamamla(g) { giden = g.mesajlar.at(-1)!.metin + g.sistem; return 'Ayşe Hanım [TCKN-1] için cevap'; } };
  const soru = 'Ayşe Demir 10000000146 numaralı müşteriye kâğıt fatura kesebilir miyim acaba lütfen bir düşün';
  const r1 = await asistanaSor(depo, soru, { kim: mert, bugun: '2026-11-30', istemci: sahte, zaman: simdi });
  assert.equal(r1.kaynak, 'yerel');
  assert.match(r1.notlar.join(), /yurt dışı aktarım onayı/);
  assert.equal(giden, '');
  assert.throws(() => yurtDisiOnayiVer(depo, true, mm, simdi), hata('YETKI'));
  yurtDisiOnayiVer(depo, true, mert, simdi);
  const r2 = await asistanaSor(depo, soru, { kim: mert, bugun: '2026-11-30', istemci: sahte, zaman: simdi });
  assert.equal(r2.kaynak, 'yapay-zeka');
  assert.ok(!giden.includes('10000000146'));
  assert.match(r2.cevap, /10000000146/); // maske kullanıcıya geri açılır
  const bozuk: YapayZekaIstemcisi = { ad: 'Bozuk', async tamamla() { throw new Error('ağ yok'); } };
  const r3 = await asistanaSor(depo, soru, { kim: mert, bugun: '2026-11-30', istemci: bozuk, zaman: simdi });
  assert.match(r3.notlar.join(), /ağ yok/);
  assert.ok(asistanGunlugu(depo).every(g => !g.soru.includes('10000000146')));
});

ornek(['asistan.mevzuat-uyari'], 'uyarılar: vergi günü, çek vadesi, okunamayan belge, sözleşme tarihi; ikinci çalıştırmada tekrar yok', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  evrakGir(depo, defter, { tur: 'alinan-cek', seriNo: 'C-1', cariKodu: c.kod, tutar: 50_000n, vade: '2026-12-03', tarih: '2026-11-01', banka: 'Ziraat' }, mert);
  belgeEkle(depo, { kanal: 'whatsapp', dosyaAdi: 'bulanik.jpg' }, simdi);
  arsiveEkle(depo, { tur: 'sozlesme', ad: 'Kira', tarih: '2026-01-01', dosyaAdi: 'k.pdf', icerik: 'x', onemliTarihler: [{ tarih: '2026-12-15', aciklama: 'Yenileme' }] }, mert, simdi);
  const a = uyarilariUret(depo, '2026-11-30');
  assert.ok(a.uretilen >= 3);
  const t = bildirimler(depo).map(b => b.tur);
  assert.ok(t.includes('cek-senet'));
  assert.ok(t.includes('belge'));
  assert.ok(t.includes('belge-tarihi'));
  assert.equal(uyarilariUret(depo, '2026-11-30').uretilen, 0);
  const v = uyarilariUret(depo, '2026-12-22'); // KDV (Kasım) 28 Aralık'a 6 gün
  assert.ok(v.uretilen > 0 && bildirimler(depo).some(b => b.tur === 'vergi-gunu'));
});

ornek(['defter.kural-motoru', 'kayit-dogrulama'], 'kural önerisi: resmî kaynak zorunlu, kararı mali müşavir verir', () => {
  const { depo } = ortam();
  assert.throws(() => kuralOnerisiEkle(depo, { tablo: 'BA_BS_SINIRI', ozet: 'x', kaynak: 'forum', yururluk: '2027-01-01', bulan: 'izleme' }, '2026-11-30'), hata('KAYNAK'));
  assert.throws(() => kuralOnerisiEkle(depo, { tablo: 'YOK' as any, ozet: 'x', kaynak: 'https://gib.gov.tr', yururluk: '2027-01-01', bulan: 'izleme' }, '2026-11-30'), hata('TABLO'));
  const o = kuralOnerisiEkle(depo, { tablo: 'VUK_TUTARLARI', ozet: '2027 fatura sınırı', kaynak: 'https://www.resmigazete.gov.tr/', yururluk: '2027-01-01', bulan: 'izleme' }, '2026-11-30');
  assert.throws(() => kuralOnerisiKarar(depo, o.no, true, 'ok', mert), hata('YETKI'));
  assert.equal(kuralOnerisiKarar(depo, o.no, true, 'GT ile karşılaştırıldı', mm).durum, 'onaylandi');
  assert.equal(kuralOnerileri(depo, 'bekliyor').length, 0);
});

ornek(['musavir.panel'], 'müşavir paneli: toplu ekleme, çalışan yalnız atanan mükellefi görür, dönem tablosu, hatalı dosya satırı', () => {
  const ofis = new SqliteDepo(':memory:');
  const a = ortam(), b = ortam({ vergiNo: '9876543217', unvan: 'Yıldız Ltd.' });
  const dosyalar = new Map([['a.db', a.depo], ['b.db', b.depo]]);
  mukellefEkle(ofis, { vkn: '1234567890', unvan: 'Lezzet Durağı', dosya: 'a.db' }, mm);
  assert.throws(() => mukellefEkle(ofis, { vkn: '1234567890', unvan: 'x', dosya: 'a.db' }, mm), hata('MUKERRER'));
  const r = mukellefleriIceAl(ofis, 'Vergi No;Unvan;Dosya\n9876543217;Yıldız Ltd.;b.db\n123;Hatalı;x.db\n4567890128;Kâğıt A.Ş.;c.db', mm);
  assert.equal(r.eklenen, 2);
  assert.deepEqual(r.hatalar.map(h => h.satir), [3]);
  calisanEkle(ofis, { id: 'o1', ad: 'Can', rol: 'musavir-calisani' }, mm);
  calisanAta(ofis, '1234567890', 'o1', mm);
  const can = { id: 'o1', ad: 'Can', rol: 'calisan' as const };
  assert.deepEqual(gorulebilirMukellefler(ofis, can).map(m => m.vkn), ['1234567890']);
  const c = cariAc(a.depo, { tur: 'musteri', unvan: 'Müşteri', vergiNo: '4567890128', eFatura: true }, mert, simdi);
  satisFaturasiKes(a.depo, a.defter, { cariKodu: c.kod, tarih: '2026-11-02', kalemler: [kalem(100_000n)] }, mert, simdi);
  talepAc(a.depo, { tur: 'eksik-belge', baslik: 'Kasım banka ekstresi', ayrinti: 'Ziraat hesabı' }, mm);
  const tablo = donemKontrol(ofis, mm, 2026, '2026-11-30', m => { const d = dosyalar.get(m.dosya); if (!d) throw new Error('Dosya bulunamadı'); return d; });
  const lezzet = tablo.find(x => x.vkn === '1234567890')!;
  assert.equal(lezzet.aylar[10]!.durum, 'devam');
  assert.equal(lezzet.aylar[10]!.odenecekKdv, 20_000n);
  assert.equal(lezzet.acikTalep, 1);
  assert.equal(tablo.find(x => x.vkn === '4567890128')!.hata, 'Dosya bulunamadı');
});

ornek(['musavir.isletme-tarafi'], 'Mali Müşavirim: talep bildirime düşer, işletme belgeyle yanıtlar, müşavir kapatır; mesajlaşma', () => {
  const { depo } = ortam();
  assert.throws(() => talepAc(depo, { tur: 'bilgi', baslik: 'x', ayrinti: '' }, mert), hata('YETKI'));
  const t = talepAc(depo, { tur: 'eksik-belge', baslik: 'Ekim akaryakıt fişleri', ayrinti: '3 fiş eksik', sonTarih: '2026-12-05' }, mm, simdi);
  assert.ok(bildirimler(depo).some(b => b.anahtar === `talep:${t.no}` && b.sonTarih === '2026-12-05'));
  const belge = belgeEkle(depo, { kanal: 'mobil', dosyaAdi: 'fis.jpg' }, simdi);
  assert.throws(() => talepYanitla(depo, t.no, 'x', ['YOK'], mert), hata('BULUNAMADI'));
  assert.equal(talepYanitla(depo, t.no, 'Yükledim', [belge.id], mert).durum, 'yanitlandi');
  talepKapat(depo, t.no, mm);
  assert.equal(acikTalepler(depo).length, 0);
  mesajGonder(depo, 'Merhaba, kira stopajı ödendi mi?', mert, simdi);
  assert.throws(() => mesajGonder(depo, 'x', asistan), hata('YETKI'));
  assert.equal(mesajlar(depo).length, 1);
});

ornek(['genel.destek'], 'destek: SSS her hizmeti kapsar, hata kodu açıklanır, destek erişimi izinsiz olmaz', () => {
  const { depo } = ortam();
  const s = sss();
  assert.equal(s.length, HIZMETLER.length * 3);
  assert.equal(hataYardimi('KILITLI').hizmet, 'defter.donem-kilidi');
  const k = destekKaydiAc(depo, 'Fatura', 'TR330006100519786457841326 hesabına yatan para görünmüyor', mert, simdi);
  assert.ok(!k.metin.includes('TR33'));
  assert.throws(() => destekErisimi(depo, 'Destekçi', 'inceleme', simdi), hata('YETKI'));
  destekErisimIzni(depo, 2, mert, simdi);
  destekErisimi(depo, 'Destekçi', 'inceleme', simdi);
  assert.throws(() => destekErisimi(depo, 'Destekçi', 'inceleme', new Date('2026-12-05T00:00:00Z')), hata('YETKI'));
});
