import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ortam, mert, simdi, hata } from './yardim/ortam.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { hareketler } from '../src/banka/hareket.ts';
import { bankaTutari, bankaTarihi, ekstreDosyasiOku, ekstreDosyasiYukle, mt940Oku, BANKA_KODLARI } from '../src/banka/ekstreOku.ts';
import { xlsxOku, zipAc, excelTarihi } from '../src/genel/xlsx.ts';
import { okuyucuKapat } from '../src/belge/okuyucu.ts';

// Test dosyaları test/veri/ekstre/olustur.cjs ile üretildi: aynı 14 uydurma hareket beş biçimde.
const dosya = (ad: string) => new Uint8Array(readFileSync(new URL(`./veri/ekstre/${ad}`, import.meta.url)));
after(() => okuyucuKapat());

const BEKLENEN: [string, bigint][] = [
  ['2026-11-01', 235000n], ['2026-11-02', -1500000n], ['2026-11-03', 428075n], ['2026-11-05', -962n], ['2026-11-05', -183440n],
  ['2026-11-07', 12000n], ['2026-11-10', -625033n], ['2026-11-12', -210000n], ['2026-11-15', 1800000n], ['2026-11-18', -350000n],
  ['2026-11-20', 512210n], ['2026-11-25', -1200000n], ['2026-11-26', -145080n], ['2026-11-30', -2500n],
];
const ILK = 'EFT GELEN LEZZET DURAGI KAFE 1111111104 FATURA ABC2026000000123 ODEMESI';

test('bankaTutari: Türk ve İngiliz biçimleri, işaretler, B/A ekleri', () => {
  const ornek: [string, bigint | undefined][] = [
    ['1.234,56', 123456n], ['1,234.56', 123456n], ['1234.56', 123456n], ['1234,5', 123450n], ['-1.234,56', -123456n], ['1.234,56-', -123456n],
    ['(1.234,56)', -123456n], ['1.234,56 B', -123456n], ['1.234,56 (A)', 123456n], ['1.234,56 TL', 123456n], ['₺ 99,90', 9990n], ['+5', 500n],
    ['1.234', 123400n], ['1.234.567', 123456700n], ['12.34.5', undefined], ['abc', undefined], ['', undefined], ['1,2,3', undefined],
  ];
  for (const [s, k] of ornek) assert.equal(bankaTutari(s), k, s);
  assert.equal(bankaTarihi('5/11/2026 14:32'), '2026-11-05');
  assert.equal(bankaTarihi('2026-11-05T10:00'), '2026-11-05');
  assert.equal(bankaTarihi('31.02.2026'), undefined);
});

test('banka kodları TCMB listesiyle: IBAN\'dan banka adı', () => {
  assert.equal(BANKA_KODLARI['00062'], 'Garanti BBVA');
  assert.equal(BANKA_KODLARI['00157'], 'Enpara', 'Enpara 2025\'ten beri ayrı banka (0157)');
});

for (const [ad, bicim, banka, iban, sirali] of [
  ['garanti.pdf', 'pdf', 'Garanti BBVA', 'TR830006200000000012345678', true],
  ['ziraat.csv', 'csv', 'Ziraat Bankası', 'TR850001000000000012345678', false],
  ['isbank.xlsx', 'xlsx', 'İş Bankası', 'TR680006400000000012345678', true],
  ['ekstre.sta', 'mt940', 'Garanti BBVA', 'TR830006200000000012345678', true],
  ['ekstre-camt053.xml', 'camt053', 'İş Bankası', 'TR680006400000000012345678', true],
] as const) {
  test(`ekstre okuma: ${ad}`, async () => {
    const e = await ekstreDosyasiOku(dosya(ad), ad);
    assert.equal(e.bicim, bicim); assert.equal(e.banka, banka); assert.equal(e.iban, iban);
    assert.deepEqual(e.hareketler.map(h => [h.tarih, h.tutar]), BEKLENEN);
    assert.equal(e.hareketler[0]!.aciklama, ILK, 'çok satırlı açıklama birleşti');
    assert.equal(e.hareketler.at(-1)!.aciklama, 'HESAP ISLETIM UCRETI', 'dipnot ve toplam satırı açıklamaya karışmadı');
    assert.equal(e.bakiyeTutarli, true);
    assert.equal(e.acilisBakiyesi, 3000000n); assert.equal(e.kapanisBakiyesi, 1770270n);
    if (sirali) assert.deepEqual(e.uyarilar, []); else assert.match(e.uyarilar[0]!, /yeniden eskiye/);
    if (ad === 'ziraat.csv') assert.equal(e.hareketler[1]!.aciklama, 'KİRA ODEMESI KASIM 2026 AHMET YILMAZ', 'Windows-1254 Türkçe harfler');
  });
}

