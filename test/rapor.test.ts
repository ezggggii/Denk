import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { ortam, mert, mm, simdi, hata } from './yardim/ortam.ts';
import { Defter } from '../src/cekirdek/defter.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc } from '../src/kartlar/cari.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { satisFaturasiKes, type FaturaKalemi } from '../src/belge/fatura.ts';
import { giderMiAktifMi, sabitKiymetEkle, yillikAmortisman, amortismanAyir, sabitKiymetSat, sabitKiymetOku } from '../src/defter/sabitKiymet.ts';
import { gelirTablosu, bilanco } from '../src/rapor/maliTablolar.ts';
import { gelirGiderOzeti, nakitAkisi } from '../src/rapor/ozet.ts';
import { acikFaturalar, yaslandirma, hatirlatmaTaslagi, supheliAlacakAyir } from '../src/kartlar/tahsilat.ts';
import { dijitalDenetim } from '../src/rapor/denetim.ts';
import { hesapBakiyesi } from '../src/cekirdek/ekstre.ts';

const kalem = (birimFiyat: bigint, d: Partial<FaturaKalemi> = {}): FaturaKalemi => ({ aciklama: 'Hizmet', miktar: '1', birim: 'C62', birimFiyat, kdvOrani: 20n, ...d });

test('sabit kıymet: gider/aktif sınırı, normal ve azalan amortisman, binek kıst ve KKEG, satış kârı', () => {
  const { depo, defter } = ortam();
  assert.equal(giderMiAktifMi(1_000_000n, '2026-03-01').karar, 'gider');
  assert.equal(giderMiAktifMi(5_000_000n, '2026-03-01').karar, 'aktif');
  assert.throws(() => sabitKiymetEkle(depo, { ad: 'Arsa', sinif: 'x', hesap: '250', alisTarihi: '2026-01-01', maliyet: 100n, yontem: 'normal', binek: false, omur: 5 }, mert), hata('HESAP'));
  assert.throws(() => sabitKiymetEkle(depo, { ad: 'X', sinif: 'yok-boyle-sinif', hesap: '255', alisTarihi: '2026-01-01', maliyet: 100n, yontem: 'normal', binek: false }, mert), hata('OMUR'));
  const pc = sabitKiymetEkle(depo, { ad: 'Bilgisayar', sinif: 'x', hesap: '255', alisTarihi: '2026-06-10', maliyet: 6_000_000n, yontem: 'normal', binek: false, omur: 4 }, mert);
  assert.equal(yillikAmortisman(pc, 2026).tutar, 1_500_000n); // binek dışı: kıst yok, tam yıl
  const az = { ...pc, yontem: 'azalan' as const };
  assert.equal(yillikAmortisman(az, 2026).tutar, 3_000_000n); // 2/4 = %50
  const oto = sabitKiymetEkle(depo, { ad: 'Binek', sinif: 'x', hesap: '254', alisTarihi: '2026-10-05', maliyet: 276_000_000n, yontem: 'normal', binek: true, omur: 5, vergilerMaliyette: false }, mert);
  const o = yillikAmortisman(oto, 2026);
  // yıllık 55.200.000; Ekim-Aralık 3/12 = 13.800.000; sınır 138.000.000 / 276.000.000 → yarısı KKEG
  assert.equal(o.tutar + o.kkeg, 13_800_000n);
  assert.equal(o.kkeg, 6_900_000n);
  assert.throws(() => amortismanAyir(depo, defter, 2026, mert), hata('YETKI'));
  const f = amortismanAyir(depo, defter, 2026, mm)!;
  assert.equal(f.satirlar.find(s => s.hesap === '689')!.borc, 6_900_000n);
  assert.equal(hesapBakiyesi(defter.fisler(), '257', '2026-12-31'), -(1_500_000n + 13_800_000n));
  assert.equal(amortismanAyir(depo, defter, 2026, mm), undefined); // aynı yıl ikinci kez ayrılmaz
  const s = sabitKiymetSat(depo, defter, pc.kod, { tarih: '2027-01-15', bedel: 5_000_000n, kdvOrani: 20n, karsiHesap: '100' }, mert);
  assert.equal(s.satirlar.find(x => x.hesap === '679')!.alacak, 500_000n); // net 4.500.000, bedel 5.000.000
  assert.equal(s.satirlar.find(x => x.hesap === '391.20')!.kdvMatrahi, 5_000_000n);
  assert.ok(sabitKiymetOku(depo, pc.kod)!.satildi);
  assert.throws(() => sabitKiymetSat(depo, defter, pc.kod, { tarih: '2027-02-01', bedel: 1n, kdvOrani: 20n, karsiHesap: '100' }, mert), hata('DURUM'));
});

