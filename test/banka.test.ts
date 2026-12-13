import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { Defter, DefterHatasi, type Kullanici } from '../src/cekirdek/defter.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { SqliteDepo } from '../src/depo/sqlite.ts';
import { cariAc, cariBakiyesi } from '../src/kartlar/cari.ts';
import { nakitHesapAc } from '../src/kartlar/nakit.ts';
import { satisFaturasiKes } from '../src/belge/fatura.ts';
import { csvOku, tarihOku, sadelestir, ekstreYukle, hareketler, oneriler, hareketOnayla, topluOnayla, kuralEkle, hareketYokSay, yokSaymayiGeriAl, bankaMutabakati, hareketOku } from '../src/banka/hareket.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const simdi = new Date('2026-11-30T09:00:00Z');
const hata = (kod: string) => (e: unknown) => e instanceof DefterHatasi && e.kod === kod;

// Örnek ekstre (uydurma veriler): bankaların çoğu ; ayırıcı ve Türkçe tutar biçimi kullanır.
const EKSTRE = `Tarih;Açıklama;Tutar;Bakiye
01.11.2026;"YILDIZ KAFE LTD STI 9876543217 FATURA ODEMESI";1.200,00;11.200,00
03.11.2026;POS KOMISYON KESINTISI;-25,50;11.174,50
05.11.2026;HAVALE KAGIT AS ODEME;-500,00;10.674,50
05.11.2026;HATALI SATIR;abc;0
07.11.2026;EFT GELEN BILINMEYEN;300,00;10.974,50`;

function kur() {
  const depo = new SqliteDepo(':memory:');
  const defter = new Defter(depo, () => simdi);
  const banka = nakitHesapAc(depo, { tur: 'banka', ad: 'Vadesiz TL', iban: 'TR200006200000000000001234' }, mert, simdi);
  const musteri = cariAc(depo, { tur: 'musteri', unvan: 'Yıldız Kafe Ltd. Şti.', vergiNo: '9876543217' }, mert, simdi);
  const tedarikci = cariAc(depo, { tur: 'tedarikci', unvan: 'Kâğıt A.Ş.', vergiNo: '4567890128' }, mert, simdi);
  // Açılış: bankada 10.000 TL sermaye
  defter.kaydet({ tarih: '2026-10-01', aciklama: 'Açılış', satirlar: [{ hesap: banka.hesap, borc: 1_000_000n, alacak: 0n }, { hesap: '500', borc: 0n, alacak: 1_000_000n }] }, mert);
  satisFaturasiKes(depo, defter, { cariKodu: musteri.kod, tarih: '2026-10-20', kalemler: [{ aciklama: 'İkram', miktar: '1', birim: 'C62', birimFiyat: 100_000n, kdvOrani: 20n }] }, mert, simdi);
  return { depo, defter, banka, musteri, tedarikci };
}