test('bakiye zinciri tutmazsa ve borç/alacak karışırsa uyarı', async () => {
  const csv = (satirlar: string[]) => new TextEncoder().encode(['Tarih;Açıklama;Tutar;Bakiye', ...satirlar].join('\n'));
  let e = await ekstreDosyasiOku(csv(['01.11.2026;A;100,00;1.100,00', '02.11.2026;B;-50,00;1.060,00']));
  assert.equal(e.bakiyeTutarli, false); assert.match(e.uyarilar.join(), /2\. harekette tutmuyor/);
  e = await ekstreDosyasiOku(csv(['01.11.2026;A;100,00;900,00', '02.11.2026;B;-50,00;950,00']));
  assert.match(e.uyarilar.join(), /ters işaretiyle/);
  e = await ekstreDosyasiOku(new TextEncoder().encode('Tarih;Açıklama;Borç;Alacak\n01.11.2026;A;-25,00;\n02.11.2026;B;;40,00\n;Toplam;25,00;40,00'));
  assert.deepEqual(e.hareketler.map(h => h.tutar), [-2500n, 4000n], 'eksi işaretli borç sütunu da çıkıştır; toplam satırı atlanır');
  await assert.rejects(ekstreDosyasiOku(new TextEncoder().encode('Ad;Soyad\nA;B')), hata('EKSTRE'));
  await assert.rejects(ekstreDosyasiOku(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])), /xlsx ya da CSV/);
});

test('MT940: iptal kayıtları (RC/RD), yapılandırılmış :86: alanı, borç kapanış', () => {
  const r = mt940Oku([':20:X', ':25:12345', ':60F:D261031TRY100,', ':61:261101C50,NTRF', ':86:?20GELEN?32ALI VELI', ':61:261102RC10,5NTRF', ':62F:D261102TRY60,5', '-'].join('\n'));
  assert.equal(r.acilisBakiyesi, -10000n); assert.equal(r.kapanisBakiyesi, -6050n);
  // (yürüyen bakiye ekstreDosyasiOku'da yazılır)
  assert.deepEqual(r.hareketler.map(h => [h.tarih, h.tutar, h.aciklama]), [['2026-11-01', 5000n, 'GELEN ALI VELI'], ['2026-11-02', -1050n, '']]);
});

test('MT940: kayıt tarihi valörden önce gelir; yıl dönümünde yıl doğru çıkar', () => {
  const r = mt940Oku([':20:X', ':25:12345', ':60F:C261230TRY0,', ':61:2701021231C1500,00NTRF', ':61:2612310102D10,NTRF', ':61:261230C5,NTRF', ':62F:C270102TRY1495,', '-'].join('\n'));
  assert.deepEqual(r.hareketler.map(h => h.tarih), ['2026-12-31', '2027-01-02', '2026-12-30']);
});

