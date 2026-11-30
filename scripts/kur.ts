// TCMB'den canlı kurları çeker ve yazdırır: npm run kur
import { BellekKartDepo } from '../src/depo/sqlite.ts';
import { KurServisi, sonrakiYayin } from '../src/kur/tcmb.ts';

const { bulten, canli } = await new KurServisi(new BellekKartDepo()).guncel();
console.log(`TCMB bülteni ${bulten.bultenNo} (${bulten.tarih})${canli ? '' : ' · saklı, canlı değil'}`);
for (const k of ['USD', 'EUR', 'GBP', 'CHF', 'JPY']) {
  const d = bulten.kurlar[k];
  if (d) console.log(`${k}  alış ${d.dovizAlis ?? '-'}  satış ${d.dovizSatis ?? '-'}`);
}
console.log(`Sonraki yayım: ${sonrakiYayin(new Date()).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}`);
