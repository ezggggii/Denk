import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ortam, mert, simdi } from './yardim/ortam.ts';
import { camt053Oku, bankaTutari } from '../src/banka/ekstreOku.ts';
import { csvOku } from '../src/banka/hareket.ts';
import { xlsxOku } from '../src/genel/xlsx.ts';
import { carilerDisa, carileriIceAl, csvYaz } from '../src/genel/excel.ts';
import { cariAc, cariler } from '../src/kartlar/cari.ts';

const camt = (tutarlar: string[]) => `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<Acct><Id><IBAN>TR680006400000000012345678</IBAN></Id><Ccy>TRY</Ccy></Acct>
${tutarlar.map((t, i) => `<Ntry><Amt Ccy="TRY">${t}</Amt><CdtDbtInd>${i % 2 ? 'DBIT' : 'CRDT'}</CdtDbtInd><BookgDt><Dt>2026-11-0${i + 1}</Dt></BookgDt></Ntry>`).join('\n')}
</Stmt></BkToCstmrStmt></Document>`;

test('camt.053: tutar her zaman nokta ondalıklı okunur (1500.000 bin beş yüz TL)', () => {
  const r = camt053Oku(camt(['1500.000', '1.5', '1234', '10.005', '7.10']));
  assert.deepEqual(r.hareketler.map(h => h.tutar), [150000n, -150n, 123400n, -1001n, 710n]);
  assert.deepEqual(r.uyarilar, []);
  // Binlik ayırıcı ya da virgül camt'de geçersiz: kayıt okunamaz, uyarı verilir
  const k = camt053Oku(camt(['1,500.00', '1.500,00']));
  assert.equal(k.hareketler.length, 0);
  assert.equal(k.uyarilar.length, 2);
  // Diğer biçimler için bankaTutari değişmedi
  assert.equal(bankaTutari('1.500'), 150000n);
});

// Sıkıştırmasız (stored) en küçük ZIP: zipAc yalnız merkezi dizini ve yerel başlık uzunluklarını okur.
function zipYap(dosyalar: Record<string, string>): Uint8Array {
  const yerel: Buffer[] = [], dizin: Buffer[] = [];
  let konum = 0;
  for (const [ad, icerik] of Object.entries(dosyalar)) {
    const a = Buffer.from(ad), v = Buffer.from(icerik);
    const y = Buffer.alloc(30); y.writeUInt32LE(0x04034b50, 0); y.writeUInt16LE(a.length, 26); y.writeUInt16LE(0, 28);
    y.writeUInt32LE(v.length, 18); y.writeUInt32LE(v.length, 22);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(0, 10); d.writeUInt32LE(v.length, 20); d.writeUInt32LE(v.length, 24);
    d.writeUInt16LE(a.length, 28); d.writeUInt32LE(konum, 42);
    yerel.push(y, a, v); dizin.push(d, a);
    konum += 30 + a.length + v.length;
  }
  const dz = Buffer.concat(dizin), son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0); son.writeUInt16LE(Object.keys(dosyalar).length, 8); son.writeUInt16LE(Object.keys(dosyalar).length, 10);
  son.writeUInt32LE(dz.length, 12); son.writeUInt32LE(konum, 16);
  return new Uint8Array(Buffer.concat([...yerel, dz, son]));
}

