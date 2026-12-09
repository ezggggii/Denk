// Okuyucu test dosyalarını üretir: node test/veri/okuyucu/olustur.cjs (Playwright + qrcode gerekir).
// Örnek firmalar uydurmadır; VKN'ler kontrol hanesi tutan rastgele numaralardır.
const { chromium } = require('playwright');
const QR = require('qrcode');
const fs = require('node:fs'); const path = require('node:path');
const D = __dirname;
const fis = `<html><body style="font-family:'DejaVu Sans Mono',monospace;font-size:22px;width:420px;padding:20px;background:#fff;color:#000">
<div style="text-align:center">LEZZET TOPTAN GIDA LTD. ŞTİ.<br>ATATÜRK CAD. NO:12 KADIKÖY/İSTANBUL<br>KADIKÖY V.D. 9876543217</div>
<br>TARİH: 05.11.2026 &nbsp; SAAT: 14:32<br>FİŞ NO: 0047<br><br>
EKMEK x2 &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; *20,00<br>SÜT 1L &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; *39,90<br>DETERJAN &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; *110,00<br>
------------------------------<br>TOPKDV &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; *18,92<br>TOPLAM &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; *169,90<br>KDV %1 &nbsp; *0,59 &nbsp; KDV %20 &nbsp; *18,33<br>NAKİT &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; *169,90<br><br>Z NO: 0112 &nbsp; EKÜ NO: 0001<br>MF YAB 12345678
</body></html>`;
const fatura = (qr) => `<html><body style="font-family:'DejaVu Sans',sans-serif;font-size:14px;padding:30px;width:700px;color:#000;background:#fff">
<div style="display:flex;justify-content:space-between"><div>ÖRNEK KIRTASİYE SANAYİ VE TİCARET A.Ş.<br>Bağdat Cad. No:5 Maltepe/İstanbul<br>Maltepe V.D. VKN: 9876543217</div>${qr ? `<img src="${qr}" width="240">` : ''}</div>
<h2 style="text-align:center">e-ARŞİV FATURA</h2>
<div>SAYIN<br>LEZZET DURAĞI KAFE<br>VKN: 1111111104</div><br>
<div>Fatura No: ABC2026000000123<br>Fatura Tarihi: 12-11-2026<br>ETTN: 3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f</div><br>
<table border="1" cellspacing="0" cellpadding="4" style="width:100%"><tr><th>Mal Hizmet</th><th>Miktar</th><th>Birim Fiyat</th><th>KDV Oranı</th><th>Tutar</th></tr>
<tr><td>A4 Kağıt</td><td>10</td><td>150,00</td><td>%20</td><td>1.500,00</td></tr>
<tr><td>Kitap</td><td>2</td><td>250,00</td><td>%10</td><td>500,00</td></tr></table><br>
<div style="text-align:right">Mal Hizmet Toplam Tutarı: 2.000,00 TL<br>Hesaplanan KDV (%20): 300,00 TL<br>Hesaplanan KDV (%10): 50,00 TL<br>Vergiler Dahil Toplam Tutar: 2.350,00 TL<br>Ödenecek Tutar: 2.350,00 TL</div>
</body></html>`;
(async () => {
  const kare = JSON.stringify({ vkntckn: '9876543217', avkntckn: '1111111104', senaryo: 'EARSIVFATURA', tip: 'SATIS', tarih: '2026-11-12', no: 'ABC2026000000123', ettn: '3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f', parabirimi: 'TRY', malhizmettoplam: '2000.00', 'hesaplanankdv(20)': '300.00', 'hesaplanankdv(10)': '50.00', vergidahil: '2350.00', odenecek: '2350.00' });
  const qr = await QR.toDataURL(kare, { errorCorrectionLevel: 'M', margin: 2, scale: 4 });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 480, height: 720 }, deviceScaleFactor: 1 });
  await p.setContent(fis); await p.screenshot({ path: path.join(D, 'fis.png'), fullPage: true }); await p.screenshot({ path: path.join(D, 'fis.jpg'), type: 'jpeg', quality: 80, fullPage: true });
  await p.setViewportSize({ width: 780, height: 900 });
  await p.setContent(fatura(qr)); await p.screenshot({ path: path.join(D, 'fatura-karekod.png'), fullPage: true });
  await p.setContent(fatura('')); await p.pdf({ path: path.join(D, 'fatura-metin.pdf'), format: 'A4' });
  const tarama = 'data:image/png;base64,' + fs.readFileSync(path.join(D, 'fis.png')).toString('base64');
  await p.setContent(`<html><body style="margin:0"><img src="${tarama}" width="420"></body></html>`); await p.pdf({ path: path.join(D, 'fis-taranmis.pdf'), format: 'A5' });
  await b.close();
})();
