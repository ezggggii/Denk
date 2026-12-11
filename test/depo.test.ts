import { test } from 'node:test';
import { ornek } from './yardim/ornek.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Defter, type Kullanici } from '../src/cekirdek/defter.ts';
import { bakiyeleriCikar } from '../src/cekirdek/bakiyeler.ts';
import { SqliteDepo, BellekKartDepo } from '../src/depo/sqlite.ts';

const mert: Kullanici = { id: 'u1', ad: 'Mert Aydın', rol: 'sahip' };
const selin: Kullanici = { id: 'u2', ad: 'Selin Kaya', rol: 'mali-musavir' };
const saat = () => new Date('2026-11-30T00:00:00Z');
const satis = (tutar: bigint) => ({
  tarih: '2026-11-03', aciklama: 'Peşin satış', kaynakBelge: 'NZM2026000000001',
  satirlar: [{ hesap: '100.01', borc: tutar, alacak: 0n }, { hesap: '600', borc: 0n, alacak: tutar }],
});

test('sqlite: defter aynı kurallarla çalışır, kapatıp açınca zincir sağlam kalır', () => {
  const klasor = mkdtempSync(join(tmpdir(), 'denk-'));
  const yol = join(klasor, 'firma.db');
  try {
    let depo = new SqliteDepo(yol);
    let d = new Defter(depo, saat);
    d.kaydet(satis(500000n), mert);
    d.kaydet({ ...satis(9007199254740993n), aciklama: 'Çok büyük tutar (2^53 üstü)' }, mert);
    d.tersKayit(1, '2026-11-04', 'Yanlış kasa', mert);
    d.donemKilitle('2026-10', selin, 'Ekim kapandı');
    depo.kapat();

    depo = new SqliteDepo(yol);
    d = new Defter(depo, saat);
    const f = d.fisler();
    assert.equal(f.length, 3);
    assert.equal(f[1]!.satirlar[0]!.borc, 9007199254740993n, 'kuruş hassasiyeti kaybolmaz');
    assert.equal(f[0]!.iptalEdenFis, 3);
    assert.equal(f[2]!.tersKayitOlduguFis, 1);
    assert.equal(f[0]!.kaynakBelge, 'NZM2026000000001');
    assert.equal(d.dogrula(), null);
    assert.ok(depo.kilitliDonemler().has('2026-10'));
    assert.equal(d.denetimKayitlari().length, 4);
    assert.equal(bakiyeleriCikar(f, '2026-01-01', '2026-12-31').dengede, true);
    depo.kapat();
  } finally { rmSync(klasor, { recursive: true, force: true }); }
});

ornek(['kayit-degismezligi', 'VUK-MUK-242'], 'sqlite: fiş, satır ve denetim kaydı veritabanında da silinemez, değiştirilemez', () => {
  const depo = new SqliteDepo(':memory:');
  const d = new Defter(depo, saat);
  d.kaydet(satis(1000n), mert);
  const red = (sql: string, mesaj: RegExp) => assert.throws(() => depo.db.exec(sql), mesaj);
  red('DELETE FROM fis', /silinemez/);
  red('DELETE FROM fis_satir', /silinemez/);
  red('UPDATE fis_satir SET borc = 1', /değiştirilemez/);
  red("UPDATE fis SET aciklama = 'x'", /değiştirilemez/);
  red("UPDATE fis SET tarih = '2026-11-04'", /değiştirilemez/);
  red('DELETE FROM denetim', /silinemez/);
  red("UPDATE denetim SET kim = 'x'", /değiştirilemez/);
  // İptal işareti bir kez konur, sonra değişmez.
  d.kaydet(satis(1000n), mert);
  depo.fisIsaretle(1, 2);
  red('UPDATE fis SET iptal_eden_fis = 5 WHERE yevmiye_no = 1', /değiştirilemez/);
  assert.equal(d.dogrula(), null);
  depo.kapat();
});

test('sqlite: dengesiz ya da hatalı fiş yarım kalmaz, işlem geri alınır', () => {
  const depo = new SqliteDepo(':memory:');
  const temel = { yevmiyeNo: 1, tarih: '2026-11-03', aciklama: 'x', kaydeden: 'u1', kayitZamani: 'z', oncekiOzet: '0', ozet: 'a' };
  assert.throws(() => depo.fisEkle({ ...temel, satirlar: [{ hesap: '100', borc: 5n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: 4n }] }), /eşit değil/);
  assert.throws(() => depo.fisEkle({ ...temel, satirlar: [{ hesap: '100', borc: 5n, alacak: 5n }, { hesap: '600', borc: 0n, alacak: 0n }] }), /CHECK/);
  assert.throws(() => depo.fisEkle({ ...temel, satirlar: [{ hesap: '100', borc: -5n, alacak: 0n }, { hesap: '600', borc: 0n, alacak: -5n }] }), /CHECK/);
  assert.equal(depo.fisler().length, 0);
  assert.equal((depo.db.prepare('SELECT COUNT(*) n FROM fis_satir').get() as { n: number }).n, 0);
  depo.kapat();
});

ornek(['belge-numarasi'], 'sqlite: belge numarası serisi atlamaz, geri gitmez, silinemez', () => {
  const depo = new SqliteDepo(':memory:');
  assert.equal(depo.seriSon('kasa-tahsil'), 0);
  assert.deepEqual([1, 2, 3].map(() => depo.seriSonraki('kasa-tahsil')), [1, 2, 3]);
  assert.equal(depo.seriSonraki('banka'), 1);
  assert.throws(() => depo.db.exec("UPDATE seri SET son_no = 10 WHERE ad = 'kasa-tahsil'"), /atlayamaz/);
  assert.throws(() => depo.db.exec("UPDATE seri SET son_no = 1 WHERE ad = 'kasa-tahsil'"), /atlayamaz/);
  assert.throws(() => depo.db.exec('DELETE FROM seri'), /silinemez/);
  assert.equal(depo.seriSon('kasa-tahsil'), 3);
  depo.kapat();
});

test('sqlite: kartlar BigInt dahil aynen saklanır; bellek deposu aynı davranır', () => {
  for (const depo of [new SqliteDepo(':memory:'), new BellekKartDepo()]) {
    depo.kartYaz('cari', 'C2', { ad: 'B', limit: 12345678901234567890n });
    depo.kartYaz('cari', 'C1', { ad: 'A', limit: 1n });
    depo.kartYaz('cari', 'C1', { ad: 'A2', limit: 2n });
    assert.deepEqual(depo.kart('cari', 'C1'), { ad: 'A2', limit: 2n });
    assert.deepEqual(depo.kartlar<{ ad: string }>('cari').map(k => k.ad), ['A2', 'B']);
    assert.equal(depo.kart('cari', 'yok'), undefined);
    assert.deepEqual(depo.kartlar('kasa'), []);
  }
});

test('sqlite: daha yeni sürümle oluşturulmuş veritabanı açılmaz', () => {
  const klasor = mkdtempSync(join(tmpdir(), 'denk-'));
  const yol = join(klasor, 'f.db');
  try {
    const d = new SqliteDepo(yol);
    d.db.exec('UPDATE sema_surumu SET surum = 99');
    d.kapat();
    assert.throws(() => new SqliteDepo(yol), /daha yeni/);
  } finally { rmSync(klasor, { recursive: true, force: true }); }
});