ornek(['rapor.mali-tablolar', 'TTK-64'], 'mali tablolar: gelir tablosu kademeleri ve bilanço dengesi, aylık özet', () => {
  const { depo, defter } = ortam();
  const musteri = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  defter.kaydet({ tarih: '2026-01-02', aciklama: 'Sermaye', satirlar: [{ hesap: '102', borc: 10_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 10_000_000n }] }, mert);
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-02-01', kalemler: [kalem(5_000_000n)] }, mert, simdi);
  defter.kaydet({ tarih: '2026-02-10', aciklama: 'Kira', satirlar: [{ hesap: '770', borc: 1_000_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 1_000_000n }] }, mert);
  defter.kaydet({ tarih: '2026-03-10', aciklama: 'Banka masrafı', satirlar: [{ hesap: '780', borc: 10_000n, alacak: 0n }, { hesap: '102', borc: 0n, alacak: 10_000n }] }, mert);
  const g = gelirTablosu(defter.fisler(), '2026-01-01', '2026-12-31');
  assert.equal(g.netSatislar, 5_000_000n);
  assert.equal(g.faaliyetGiderleri, 1_000_000n);
  assert.equal(g.finansmanGiderleri, 10_000n);
  assert.equal(g.donemKari, 3_990_000n);
  const b = bilanco(defter.fisler(), '2026-12-31');
  assert.equal(b.dengede, true);
  assert.equal(b.donemKari, 3_990_000n);
  assert.ok(b.pasif.some(x => x.kod === '590'));
  const oz = gelirGiderOzeti(defter.fisler(), 2026);
  assert.equal(oz.find(x => x.ay === '2026-02')!.fark, 4_000_000n);
});

