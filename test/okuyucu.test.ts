import { test, after } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ortam, mert, asistan, simdi, hata } from './yardim/ortam.ts';
import { tutarOku, metindenOku, belgeDosyasiOku, belgeYukle, okuyucuKapat } from '../src/belge/okuyucu.ts';
import { kuyruk } from '../src/belge/kuyruk.ts';

// Test dosyaları test/veri/okuyucu/olustur.cjs ile üretildi (uydurma firmalar).
const dosya = (ad: string) => new Uint8Array(readFileSync(new URL(`./veri/okuyucu/${ad}`, import.meta.url)));
after(() => okuyucuKapat());

test('tutarOku: Türkçe ve fiş biçimleri', () => {
  assert.equal(tutarOku('1.234,56'), 123456n);
  assert.equal(tutarOku('*169,90'), 16990n);
  assert.equal(tutarOku('169.90 TL'), 16990n);
  assert.equal(tutarOku('2.350,00'), 235000n);
  assert.equal(tutarOku('abc'), undefined);
});

test('metindenOku: OCR hataları (% → 96, satır bölünmesi, l → 1, yan gürültü) düzeltilir', () => {
  const metin = [
    'ÖRNEK KIRTASİYE SANAYİ VE TİCARET A.Ş. ERAT AF |', 'Maltepe V.D. VKN: 9876543217 YE ran', 'e-ARŞİV FATURA', 'SAYIN', 'LEZZET DURAĞI KAFE', 'VKN: 1111111104',
    'Fatura No: ABC2026000000123', 'Fatura Tarihi: 12-11-2026', 'ETTN: 3f2b8cle-4d5a-4b6c-9e7f-0a1b2c3d4e5f',
    'Mal Hizmet Toplam Tutarı: 2.000,00 TL', 'Hesaplanan KDV (9620): 300,00 TL', 'Hesaplanan KDV (9610):', '50,00 TL',
    'Vergiler Dahil Toplam Tutar: 2.350,00 TL', 'Ödenecek Tutar: 2.350,00 TL',
  ].join('\n');
  const o = metindenOku(metin, 90);
  assert.equal(o.tur, 'alis-faturasi');
  assert.equal(o.vkn, '9876543217', 'alıcının VKN\'si değil, satıcınınki');
  assert.equal(o.unvan, 'ÖRNEK KIRTASİYE SANAYİ VE TİCARET A.Ş.');
  assert.equal(o.no, 'ABC2026000000123');
  assert.equal(o.tarih, '2026-11-12');
  assert.equal(o.ettn, '3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f');
  assert.equal(o.toplam, 235000n);
  assert.deepEqual(o.kdvGruplari.map(g => [g.oran, g.matrah, g.kdv]), [[10n, 50000n, 5000n], [20n, 150000n, 30000n]]);
  assert.equal(o.guven, 90, 'OCR güveni üst sınırdır');
});

test('metindenOku: tutmayan tutar güveni düşürür, eksik alan boş kalır', () => {
  const o = metindenOku('MARKET\nTOPLAM *100,00\nKDV %20 *50,00');
  assert.equal(o.vkn, undefined); assert.equal(o.tarih, undefined);
  assert.equal(o.toplam, 10000n);
  assert.ok(o.guven < 50, `güven ${o.guven}`);
});

test('perakende fiş fotoğrafı (PNG ve JPEG) yerel OCR ile okunur', async () => {
  for (const ad of ['fis.png', 'fis.jpg']) {
    const r = await belgeDosyasiOku(dosya(ad));
    assert.equal(r.kaynak, 'ocr', ad);
    const o = r.okunan!;
    assert.equal(o.tur, 'perakende-fis'); assert.equal(o.vkn, '9876543217'); assert.equal(o.tarih, '2026-11-05');
    assert.equal(o.no, 'Z0112-F0047'); assert.equal(o.toplam, 16990n);
    assert.deepEqual(o.kdvGruplari.map(g => [g.oran, g.kdv]), [[1n, 59n], [20n, 1833n]]);
    assert.equal(o.kdvGruplari.reduce((a, g) => a + g.matrah + g.kdv, 0n), 16990n, 'yuvarlama farkı dağıtıldı');
    assert.ok(o.guven >= 80, `güven ${o.guven}`);
  }
});