const kitap = (stiller: string, hucreler: string) => zipYap({
  'xl/workbook.xml': '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/styles.xml': stiller,
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${hucreler}</row></sheetData></worksheet>`,
});

test('xlsx: numFmtId taşımayan <xf> stil sırasını kaydırmaz', () => {
  const stil = '<styleSheet><cellXfs count="3"><xf fontId="0"/><xf numFmtId="14" fontId="0"/><xf numFmtId="4"/></cellXfs></styleSheet>';
  const t = xlsxOku(kitap(stil, '<c r="A1" s="1"><v>46356</v></c><c r="B1" s="2"><v>1234.5</v></c><c r="C1" s="0"><v>5</v></c>'));
  assert.deepEqual(t[0], ['30.11.2026', '1234.5', '5']);
});

test('xlsx: muhasebe biçimindeki kaçışlı harfler (_Y, \\T, *-) tarih sayılmaz', () => {
  const stil = `<styleSheet><numFmts><numFmt numFmtId="170" formatCode="_-* #,##0.00\\ _Y_T_L_-;\\-* #,##0.00\\ _Y_T_L_-;_-* &quot;-&quot;??\\ _Y_T_L_-;_-@_-"/>
<numFmt numFmtId="171" formatCode="#,##0.00\\ \\T\\L"/><numFmt numFmtId="172" formatCode="dd/mm/yyyy"/></numFmts>
<cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="171"/><xf numFmtId="172"/></cellXfs></styleSheet>`;
  const t = xlsxOku(kitap(stil, '<c r="A1" s="1"><v>1500.25</v></c><c r="B1" s="2"><v>99</v></c><c r="C1" s="3"><v>46356</v></c>'));
  assert.deepEqual(t[0], ['1500.25', '99', '30.11.2026']);
});

test('csvOku: tırnak içindeki satır sonu alanı bölmez', () => {
  assert.deepEqual(csvOku('Tarih;Açıklama;Tutar\r\n01.11.2026;"EFT GELEN\r\nKİRA ""KASIM""";1.500,00\n02.11.2026;Masraf;-9,62\n'),
    [['Tarih', 'Açıklama', 'Tutar'], ['01.11.2026', 'EFT GELEN\r\nKİRA "KASIM"', '1.500,00'], ['02.11.2026', 'Masraf', '-9,62']]);
});

test('csvOku: ayırıcı tek satırdan değil, tutarlı sütun sayısından seçilir', () => {
  const metin = 'Hesap Hareketleri; Kasım 2026\nTarih,Açıklama,Tutar,Bakiye\n01.11.2026,EFT,1500.00,2500.00\n02.11.2026,Masraf,-9.62,2490.38\n';
  assert.deepEqual(csvOku(metin), [['Hesap Hareketleri; Kasım 2026'], ['Tarih', 'Açıklama', 'Tutar', 'Bakiye'], ['01.11.2026', 'EFT', '1500.00', '2500.00'], ['02.11.2026', 'Masraf', '-9.62', '2490.38']]);
  // Türkçe tutarlı noktalı virgüllü dosya yine ';' ile okunur
  assert.deepEqual(csvOku('Tarih;Tutar\n01.11.2026;1.500,00\n02.11.2026;-9,62, iade'), [['Tarih', 'Tutar'], ['01.11.2026', '1.500,00'], ['02.11.2026', '-9,62, iade']]);
});

test('Excel cari listesi dışa aktarılıp geri alınınca "musteri-tedarikci" türü korunur', () => {
  const a = ortam();
  cariAc(a.depo, { tur: 'musteri-tedarikci', unvan: 'İki Yönlü Ltd', vergiNo: '9876543217' }, mert, simdi);
  cariAc(a.depo, { tur: 'tedarikci', unvan: 'Tedarikçi AŞ', telefon: '+90 555 111 22 33' }, mert, simdi);
  const b = ortam();
  const s = carileriIceAl(b.depo, carilerDisa(a.depo), mert);
  assert.deepEqual(s.hatalar, []);
  assert.deepEqual(cariler(b.depo).map(c => [c.unvan, c.tur]).sort(), [["Tedarikçi AŞ", "tedarikci"], ["İki Yönlü Ltd", "musteri-tedarikci"]]);
});

test('CSV dışa aktarım: formül gibi başlayan metin tek tırnakla etkisizleştirilir, tutarlar dokunulmaz', () => {
  const satir = csvYaz([['=1+1', '+90 555', '@SUM(A1)', '\tx', '-komut', '-1.234,56', '-5', 'normal', 12, '']]).slice(1);
  assert.equal(satir, "'=1+1;'+90 555;'@SUM(A1);'\tx;'-komut;-1.234,56;-5;normal;12;");
  // \r ile başlayan metin hem önek alır hem tırnaklanır
  assert.equal(csvYaz([['\r=1']]).slice(1), `"'\r=1"`);
});