test('ekstre okuma: CSV, Türkçe tarih ve tutar, Türkçe harf sadeleştirme', () => {
  assert.deepEqual(csvOku('a;"b;c";"d ""e"""\n\n1;2;3'), [['a', 'b;c', 'd "e"'], ['1', '2', '3']]);
  assert.deepEqual(csvOku('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
  assert.equal(tarihOku('31.12.2026'), '2026-12-31');
  assert.equal(tarihOku('01/02/2026'), '2026-02-01');
  assert.throws(() => tarihOku('31.02.2026'), hata('EKSTRE'));
  assert.equal(sadelestir('KÂĞIT A.Ş. — Şişli/İstanbul'), 'kagit a s sisli istanbul');
});

test('ekstre yükleme: okunamayan satır raporlanır, aynı dosya ikinci kez eklenmez', () => {
  const { depo, banka } = kur();
  const s = ekstreYukle(depo, banka.kod, csvOku(EKSTRE), { tarih: 0, aciklama: 1, tutar: 2, bakiye: 3 }, mert);
  assert.equal(s.eklenen.length, 4);
  assert.deepEqual(s.hatalar, ['Satır 5: Tutar okunamadı: abc']);
  assert.equal(s.eklenen[1]!.tutar, -2550n);
  const tekrar = ekstreYukle(depo, banka.kod, csvOku(EKSTRE), { tarih: 0, aciklama: 1, tutar: 2, bakiye: 3 }, mert);
  assert.deepEqual([tekrar.eklenen.length, tekrar.tekrar], [0, 4]);
  // Ayrı giriş/çıkış sütunlu biçim
  const ayri = ekstreYukle(depo, banka.kod, [['08.11.2026', 'Faiz', '1,00', '']], { tarih: 0, aciklama: 1, giris: 2, cikis: 3 }, mert, false);
  assert.equal(ayri.eklenen[0]!.tutar, 100n);
  assert.equal(hareketler(depo, banka.kod, 'bekliyor').length, 5);
});

ornek(['banka.kural', 'banka.hareket'], 'öneri: kural önce gelir; vergi numarası ve tutar tutan cari yüksek güvenle önerilir; bilinmeyene öneri yok', () => {
  const { depo, banka, musteri, tedarikci } = kur();
  ekstreYukle(depo, banka.kod, csvOku(EKSTRE), { tarih: 0, aciklama: 1, tutar: 2, bakiye: 3 }, mert);
  kuralEkle(depo, { icerir: 'pos komisyon', yon: 'cikis', hesap: '780' }, mert);
  assert.throws(() => kuralEkle(depo, { icerir: 'ab', hesap: '780' }, mert), hata('KURAL'));
  const [tahsilat, komisyon, odeme, bilinmeyen] = hareketler(depo, banka.kod);
  assert.deepEqual(oneriler(depo, tahsilat!)[0], { hesap: musteri.alacakHesabi, kaynak: 'cari', cariKodu: musteri.kod, guven: 90, gerekce: 'Vergi numarası açıklamada geçiyor, tutar açık bakiyeye eşit: Yıldız Kafe Ltd. Şti.' });
  assert.equal(oneriler(depo, komisyon!)[0]!.hesap, '780');
  assert.equal(oneriler(depo, odeme!)[0]!.hesap, tedarikci.borcHesabi, 'unvan Türkçe harfsiz yazılmış olsa da bulunur');
  assert.deepEqual(oneriler(depo, bilinmeyen!), []);
});

ornek(['banka.hareket'], 'onay: fiş yazılır, cari kapanır, masraf ayrı satır; onaylanmış hareket değiştirilemez', () => {
  const { depo, defter, banka, musteri, tedarikci } = kur();
  ekstreYukle(depo, banka.kod, csvOku(EKSTRE), { tarih: 0, aciklama: 1, tutar: 2, bakiye: 3 }, mert);
  const [tahsilat, , odeme] = hareketler(depo, banka.kod);
  const f = hareketOnayla(depo, defter, tahsilat!.id, { karsiHesap: musteri.alacakHesabi! }, mert);
  assert.match(f.kaynakBelge!, /^B01-2026-TAH-000001$/);
  assert.equal(cariBakiyesi(defter.fisler(), musteri).alacak, 0n);
  assert.equal(hareketOku(depo, tahsilat!.id)?.durum, 'eslesti');
  assert.throws(() => hareketOnayla(depo, defter, tahsilat!.id, { karsiHesap: '600' }, mert), hata('DURUM'));
  // 500 TL çıkışın 495'i tedarikçiye, 5'i banka masrafı
  const o = hareketOnayla(depo, defter, odeme!.id, { karsiSatirlar: [{ hesap: tedarikci.borcHesabi!, tutar: 49_500n }, { hesap: '780', tutar: 500n, aciklama: 'EFT masrafı' }] }, mert);
  assert.deepEqual(o.satirlar.map(s => [s.hesap, s.borc, s.alacak]), [[tedarikci.borcHesabi, 49_500n, 0n], ['780', 500n, 0n], [banka.hesap, 0n, 50_000n]]);
  assert.throws(() => hareketOnayla(depo, defter, hareketler(depo, banka.kod, 'bekliyor')[0]!.id, { karsiSatirlar: [{ hesap: '780', tutar: 1n }] }, mert), hata('DENGE'));
  assert.throws(() => depo.kartYaz('banka-hareket', tahsilat!.id, { ...tahsilat, durum: 'bekliyor' }), /değiştirilemez/);
  assert.throws(() => depo.db.exec("DELETE FROM kart WHERE tur = 'banka-hareket'"), /silinemez/);
  assert.equal(bakiyeleriCikar(defter.fisler(), '2026-01-01', '2026-12-31').dengede, true);
});

test('toplu onay yalnız güvenilir öneriyle; yok sayma gerekçeli ve geri alınabilir; mutabakat', () => {
  const { depo, defter, banka } = kur();
  ekstreYukle(depo, banka.kod, csvOku(EKSTRE), { tarih: 0, aciklama: 1, tutar: 2, bakiye: 3 }, mert);
  kuralEkle(depo, { icerir: 'pos komisyon', hesap: '780' }, mert);
  const hepsi = hareketler(depo, banka.kod).map(h => h.id);
  const t = topluOnayla(depo, defter, hepsi, mert);
  assert.equal(t.onaylanan, 2, 'vergi numaralı tahsilat ve kurallı komisyon');
  assert.equal(t.hatalar.length, 2);
  const bilinmeyen = hareketler(depo, banka.kod, 'bekliyor').find(h => h.aciklama.includes('BILINMEYEN'))!;
  assert.throws(() => hareketYokSay(depo, bilinmeyen.id, ' ', mert), hata('GEREKCE'));
  hareketYokSay(depo, bilinmeyen.id, 'Kendi hesabımızdan virman, ayrıca kayıtlı', mert, simdi);
  assert.equal(hareketOku(depo, bilinmeyen.id)?.durum, 'yok-sayildi');
  yokSaymayiGeriAl(depo, bilinmeyen.id, mert);
  assert.equal(hareketOku(depo, bilinmeyen.id)?.durum, 'bekliyor');
  const m = bankaMutabakati(depo, banka.kod, '2026-11-30', 1_097_450n);
  assert.deepEqual([m.defterBakiyesi, m.fark, m.bekleyen, m.tamam], [1_000_000n + 120_000n - 2_550n, 1_097_450n - 1_117_450n, 2, false]);
});

test('banka önerisi: tutar tek bir açık faturaya eşitse güven artar ve fatura adı gerekçede yazar', async () => {
  const { SqliteDepo } = await import('../src/depo/sqlite.ts');
  const { denemeVerisiKur } = await import('../src/genel/deneme.ts');
  const d = new SqliteDepo(':memory:'); denemeVerisiKur(d);
  const h = hareketler(d, 'B01', 'bekliyor').find(x => x.tutar > 0n)!;
  const o = oneriler(d, h)[0]!;
  assert.equal(o.guven, 85);
  assert.match(o.gerekce, /NZF2026000000001 faturasına eşit/);
  d.kapat();
});