ornek(['cari.tahsilat', 'supheli-alacak', 'VUK-323', 'VUK_TUTARLARI'], 'tahsilat: açık faturalar FIFO, yaşlandırma dilimleri, hatırlatma taslağı, şüpheli alacak', () => {
  const { depo, defter } = ortam();
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-08-01', vadeTarihi: '2026-08-15', kalemler: [kalem(1_000_000n)] }, mert, simdi);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-01', vadeTarihi: '2026-12-15', kalemler: [kalem(500_000n)] }, mert, simdi);
  defter.kaydet({ tarih: '2026-09-01', aciklama: 'Kısmi tahsilat', satirlar: [{ hesap: '102', borc: 400_000n, alacak: 0n }, { hesap: c.alacakHesabi!, borc: 0n, alacak: 400_000n }] }, mert);
  const a = acikFaturalar(depo, c.kod, '2026-11-30');
  assert.deepEqual(a.map(x => [x.acik, x.gecikmeGun]), [[800_000n, 107], [600_000n, 0]]);
  const y = yaslandirma(depo, '2026-11-30').find(x => x.cariKodu === c.kod)!;
  assert.equal(y.g90, 800_000n);
  assert.equal(y.vadesiGelmemis, 600_000n);
  assert.match(hatirlatmaTaslagi(depo, c.kod, '2026-11-30', 'Lezzet Durağı'), /8\.000,00/);
  assert.throws(() => supheliAlacakAyir(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', tutar: 800_000n, safha: 'icra', belge: 'İcra 2026/1' }, mert), hata('YETKI'));
  assert.throws(() => supheliAlacakAyir(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', tutar: 9_000_000n, safha: 'icra', belge: 'x' }, mm), hata('TUTAR'));
  const f = supheliAlacakAyir(depo, defter, { cariKodu: c.kod, tarih: '2026-11-30', tutar: 800_000n, safha: 'icra', belge: 'İcra 2026/1' }, mm);
  assert.equal(f.length, 2);
  assert.equal(hesapBakiyesi(defter.fisler(), '129', '2026-11-30'), -800_000n);
});

ornek(['rapor.ozet'], 'nakit akışı: bugünkü nakit ve vadeye göre beklenen giriş', () => {
  const { depo, defter } = ortam();
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'Banka', iban: 'TR330006100519786457841326' }, mert, simdi);
  const c = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Ltd.', vergiNo: '9876543217', eFatura: true }, mert, simdi);
  defter.kaydet({ tarih: '2026-11-01', aciklama: 'Sermaye', satirlar: [{ hesap: banka.hesap, borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  satisFaturasiKes(depo, defter, { cariKodu: c.kod, tarih: '2026-11-20', vadeTarihi: '2026-12-10', kalemler: [kalem(100_000n)] }, mert, simdi);
  const n = nakitAkisi(depo, '2026-11-30', 30);
  assert.equal(n.bugunkuNakit, 1_000_000n);
  assert.equal(n.beklenenGiris.length, 1);
  assert.equal(n.gunluk.find(x => x.tarih === '2026-12-10')!.bakiye, 1_120_000n);
});

ornek(['rapor.dijital-denetim'], 'dijital denetim: temiz defterde kritik bulgu yok, ortaklardan alacak ve kasa eksisi yakalanır', () => {
  const { depo, defter } = ortam();
  assert.equal(dijitalDenetim(depo, '2026-11-30').filter(b => b.seviye === 'kritik').length, 0);
  const kasa = nakitHesapAc(depo, { tur: 'kasa', ad: 'Merkez' }, mert, simdi);
  defter.kaydet({ tarih: '2026-03-01', aciklama: 'Ortağa ödeme', satirlar: [{ hesap: '131', borc: 50_000n, alacak: 0n }, { hesap: kasa.hesap, borc: 0n, alacak: 50_000n }] }, mert);
  const b = dijitalDenetim(depo, '2026-11-30').map(x => x.kod);
  assert.ok(b.includes('ADAT_131'));
  assert.ok(b.includes('KASA_EKSI'));
});

test('veritabanı sürüm 1 → 2 yükseltmesi: kdv_matrahi sütunu eklenir, zincir bozulmaz', () => {
  const dir = mkdtempSync(join(tmpdir(), 'denk-'));
  try {
    const yol = join(dir, 'eski.db');
    const d1 = new SqliteDepo(yol);
    new Defter(d1, () => simdi).kaydet({ tarih: '2026-01-02', aciklama: 'Açılış', satirlar: [{ hesap: '100', borc: 100n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 100n }] }, mert);
    d1.kapat();
    const ham = new Database(yol);
    ham.exec('ALTER TABLE fis_satir DROP COLUMN kdv_matrahi; UPDATE sema_surumu SET surum = 1;');
    ham.close();
    const d2 = new SqliteDepo(yol);
    assert.equal((d2.db.prepare('SELECT surum FROM sema_surumu').get() as { surum: number }).surum, 2);
    assert.ok((d2.db.prepare("SELECT name FROM pragma_table_info('fis_satir')").all() as { name: string }[]).some(r => r.name === 'kdv_matrahi'));
    assert.equal(new Defter(d2, () => simdi).dogrula(), null);
    d2.kapat();
    const ham2 = new Database(yol); ham2.exec('UPDATE sema_surumu SET surum = 99'); ham2.close();
    assert.throws(() => new SqliteDepo(yol), /daha yeni/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('gelir tablosu: 7/A finansman gideri (780) ve yansıtması (781 → 660) finansman giderinde bir kez sayılır', () => {
  const f = (no: number, satirlar: [string, bigint, bigint][]) => ({ yevmiyeNo: no, tarih: '2026-06-30', aciklama: 'x', kaydeden: 'x', kayitZamani: '', oncekiOzet: '', ozet: '',
    satirlar: satirlar.map(([hesap, borc, alacak]) => ({ hesap, borc, alacak })) }) as any;
  const fisler = [
    f(1, [['780', 1000n, 0n], ['102', 0n, 1000n]]),        // faiz gideri 7/A'da
    f(2, [['660', 1000n, 0n], ['781', 0n, 1000n]]),        // dönem sonu yansıtma
  ];
  const g = gelirTablosu(fisler, '2026-01-01', '2026-12-31');
  assert.equal(g.finansmanGiderleri, 1000n);
  assert.equal(g.faaliyetGiderleri, 0n);
  assert.equal(g.donemKari, -1000n);
  // yalnız 780 (yansıtma yapılmamış) da finansman gideri sayılır
  const y = gelirTablosu([fisler[0]], '2026-01-01', '2026-12-31');
  assert.equal(y.finansmanGiderleri, 1000n); assert.equal(y.faaliyetGiderleri, 0n);
});
