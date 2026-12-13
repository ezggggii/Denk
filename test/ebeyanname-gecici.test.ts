import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ornek } from './yardim/ornek.ts';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { GECICI_VERGI_DAMGA } from '../src/cekirdek/kurallar.ts';
import { geciciVergiKaydet, geciciVergiTaslagi } from '../src/vergi/beyanname.ts';
import { geciciVergiHazirla } from '../src/vergi/ebeyanname.ts';
import { BILANCO_AKTIF, BILANCO_PASIF, GELIR_TABLOSU, TDHP_BILANCO } from '../src/vergi/gibTablolari.ts';

// Geçici vergi e-Beyanname dosyası (hizmet: vergi.beyanname). Rakamlar elle hesaplandı; şemalar GİB GGECICI_25 / KGECICI_39 (test/veri/ebyn).
const XMLLINT = spawnSync('xmllint', ['--version']).status === 0;
function semayaUygun(sema: string, bayt: Uint8Array) {
  const d = join(mkdtempSync(join(tmpdir(), 'ebyn-')), 'b.xml');
  writeFileSync(d, bayt);
  const r = spawnSync('xmllint', ['--noout', '--schema', join(import.meta.dirname, 'veri', 'ebyn', sema), d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
const deger = (xml: string, ad: string) => [...xml.matchAll(new RegExp(`<${ad}>([^<]*)</${ad}>`, 'g'))].map(m => m[1]);
const satirlar = (xml: string, etiket: string) => Object.fromEntries([...xml.matchAll(new RegExp(`<${etiket}><kod>(\\d+)</kod><cd>([^<]*)</cd></${etiket}>`, 'g'))].map(m => [m[1], m[2]]));
const kalem = (birimFiyat: bigint) => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n });

ornek(['GECICI_VERGI_DAMGA', 'DAMGA'], 'geçici vergi damga tutarları: 2026 beyanname 791, gelir tablosu 294,20, bilanço 616,30 (GİB kılavuzu)', () => {
  assert.deepEqual(GECICI_VERGI_DAMGA.gecerli('2026-11-17').deger, { beyanname: 79_100n, gelirTablosu: 29_420n, bilanco: 61_630n, ek: 29_420n });
  assert.equal(GECICI_VERGI_DAMGA.gecerli('2025-05-17').deger.beyanname, 66_500n);
});

test('GİB kod tabloları: toplam satırları en sonda, her TDHP eşlemesi tabloda var', () => {
  assert.equal(BILANCO_AKTIF.at(-1)![0], '1122');
  assert.equal(BILANCO_PASIF.at(-1)![0], '3111');
  assert.equal(GELIR_TABLOSU.at(-1)![0], '5052');
  const kodlar = new Set([...BILANCO_AKTIF, ...BILANCO_PASIF].filter(x => x[2] === 2).map(x => x[0]));
  for (const [h, g] of Object.entries(TDHP_BILANCO)) assert.ok(kodlar.has(g), `${h} → ${g}`);
});

test('KGECICI: 2. dönem kümülatif; KKEG, önceki dönem ve stopaj mahsubu, asgari vergi, ayrıntılı tablolar; şemaya uyar', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo, defter } = ortam({ telefon: '0216 555 12 34' });
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Müşteri A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  defter.kaydet({ tarih: '2026-01-05', aciklama: 'Sermaye', satirlar: [{ hesap: '102', borc: 50_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 50_000_000n }] }, mert);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-02-01', kalemler: [kalem(10_000_000n)] }, mert, simdi); // 100.000 + KDV 20.000
  defter.kaydet({ tarih: '2026-02-10', aciklama: 'Trafik cezası', satirlar: [{ hesap: '689', borc: 100_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 100_000n }] }, mert);
  defter.kaydet({ tarih: '2026-03-10', aciklama: 'Kira', satirlar: [{ hesap: '770', borc: 900_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 900_000n }] }, mert);
  // 1. dönem: kâr 100.000 − 1.000 − 9.000 = 90.000; + KKEG 1.000 = 91.000; %25 = 22.750
  const q1 = geciciVergiTaslagi(depo, 2026, 1);
  assert.equal(q1.hesaplanan, 2_275_000n);
  geciciVergiKaydet(depo, q1, mm);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-05-01', kalemler: [kalem(4_000_000n)] }, mert, simdi); // 40.000 + KDV 8.000
  defter.kaydet({ tarih: '2026-05-02', aciklama: 'Müşterinin kestiği stopaj', satirlar: [{ hesap: '193.02', borc: 200_000n, alacak: 0n }, { hesap: c.alacakHesabi!, borc: 0n, alacak: 200_000n }] }, mert);

  const b = geciciVergiHazirla(depo, 2026, 2);
  const x = b.xml;
  assert.equal(b.tur, 'KGECICI');
  assert.equal(b.dosyaAdi, 'KGECICI_1234567890_202606.xml');
  assert.match(x, /<beyanname kodVer="KGECICI_39" [^>]*paraBirimi="TRY">/);
  assert.match(x, /<donem><tip>3aylik<\/tip><yil>2026<\/yil><ay>6<\/ay><\/donem>/);
  // Kümülatif kâr 130.000, KKEG 1.000 → matrah 131.000; %25 = 32.750; asgari %10 = 13.100 (küçük)
  assert.deepEqual([deger(x, 'ticariKazancKar'), deger(x, 'kanunenKabulEdilmeyenGiderler'), deger(x, 'karVeIlavelerToplami'), deger(x, 'kar'), deger(x, 'genelOranaTabiMatrah')],
    [['130000.00'], ['1000.00'], ['131000.00'], ['131000.00'], ['131000.00']]);
  assert.deepEqual([deger(x, 'matrah'), deger(x, 'safiHesaplanan'), deger(x, 'hesaplananYurtIciAGV'), deger(x, 'hesaplanan')], [['131000.00'], ['32750.00'], ['13100.00'], ['32750.00']]);
  // Önceki 22.750; ödenmesi gereken 10.000; stopaj 2.000; mahsup toplamı 24.750; ödenecek 8.000; devreden stopaj 0
  assert.deepEqual([deger(x, 'oncekiDonemdeHesaplanan'), deger(x, 'odenmesiGereken'), deger(x, 'mahsupTevkifatTutari'), deger(x, 'mahsupTevkifatToplami'), deger(x, 'odenecek'), deger(x, 'devreden'), deger(x, 'devredenHesaplanGV')],
    [['22750.00'], ['10000.00'], ['2000.00'], ['24750.00'], ['8000.00'], ['0.00'], ['32750.00']]);
  assert.equal(b.ozet.odenecek, geciciVergiTaslagi(depo, 2026, 2).odenecek);
  // Damga 2026: 791 + 294,20 + 616,30 = 1.701,50
  assert.deepEqual(deger(x, 'damgaVergisi'), ['1701.50']);
  assert.deepEqual([deger(x, 'yurtIciAsgariGeciciVergiUcHesapMukellefiMi'), deger(x, 'kurumGeciciVergiMatrahiAGV'), deger(x, 'yurtIciAGV')], [['0'], ['131000.00'], ['13100.00']]);
  assert.deepEqual([deger(x, 'kazancinTespitYontemi'), deger(x, 'bilancoTip'), deger(x, 'oncekiniKapsar')], [['1'], ['703'], ['1']]);
  // Gelir tablosu: satış 140.000; genel yönetim 9.000; diğer olağandışı 1.000; dönem kârı 130.000
  assert.deepEqual(satirlar(x, 'tdhpGelirTablosuSatiri'), {
    5001: '140000.00', 5002: '140000.00', 5009: '140000.00', 5015: '140000.00', 5016: '9000.00', 5019: '9000.00', 5020: '131000.00',
    5042: '131000.00', 5046: '1000.00', 5049: '1000.00', 5050: '130000.00', 5052: '130000.00',
  });
  // Bilanço 30.06: banka 490.000, alıcılar 166.000, peşin vergi 2.000 = 658.000; KDV 28.000 + sermaye 500.000 + dönem kârı 130.000
  assert.deepEqual(satirlar(x, 'tdhpAktifSatiri'), {
    1001: '658000.00', 1002: '490000.00', 1005: '490000.00', 1014: '166000.00', 1015: '166000.00', 1047: '2000.00', 1051: '2000.00', 1122: '658000.00',
  });
  assert.deepEqual(satirlar(x, 'tdhpPasifSatiri'), {
    3001: '28000.00', 3045: '28000.00', 3046: '28000.00', 3086: '630000.00', 3087: '500000.00', 3088: '500000.00', 3108: '130000.00', 3109: '130000.00', 3111: '658000.00',
  });
  assert.ok(b.uyarilar.some(u => /Gerçek faydalanıcı/.test(u)));
  semayaUygun('KGECICI_39.xsd', b.bayt);
});

