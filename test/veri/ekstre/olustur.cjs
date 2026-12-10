// Ekstre test dosyalarını üretir: node test/veri/ekstre/olustur.cjs (Playwright gerekir; xlsx için python3 + openpyxl).
// Hesaplar, kişiler ve tutarlar uydurmadır. IBAN'lar mod 97 kontrolü tutan rastgele numaralardır.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const D = __dirname;
// Ortak 14 hareket, eskiden yeniye. Açılış 30.000,00.
const h = [
  ['01.11.2026', 'EFT GELEN LEZZET DURAGI KAFE 1111111104 FATURA ABC2026000000123 ODEMESI', 2350.00],
  ['02.11.2026', 'KIRA ODEMESI KASIM 2026 AHMET YILMAZ', -15000.00],
  ['03.11.2026', 'POS SATIS TAHSILATI 03.11.2026 UYE ISYERI 123456', 4280.75],
  ['05.11.2026', 'EFT MASRAFI', -9.62],
  ['05.11.2026', 'FATURA ODEME ELEKTRIK ENERJISA 4004567890', -1834.40],
  ['07.11.2026', 'HAVALE GELEN ORNEK KIRTASIYE SANAYI VE TICARET AS IADE', 120.00],
  ['10.11.2026', 'SGK PRIM ODEMESI 2026/10', -6250.33],
  ['12.11.2026', 'MUHTASAR VE PRIM HIZMET BEYANNAMESI VERGI ODEMESI', -2100.00],
  ['15.11.2026', 'FAST GELEN YILDIZ LTD STI SIPARIS 45', 18000.00],
  ['18.11.2026', 'KREDI KARTI BORC ODEMESI', -3500.00],
  ['20.11.2026', 'POS SATIS TAHSILATI 20.11.2026 UYE ISYERI 123456', 5122.10],
  ['25.11.2026', 'MAAS ODEMESI KASIM PERSONEL', -12000.00],
  ['26.11.2026', 'KDV ODEMESI 2026/10', -1450.80],
  ['30.11.2026', 'HESAP ISLETIM UCRETI', -25.00],
];
let b = 3000000; // kuruş (açılış 30.000,00)
const satirlar = h.map(([t, a, x]) => { const k = Math.round(x * 100); b += k; return { t, a, k, b }; });
const tl = k => { const n = k < 0 ? -k : k; return (k < 0 ? '-' : '') + Math.floor(n / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(n % 100).padStart(2, '0'); };
const abs = k => tl(k < 0 ? -k : k);

// 1) PDF: İşlem Tarihi | Açıklama | Borç | Alacak | Bakiye; uzun açıklama iki satır; 2 sayfa, başlık her sayfada.
const tablo = (l) => `<table style="width:100%;border-collapse:collapse;font-size:10px"><tr style="font-weight:bold"><td style="width:70px">İşlem Tarihi</td><td style="width:270px">Açıklama</td><td style="text-align:right">Borç</td><td style="text-align:right">Alacak</td><td style="text-align:right">Bakiye</td></tr>`
  + l.map(s => `<tr><td>${s.t}</td><td style="width:270px;word-wrap:break-word">${s.a}</td><td style="text-align:right">${s.k < 0 ? abs(s.k) : ''}</td><td style="text-align:right">${s.k > 0 ? abs(s.k) : ''}</td><td style="text-align:right">${tl(s.b)}</td></tr>`).join('') + '</table>';
const pdfHtml = `<html><body style="font-family:'DejaVu Sans',sans-serif;padding:20px;color:#000">
<div>T. GARANTİ BANKASI A.Ş. · HESAP EKSTRESİ</div><div>Hesap Sahibi: LEZZET DURAĞI KAFE · IBAN: TR83 0006 2000 0000 0012 3456 78</div><div>Dönem: 01.11.2026 - 30.11.2026 · Para Birimi: TL</div><br>
${tablo(satirlar.slice(0, 8))}<div style="page-break-after:always"></div>${tablo(satirlar.slice(8))}<br><div>Dönem sonu bakiye: ${tl(b)}</div></body></html>`;

// 2) CSV (Windows-1254, noktalı virgül, tek tutar sütunu, YENİDEN ESKİYE)
const csv = ['Ziraat Bankası Hesap Hareketleri;;;;', 'IBAN: TR850001000000000012345678;;;;', 'Tarih;Valör;Açıklama;İşlem Tutarı;Bakiye',
  ...[...satirlar].reverse().map(s => `${s.t};${s.t};${s.a.replace('KIRA', 'KİRA')};${tl(s.k)};${tl(s.b)}`)].join('\r\n');

// 3) MT940
const yy = t => t.slice(8, 10) + t.slice(3, 5) + t.slice(0, 2);
const mt = (k) => (k < 0 ? -k : k) / 100;
const sayi = n => n.toFixed(2).replace('.', ',');
const mt940 = [':20:STMT20261130', ':25:TR830006200000000012345678', ':28C:00011/001', `:60F:C261031TRY${sayi(30000)}`,
  ...satirlar.flatMap(s => [`:61:${yy(s.t)}${yy(s.t).slice(2)}${s.k < 0 ? 'D' : 'C'}${sayi(mt(s.k))}NTRFNONREF`, `:86:${s.a.slice(0, 60)}`, ...(s.a.length > 60 ? [s.a.slice(60)] : [])]),
  `:62F:C261130TRY${sayi(b / 100)}`, '-'].join('\r\n');

// 4) camt.053
const iso = t => `${t.slice(6)}-${t.slice(3, 5)}-${t.slice(0, 2)}`;
const camt = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><GrpHdr><MsgId>EKSTRE1</MsgId><CreDtTm>2026-12-01T08:00:00</CreDtTm></GrpHdr>
<Stmt><Id>1</Id><Acct><Id><IBAN>TR680006400000000012345678</IBAN></Id><Ccy>TRY</Ccy></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="TRY">30000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-10-31</Dt></Dt></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="TRY">${(b / 100).toFixed(2)}</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-30</Dt></Dt></Bal>
${satirlar.map(s => `<Ntry><Amt Ccy="TRY">${mt(s.k).toFixed(2)}</Amt><CdtDbtInd>${s.k < 0 ? 'DBIT' : 'CRDT'}</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>${iso(s.t)}</Dt></BookgDt><ValDt><Dt>${iso(s.t)}</Dt></ValDt><NtryDtls><TxDtls><RmtInf><Ustrd>${s.a}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`).join('\n')}
</Stmt></BkToCstmrStmt></Document>`;

(async () => {
  // Eski bankacılık çıktıları gibi Windows-1254 (Node'da bu kodlayıcı yok; Python yazar).
  execFileSync('python3', ['-I', '-c', 'import sys; open(sys.argv[1], "w", encoding="cp1254", newline="").write(sys.stdin.read())', path.join(D, 'ziraat.csv')], { input: csv });
  fs.writeFileSync(path.join(D, 'ekstre.sta'), mt940);
  fs.writeFileSync(path.join(D, 'ekstre-camt053.xml'), camt);
  fs.writeFileSync(path.join(D, 'hareketler.json'), JSON.stringify(satirlar));
  const br = await chromium.launch(); const p = await br.newPage();
  await p.setContent(pdfHtml); await p.pdf({ path: path.join(D, 'garanti.pdf'), format: 'A4' }); await br.close();
  execFileSync('python3', ['-I', path.join(D, 'xlsx.py'), path.join(D, 'hareketler.json'), path.join(D, 'isbank.xlsx')], { stdio: 'inherit' });
  fs.rmSync(path.join(D, 'hareketler.json'));
})();