test('xlsx okuyucu: tarih hücresi, toplam satırı, zip', () => {
  const t = xlsxOku(dosya('isbank.xlsx'));
  assert.equal(t[0]![0], 'TÜRKİYE İŞ BANKASI A.Ş.');
  assert.deepEqual(t[2], ['Tarih', 'Açıklama', 'Borç', 'Alacak', 'Bakiye']);
  assert.equal(t[3]![0], '01.11.2026'); assert.equal(t[3]![3], '2350'); assert.equal(t[4]![2], '15000');
  assert.equal(excelTarihi(46327), '01.11.2026');
  assert.ok(zipAc(dosya('isbank.xlsx')).has('xl/workbook.xml'));
  assert.throws(() => zipAc(new Uint8Array(30)), /ZIP/);
});

test('ekstreDosyasiYukle: hesaba yükler, IBAN çelişkisinde durur, ikinci yüklemede tekrar eklemez', async () => {
  const { depo } = ortam();
  const garanti = nakitHesapAc(depo, { tur: 'banka', ad: 'Garanti TL', iban: 'TR830006200000000012345678' }, mert, simdi);
  const is = nakitHesapAc(depo, { tur: 'banka', ad: 'İş TL', iban: 'TR680006400000000012345678' }, mert, simdi);
  const r = await ekstreDosyasiYukle(depo, garanti.kod, dosya('garanti.pdf'), 'garanti.pdf', mert, simdi);
  assert.equal(r.eklenen.length, 14); assert.equal(r.hatalar.length, 0); assert.equal(r.ekstre.hareketSayisi, 14);
  assert.equal(hareketler(depo, garanti.kod).at(-1)!.bakiye, 1770270n);
  const iki = await ekstreDosyasiYukle(depo, garanti.kod, dosya('ekstre.sta'), 'ekstre.sta', mert, simdi);
  assert.equal(iki.eklenen.length, 0, 'aynı dönemin MT940 ekstresi: tarih + tutar + bakiye eşleşti'); assert.equal(iki.tekrar, 14);
  await assert.rejects(ekstreDosyasiYukle(depo, is.kod, dosya('garanti.pdf'), 'garanti.pdf', mert, simdi), /bu hesabın IBAN'ı değil/);
});

test('motor: /banka/ekstre-dosyasi', async () => {
  const { motorBaslat } = await import('../src/arayuz/motor.ts');
  const { depo } = ortam();
  const h = nakitHesapAc(depo, { tur: 'banka', ad: 'İş TL', iban: 'TR680006400000000012345678' }, mert, simdi);
  const m = await motorBaslat(depo, { kullanici: { id: 's', ad: 'Sahip', rol: 'sahip' }, belirtec: 'b-eks', saat: () => simdi });
  try {
    const r = await fetch(`http://127.0.0.1:${m.port}/api/banka/ekstre-dosyasi`, { method: 'POST', headers: { 'x-denk-belirtec': 'b-eks', 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') },
      body: JSON.stringify({ hesapKodu: h.kod, dosyaAdi: 'isbank.xlsx', veri: Buffer.from(dosya('isbank.xlsx')).toString('base64') }) });
    const v = await r.json() as { eklenen: unknown[]; ekstre: { banka: string; bakiyeTutarli: boolean } };
    assert.equal(r.status, 200); assert.equal(v.eklenen.length, 14); assert.equal(v.ekstre.banka, 'İş Bankası'); assert.equal(v.ekstre.bakiyeTutarli, true);
  } finally { m.sunucu.close(); }
});

test('ekstre: açıklamadaki karşı taraf IBAN\'ı hesabın IBAN\'ı sanılmaz', async () => {
  const csv = new TextEncoder().encode(['Tarih;Açıklama;Tutar;Bakiye', '01.11.2026;GELEN EFT TR33 0006 1005 1978 6457 8413 26 ACME;100,00;1.100,00'].join('\n'));
  const e = await ekstreDosyasiOku(csv, 'ekstre.csv');
  assert.equal(e.iban, undefined, 'başlık üstünde IBAN yok');
  assert.deepEqual(e.ibanlar, ['TR330006100519786457841326']);
});