test('GGECICI: şahıs bilanço esası, dönem zararı ve ters bakiyeli banka; şemaya uyar', { skip: !XMLLINT && 'xmllint yok' }, () => {
  const { depo, defter } = ortam({ vergiNo: '10000000146', unvan: 'Ayşe Yılmaz', hukukiYapi: 'sahis', telefon: '0212 444 55 66', eDefter: false });
  defter.kaydet({ tarih: '2026-01-10', aciklama: 'Sermaye', satirlar: [{ hesap: '100', borc: 1_500_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_500_000n }] }, mert);
  defter.kaydet({ tarih: '2026-02-10', aciklama: 'Kira', satirlar: [{ hesap: '770', borc: 3_000_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 3_000_000n }] }, mert);
  const b = geciciVergiHazirla(depo, 2026, 1);
  const x = b.xml;
  assert.equal(b.tur, 'GGECICI');
  assert.match(x, /<mukellef><soyadi>Yılmaz<\/soyadi><adi>Ayşe<\/adi><tcKimlikNo>10000000146<\/tcKimlikNo>/);
  // Zarar 30.000: matrah ve vergi sıfır
  assert.deepEqual([deger(x, 'ticariKazancZarar'), deger(x, 'zarar'), deger(x, 'kar'), deger(x, 'donemZarari'), deger(x, 'hesaplanan'), deger(x, 'odenecek')],
    [['30000.00'], ['30000.00'], ['0.00'], ['30000.00'], ['0.00'], ['0.00']]);
  assert.deepEqual(deger(x, 'damgaVergisi'), ['1701.50']);
  assert.match(x, /<tutulanDefterTuru><ortakVkn>10000000146<\/ortakVkn><unvan>Ayşe Yılmaz<\/unvan><defterTuru>2<\/defterTuru><payOrani>100<\/payOrani><\/tutulanDefterTuru>/);
  const ab = Object.fromEntries([...x.matchAll(/<ABsatiri><unvani>Ayşe Yılmaz<\/unvani><vkn>10000000146<\/vkn><tip>(\d)<\/tip><kod>(\d+)<\/kod><cd>([^<]*)<\/cd><\/ABsatiri>/g)].map(m => [`${m[1]}-${m[2]}`, m[3]]));
  // Aktif: kasa 15.000. Pasif: eksi banka 30.000 → 3050; sermaye 15.000; dönem net zararı 30.000 (−) → F = −30.000; toplam 15.000
  assert.deepEqual(ab, {
    '1-1001': '15000.00', '1-1002': '15000.00', '1-1003': '15000.00', '1-1122': '15000.00',
    '2-3001': '30000.00', '2-3045': '30000.00', '2-3050': '30000.00', '2-3086': '-15000.00', '2-3087': '15000.00', '2-3088': '15000.00',
    '2-3108': '-30000.00', '2-3110': '30000.00', '2-3111': '15000.00',
  });
  assert.ok(b.uyarilar.some(u => /102 .*ters bakiye/.test(u)));
  assert.match(x, /<AGTsatiri><unvani>Ayşe Yılmaz<\/unvani><vkn>10000000146<\/vkn><kod>5052<\/kod><cd>-30000.00<\/cd><\/AGTsatiri>/);
  semayaUygun('GGECICI_25.xsd', b.bayt);
});

test('geçici vergi dosyası: işletme defterinde ve adi ortaklıkta açık hata verir', () => {
  assert.throws(() => geciciVergiHazirla(ortam({ vergiNo: '10000000146', hukukiYapi: 'sahis', defterTuru: 'isletme', eDefter: false, eFatura: false, telefon: '02124445566' }).depo, 2026, 1), hata('ALAN'));
});