test('fatura görselindeki GİB karekodu OCR\'dan önce okunur', async () => {
  const r = await belgeDosyasiOku(dosya('fatura-karekod.png'));
  assert.equal(r.kaynak, 'karekod');
  assert.equal(r.okunan!.no, 'ABC2026000000123'); assert.equal(r.okunan!.toplam, 235000n); assert.equal(r.okunan!.guven, 95);
});

test('metin katmanlı PDF fatura ve taranmış PDF fiş', async () => {
  let r = await belgeDosyasiOku(dosya('fatura-metin.pdf'));
  assert.equal(r.kaynak, 'pdf-metin');
  assert.equal(r.okunan!.ettn, '3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f'); assert.equal(r.okunan!.toplam, 235000n);
  assert.equal(r.okunan!.unvan, 'ÖRNEK KIRTASİYE SANAYİ VE TİCARET A.Ş.');
  r = await belgeDosyasiOku(dosya('fis-taranmis.pdf'));
  assert.equal(r.kaynak, 'ocr'); assert.match(r.uyarilar[0]!, /Taranmış PDF/);
  assert.equal(r.okunan!.toplam, 16990n);
});

test('XML ve bozuk dosya', async () => {
  let r = await belgeDosyasiOku(new TextEncoder().encode('{"vkntckn":"9876543217","no":"ABC2026000000001","tarih":"2026-11-01","malhizmettoplam":"100.00","hesaplanankdv(20)":"20.00","odenecek":"120.00"}'));
  assert.equal(r.kaynak, 'karekod'); assert.equal(r.okunan!.toplam, 12000n);
  r = await belgeDosyasiOku(new Uint8Array([1, 2, 3, 4]));
  assert.equal(r.okunan, undefined); assert.match(r.uyarilar[0]!, /açılamadı/);
});

ornek(['belge.yukle', 'mukerrer-belge'], 'belgeYukle: kuyruğa okunmuş girer, yetkisiz rol yükleyemez, mükerrer yakalanır', async () => {
  const { depo } = ortam();
  const a = await belgeYukle(depo, { dosyaAdi: 'fatura.pdf', veri: dosya('fatura-metin.pdf') }, mert, simdi);
  assert.equal(a.belge.durum, 'okundu'); assert.equal(a.kaynak, 'pdf-metin');
  const b = await belgeYukle(depo, { dosyaAdi: 'fatura.png', veri: dosya('fatura-karekod.png') }, mert, simdi);
  assert.equal(b.belge.durum, 'mukerrer');
  await assert.rejects(belgeYukle(depo, { dosyaAdi: 'x.png', veri: dosya('fis.png') }, asistan, simdi), hata('YETKI'));
  assert.equal(kuyruk(depo).length, 2);
});

test('motor: /belge/yukle uç noktası', async () => {
  const { motorBaslat } = await import('../src/arayuz/motor.ts');
  const { depo } = ortam();
  const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, belirtec: 'b-oku', saat: () => simdi });
  try {
    const r = await fetch(`http://127.0.0.1:${m.port}/api/belge/yukle`, { method: 'POST', headers: { 'x-denk-belirtec': 'b-oku', 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') }, body: JSON.stringify({ dosyaAdi: 'fis.jpg', veri: Buffer.from(dosya('fis.jpg')).toString('base64') }) });
    assert.equal(r.status, 200);
    const v = await r.json() as { belge: { durum: string; okunan: { toplam: string } }; kaynak: string };
    assert.equal(v.kaynak, 'ocr'); assert.equal(v.belge.durum, 'okundu'); assert.equal(v.belge.okunan.toplam, '16990');
  } finally { m.sunucu.close(); }
});
