import Database from 'better-sqlite3-multiple-ciphers';
import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import { sqliteEklentisi } from './eklenti.ts';
import { BellekDepo, type DenetimKaydi, type Depo, type Fis } from '../cekirdek/defter.ts';

/**
 * Bilgisayardaki yerel veritabanı (SQLite). Defterin kurallarını veritabanı seviyesinde de korur:
 * - Fiş ve satırları silinemez, değiştirilemez (tetikleyiciler reddeder). Tek istisna: bir fişin
 *   "iptal eden fiş" alanı bir kez, boşken doldurulabilir.
 * - Satırda borç ve alacak negatif olamaz, ikisi birden dolu ya da boş olamaz (CHECK).
 * - Fiş ve satırları tek işlemde yazılır; yarım fiş kalmaz.
 * - Denetim kayıtları silinemez, değiştirilemez.
 * Tutarlar kuruş cinsinden 64 bit tam sayı olarak saklanır ve BigInt olarak okunur.
 *
 * Şifreleme (hizmet: ayar.guvenlik; KVKK 12): dosya SQLite3 Multiple Ciphers ile SQLCipher 4 biçiminde (AES-256, sayfa başına
 * HMAC-SHA512) baştan sona şifrelenir; anahtarsız açılmaz, yanlış anahtar "dosya bozuk" gibi reddedilir. SQLCipher açık ve
 * yaygın bir biçim olduğundan veri gerekirse başka araçlarla da (kurtarma anahtarıyla) açılabilir. Anahtar yönetimi
 * src/guvenlik/anahtar.ts'te. Testler ve deneme verisi bellekte, şifresiz çalışır.
 */
const SEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS sema_surumu (surum INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS fis (
  yevmiye_no INTEGER PRIMARY KEY,
  tarih TEXT NOT NULL CHECK (tarih GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  aciklama TEXT NOT NULL CHECK (length(trim(aciklama)) > 0),
  kaynak_belge TEXT,
  asistan_guveni INTEGER CHECK (asistan_guveni BETWEEN 0 AND 100),
  kaydeden TEXT NOT NULL,
  kayit_zamani TEXT NOT NULL,
  ters_kayit_oldugu_fis INTEGER REFERENCES fis(yevmiye_no),
  iptal_eden_fis INTEGER REFERENCES fis(yevmiye_no),
  onceki_ozet TEXT NOT NULL,
  ozet TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS fis_satir (
  yevmiye_no INTEGER NOT NULL REFERENCES fis(yevmiye_no),
  sira INTEGER NOT NULL,
  hesap TEXT NOT NULL,
  borc INTEGER NOT NULL CHECK (borc >= 0),
  alacak INTEGER NOT NULL CHECK (alacak >= 0),
  aciklama TEXT,
  doviz_birim TEXT CHECK (doviz_birim IS NULL OR (length(doviz_birim) = 3 AND doviz_birim <> 'TRY')),
  doviz_tutar INTEGER CHECK (doviz_tutar IS NULL OR doviz_tutar > 0),
  kur TEXT,
  kur_kaynak TEXT,
  kdv_matrahi INTEGER CHECK (kdv_matrahi IS NULL OR kdv_matrahi >= 0),
  CHECK ((doviz_birim IS NULL) = (doviz_tutar IS NULL) AND (doviz_birim IS NULL) = (kur IS NULL)),
  PRIMARY KEY (yevmiye_no, sira),
  CHECK ((borc = 0) <> (alacak = 0))
);
CREATE INDEX IF NOT EXISTS fis_satir_hesap ON fis_satir(hesap);

CREATE TRIGGER IF NOT EXISTS fis_silinemez BEFORE DELETE ON fis
BEGIN SELECT RAISE(ABORT, 'Fiş silinemez; ters kayıt kullanın'); END;
CREATE TRIGGER IF NOT EXISTS fis_satir_silinemez BEFORE DELETE ON fis_satir
BEGIN SELECT RAISE(ABORT, 'Fiş satırı silinemez'); END;
CREATE TRIGGER IF NOT EXISTS fis_satir_degismez BEFORE UPDATE ON fis_satir
BEGIN SELECT RAISE(ABORT, 'Fiş satırı değiştirilemez'); END;
CREATE TRIGGER IF NOT EXISTS fis_degismez BEFORE UPDATE ON fis
WHEN OLD.iptal_eden_fis IS NOT NULL
  OR NEW.yevmiye_no IS NOT OLD.yevmiye_no OR NEW.tarih IS NOT OLD.tarih OR NEW.aciklama IS NOT OLD.aciklama
  OR NEW.kaynak_belge IS NOT OLD.kaynak_belge OR NEW.asistan_guveni IS NOT OLD.asistan_guveni
  OR NEW.kaydeden IS NOT OLD.kaydeden OR NEW.kayit_zamani IS NOT OLD.kayit_zamani
  OR NEW.ters_kayit_oldugu_fis IS NOT OLD.ters_kayit_oldugu_fis
  OR NEW.onceki_ozet IS NOT OLD.onceki_ozet OR NEW.ozet IS NOT OLD.ozet
BEGIN SELECT RAISE(ABORT, 'Kesinleşmiş fiş değiştirilemez'); END;

CREATE TABLE IF NOT EXISTS kilitli_donem (donem TEXT PRIMARY KEY CHECK (donem GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'));

CREATE TABLE IF NOT EXISTS denetim (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  zaman TEXT NOT NULL, kim TEXT NOT NULL, islem TEXT NOT NULL, ayrinti TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS denetim_silinemez BEFORE DELETE ON denetim
BEGIN SELECT RAISE(ABORT, 'Denetim kaydı silinemez'); END;
CREATE TRIGGER IF NOT EXISTS denetim_degismez BEFORE UPDATE ON denetim
BEGIN SELECT RAISE(ABORT, 'Denetim kaydı değiştirilemez'); END;

CREATE TABLE IF NOT EXISTS kart (
  tur TEXT NOT NULL,
  anahtar TEXT NOT NULL,
  veri TEXT NOT NULL,
  PRIMARY KEY (tur, anahtar)
);

-- Kesinleşmiş belgeler (fatura) kart olarak saklanır ama değiştirilemez ve silinemez; iptal ayrı kayıttır.
CREATE TRIGGER IF NOT EXISTS belge_degismez BEFORE UPDATE ON kart WHEN OLD.tur IN ('fatura', 'fatura-iptal', 'kur-bulteni')
BEGIN SELECT RAISE(ABORT, 'Kesinleşmiş belge değiştirilemez'); END;
CREATE TRIGGER IF NOT EXISTS belge_silinemez BEFORE DELETE ON kart WHEN OLD.tur IN ('fatura', 'fatura-iptal', 'kur-bulteni')
BEGIN SELECT RAISE(ABORT, 'Kesinleşmiş belge silinemez'); END;

-- Onaylanmış (eşleşmiş) banka hareketi değiştirilemez ve silinemez; geri almak için fişi ters kayıtla iptal edilir.
-- Tek istisna: fişi iptal edilmiş hareket yeniden "bekliyor" olur (yanlış hesapla onaylanan hareketin geri alınması).
DROP TRIGGER IF EXISTS banka_hareketi_degismez;
CREATE TRIGGER IF NOT EXISTS banka_hareketi_degismez_2 BEFORE UPDATE ON kart
WHEN OLD.tur = 'banka-hareket' AND json_extract(OLD.veri, '$.durum') = 'eslesti'
  AND NOT (json_extract(NEW.veri, '$.durum') = 'bekliyor'
    AND EXISTS (SELECT 1 FROM fis WHERE yevmiye_no = json_extract(OLD.veri, '$.yevmiyeNo') AND iptal_eden_fis IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'Onaylanmış banka hareketi değiştirilemez'); END;
CREATE TRIGGER IF NOT EXISTS banka_hareketi_silinemez BEFORE DELETE ON kart WHEN OLD.tur = 'banka-hareket'
BEGIN SELECT RAISE(ABORT, 'Banka hareketi silinemez'); END;

CREATE TABLE IF NOT EXISTS seri (
  ad TEXT PRIMARY KEY,
  son_no INTEGER NOT NULL CHECK (son_no >= 0)
);
CREATE TRIGGER IF NOT EXISTS seri_geri_gitmez BEFORE UPDATE ON seri
WHEN NEW.son_no <> OLD.son_no + 1
BEGIN SELECT RAISE(ABORT, 'Belge numarası atlayamaz ve geri gidemez'); END;
CREATE TRIGGER IF NOT EXISTS seri_silinemez BEFORE DELETE ON seri
BEGIN SELECT RAISE(ABORT, 'Numara serisi silinemez'); END;
`;

const SEMA_SURUMU = 2;

/** Yasal belge serisi: tür-3 harf/rakam seri-yıl (fatura-ABC-2026, smm-ABC-2026, irsaliye-ABC-2026...). */
const YASAL_SERI = /^[a-z-]+-[A-Z0-9]{3}-\d{4}$/;
/** Bulut çalışanının iç serileri bu sayının üstünden başlar */
export const BULUT_SERI_OFSETI = 9_000_000;

/** Kartlar (firma, cari, kasa/banka hesabı) ve numara serileri için saklama arayüzü. */
export interface KartDepo {
  kart<T>(tur: string, anahtar: string): T | undefined;
  kartlar<T>(tur: string): T[];
  kartYaz<T>(tur: string, anahtar: string, veri: T): void;
  /** Kartı siler. Değişmez kart türleri (fatura, iptal, kur bülteni) veritabanı tetikleyicisiyle korunur. */
  kartSil(tur: string, anahtar: string): void;
  /** Serinin bir sonraki numarasını atomik olarak verir; numara atlamaz, tekrar etmez. */
  seriSonraki(ad: string): number;
  seriSon(ad: string): number;
  /** Hiç kullanılmamış seriyi n'den başlatır (sonraki numara n+1). Kullanılmış seride hata: numara atlamaz, geri gitmez. */
  seriBaslat(ad: string, n: number): void;
  /** Verilen işi tek işlem olarak yapar; hata olursa numara dahil her şey geri alınır. */
  islemde<T>(f: () => T): T;
  /** Depodaki kart türleri (tam dışa aktarım için; genel.gecis). */
  kartTurleri?(): string[];
}

/** Hem defteri hem kartları saklayan depo. */
export type TamDepo = Depo & KartDepo;

const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? { $bigint: x.toString() } : x));
const coz = <T>(s: string): T => JSON.parse(s, (_, x) => (x && typeof x === 'object' && '$bigint' in x ? BigInt(x.$bigint) : x));

/** Dosya şifresiz SQLite mı? (ilk 16 bayt "SQLite format 3\0"; şifreli dosyada rastgele görünür) */
export function sifresizMi(yol: string): boolean {
  if (!existsSync(yol)) return false;
  const b = Buffer.alloc(16), fd = openSync(yol, 'r');
  try { return readSync(fd, b, 0, 16, 0) === 16 && b.toString('latin1') === 'SQLite format 3\0'; } finally { closeSync(fd); }
}

function ac(yol: string, anahtar?: Buffer): Database.Database {
  const eklenti = sqliteEklentisi();
  const db = new Database(yol, eklenti ? { nativeBinding: eklenti as unknown as string } : {}); // tür tanımı yalnız yol diyor, nesne de kabul ediliyor
  if (anahtar) {
    if (anahtar.length !== 32) throw new Error('Veritabanı anahtarı 32 bayt olmalı');
    db.pragma("cipher = 'sqlcipher'");
    db.pragma('legacy = 4');
    db.pragma(`hexkey = '${anahtar.toString('hex')}'`);
  }
  try { db.prepare('SELECT count(*) FROM sqlite_master').get(); }
  catch (e) {
    db.close();
    if (/not a database|file is encrypted/i.test((e as Error).message)) throw new AnahtarHatasi(anahtar ? 'Veritabanı anahtarı uymuyor ya da dosya bozuk' : 'Veritabanı şifreli; anahtar gerekli');
    throw e;
  }
  return db;
}
export class AnahtarHatasi extends Error { readonly kod = 'ANAHTAR'; }

/**
 * Şifresiz veritabanı dosyasını yerinde şifreler (eski kurulumdan geçiş). Önce WAL boşaltılır; şifreleme tek işlemde yapılır,
 * yarıda kalırsa dosya şifresiz kalır (bozulmaz). Sonra dosya anahtarla açılıp doğrulanır.
 */
export function veritabaniSifrele(yol: string, anahtar: Buffer): void {
  if (!sifresizMi(yol)) throw new Error('Dosya şifresiz bir SQLite veritabanı değil');
  const db = ac(yol);
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.pragma('journal_mode = DELETE');
    db.pragma("cipher = 'sqlcipher'");
    db.pragma('legacy = 4');
    const r = db.pragma(`hexrekey = '${anahtar.toString('hex')}'`, { simple: true });
    if (r !== 'ok') throw new Error(`Şifreleme yapılamadı: ${String(r)}`);
  } finally { db.close(); }
  ac(yol, anahtar).close();
}

export interface DepoSecenekleri {
  /** 32 baytlık veritabanı anahtarı; verilirse dosya şifreli açılır (yoksa şifreli oluşturulur). */
  anahtar?: Buffer;
}

export class SqliteDepo implements Depo, KartDepo {
  readonly db: Database.Database;
  readonly sifreli: boolean;
  /** Dosya yolu (bellekteki depoda undefined) */
  readonly yol: string | undefined;

  /** @param yol veritabanı dosyası; ':memory:' testler içindir. */
  constructor(yol: string, secenek: DepoSecenekleri = {}) {
    this.db = ac(yol, secenek.anahtar);
    this.sifreli = !!secenek.anahtar;
    this.yol = yol === ':memory:' ? undefined : yol;
    this.db.exec(SEMA);
    const s = this.db.prepare('SELECT surum FROM sema_surumu').get() as { surum: number } | undefined;
    if (!s) this.db.prepare('INSERT INTO sema_surumu (surum) VALUES (?)').run(SEMA_SURUMU);
    else if (s.surum < SEMA_SURUMU) this.yukselt(s.surum);
    else if (s.surum > SEMA_SURUMU) throw new Error(`Veritabanı daha yeni bir sürümle oluşturulmuş (${s.surum}); programı güncelleyin`);
  }

  kapat() { this.db.close(); }

  /** Eski sürüm veritabanını yükseltir; veri değişmez, yalnız yeni sütun ve tablolar eklenir. */
  private yukselt(surum: number) {
    this.islemde(() => {
      if (surum < 2) {
        const var_ = (this.db.prepare("SELECT name FROM pragma_table_info('fis_satir')").all() as { name: string }[]).some(r => r.name === 'kdv_matrahi');
        if (!var_) this.db.exec('ALTER TABLE fis_satir ADD COLUMN kdv_matrahi INTEGER CHECK (kdv_matrahi IS NULL OR kdv_matrahi >= 0)');
      }
      this.db.exec(`UPDATE sema_surumu SET surum = ${SEMA_SURUMU}`);
    });
  }

  private derinlik = 0;
  /** İç içe kullanılabilen işlem: hata olursa içindeki her şey (fiş, numara, kart) birlikte geri alınır. */
  islemde<T>(f: () => T): T {
    const ad = `n${++this.derinlik}`;
    this.db.exec(this.derinlik === 1 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${ad}`);
    try {
      const r = f();
      this.db.exec(this.derinlik === 1 ? 'COMMIT' : `RELEASE ${ad}`);
      return r;
    } catch (e) {
      this.db.exec(this.derinlik === 1 ? 'ROLLBACK' : `ROLLBACK TO ${ad}; RELEASE ${ad}`);
      throw e;
    } finally { this.derinlik--; }
  }

  // ── Depo (defter) ──
  fisler(): readonly Fis[] {
    const fq = this.db.prepare('SELECT * FROM fis ORDER BY yevmiye_no');
    const sq = this.db.prepare('SELECT * FROM fis_satir ORDER BY yevmiye_no, sira');
    sq.safeIntegers(true);
    const satirlar = new Map<number, Fis['satirlar']>();
    for (const r of sq.all() as any[]) {
      const no = Number(r.yevmiye_no);
      const l = satirlar.get(no) ?? [];
      l.push({
        hesap: r.hesap, borc: r.borc, alacak: r.alacak, ...(r.aciklama !== null ? { aciklama: r.aciklama } : {}),
        ...(r.doviz_birim !== null ? { doviz: { birim: r.doviz_birim, tutar: r.doviz_tutar, kur: r.kur, ...(r.kur_kaynak !== null ? { kaynak: r.kur_kaynak } : {}) } } : {}),
        ...(r.kdv_matrahi !== null ? { kdvMatrahi: r.kdv_matrahi } : {}),
      });
      satirlar.set(no, l);
    }
    return (fq.all() as any[]).map(r => {
      const f: Fis = {
        yevmiyeNo: r.yevmiye_no, tarih: r.tarih, aciklama: r.aciklama, kaydeden: r.kaydeden, kayitZamani: r.kayit_zamani,
        oncekiOzet: r.onceki_ozet, ozet: r.ozet, satirlar: satirlar.get(r.yevmiye_no) ?? [],
      };
      if (r.kaynak_belge !== null) f.kaynakBelge = r.kaynak_belge;
      if (r.asistan_guveni !== null) f.asistanGuveni = r.asistan_guveni;
      if (r.ters_kayit_oldugu_fis !== null) f.tersKayitOlduguFis = r.ters_kayit_oldugu_fis;
      if (r.iptal_eden_fis !== null) f.iptalEdenFis = r.iptal_eden_fis;
      return f;
    });
  }

  fisEkle(f: Fis): void {
    this.islemde(() => {
      this.db.prepare(`INSERT INTO fis (yevmiye_no, tarih, aciklama, kaynak_belge, asistan_guveni, kaydeden, kayit_zamani, ters_kayit_oldugu_fis, onceki_ozet, ozet)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        f.yevmiyeNo, f.tarih, f.aciklama, f.kaynakBelge ?? null, f.asistanGuveni ?? null, f.kaydeden, f.kayitZamani,
        f.tersKayitOlduguFis ?? null, f.oncekiOzet, f.ozet);
      const s = this.db.prepare('INSERT INTO fis_satir (yevmiye_no, sira, hesap, borc, alacak, aciklama, doviz_birim, doviz_tutar, kur, kur_kaynak, kdv_matrahi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      f.satirlar.forEach((x, i) => s.run(f.yevmiyeNo, i + 1, x.hesap, x.borc, x.alacak, x.aciklama ?? null, x.doviz?.birim ?? null, x.doviz?.tutar ?? null, x.doviz?.kur ?? null, x.doviz?.kaynak ?? null, x.kdvMatrahi ?? null));
      // Veritabanı seviyesinde de denge kontrolü: dengesiz fiş işlemle birlikte geri alınır.
      const t = this.db.prepare('SELECT SUM(borc) b, SUM(alacak) a FROM fis_satir WHERE yevmiye_no = ?');
      t.safeIntegers(true);
      const { b, a } = t.get(f.yevmiyeNo) as { b: bigint; a: bigint };
      if (b !== a) throw new Error(`#${f.yevmiyeNo}: borç ve alacak eşit değil`);
    });
  }

  fisIsaretle(yevmiyeNo: number, iptalEden: number): void {
    this.db.prepare('UPDATE fis SET iptal_eden_fis = ? WHERE yevmiye_no = ?').run(iptalEden, yevmiyeNo);
  }

  kilitliDonemler(): ReadonlySet<string> {
    return new Set((this.db.prepare('SELECT donem FROM kilitli_donem').all() as { donem: string }[]).map(r => r.donem));
  }
  donemKilitle(d: string) { this.db.prepare('INSERT OR IGNORE INTO kilitli_donem (donem) VALUES (?)').run(d); }
  donemAc(d: string) { this.db.prepare('DELETE FROM kilitli_donem WHERE donem = ?').run(d); }

  denetimEkle(k: DenetimKaydi) {
    this.db.prepare('INSERT INTO denetim (zaman, kim, islem, ayrinti) VALUES (?, ?, ?, ?)').run(k.zaman, k.kim, k.islem, k.ayrinti);
  }
  denetimKayitlari(): readonly DenetimKaydi[] {
    return this.db.prepare('SELECT zaman, kim, islem, ayrinti FROM denetim ORDER BY id').all() as unknown as DenetimKaydi[];
  }

  // ── KartDepo ──
  kart<T>(tur: string, anahtar: string): T | undefined {
    const r = this.db.prepare('SELECT veri FROM kart WHERE tur = ? AND anahtar = ?').get(tur, anahtar) as { veri: string } | undefined;
    return r ? coz<T>(r.veri) : undefined;
  }
  kartlar<T>(tur: string): T[] {
    return (this.db.prepare('SELECT veri FROM kart WHERE tur = ? ORDER BY anahtar').all(tur) as { veri: string }[]).map(r => coz<T>(r.veri));
  }
  kartTurleri(): string[] {
    return (this.db.prepare('SELECT DISTINCT tur FROM kart ORDER BY tur').all() as { tur: string }[]).map(r => r.tur);
  }
  kartYaz<T>(tur: string, anahtar: string, veri: T): void {
    this.db.prepare('INSERT INTO kart (tur, anahtar, veri) VALUES (?, ?, ?) ON CONFLICT(tur, anahtar) DO UPDATE SET veri = excluded.veri').run(tur, anahtar, json(veri));
  }
  kartSil(tur: string, anahtar: string): void {
    this.db.prepare('DELETE FROM kart WHERE tur = ? AND anahtar = ?').run(tur, anahtar);
  }
  /**
   * Bulut çalışanının deposu (src/bulut/calisan.ts): fişler bulut bölgesinde numaralanır, iç seriler (belge kuyruğu,
   * stok hareketi...) ayrı satırda ve 9.000.000'dan başlar. Böylece bilgisayar internetsizken aynı seriden numara alsa da
   * eşitlemede çakışma olmaz. Yasal belge serileri ("fatura-ABC-2026" gibi 3 harfli seri içerenler) değişmez: bulut
   * çalışanı kendi seri harfleriyle keser.
   */
  bulutBolgesi = false;
  /** Bulut çalışanında: satış faturası bu serilerle kesilir (bilgisayarın serisiyle aynı numara çıkmasın). */
  bulutSerileri: { eFatura: string; eArsiv: string } | undefined;
  private seriAdi(ad: string) { return this.bulutBolgesi && !YASAL_SERI.test(ad) ? `bulut:${ad}` : ad; }
  private seriOfseti(ad: string) { return this.bulutBolgesi && !YASAL_SERI.test(ad) ? BULUT_SERI_OFSETI : 0; }
  seriSonraki(ad0: string): number {
    const ad = this.seriAdi(ad0), ofset = this.seriOfseti(ad0);
    return ofset + this.islemde(() => {
      this.db.prepare('INSERT OR IGNORE INTO seri (ad, son_no) VALUES (?, 0)').run(ad);
      return (this.db.prepare('UPDATE seri SET son_no = son_no + 1 WHERE ad = ? RETURNING son_no').get(ad) as { son_no: number }).son_no;
    });
  }
  seriBaslat(ad0: string, n: number): void {
    const ad = this.seriAdi(ad0);
    const var_ = (this.db.prepare('SELECT son_no FROM seri WHERE ad = ?').get(ad) as { son_no: number } | undefined)?.son_no;
    if (var_) throw new Error('Kullanılmış seri yeniden başlatılamaz');
    if (var_ === 0) throw new Error('Seri zaten açılmış; yeniden başlatılamaz');
    this.db.prepare('INSERT INTO seri (ad, son_no) VALUES (?, ?)').run(ad, n - this.seriOfseti(ad0));
  }
  seriSon(ad0: string): number {
    const n = (this.db.prepare('SELECT son_no FROM seri WHERE ad = ?').get(this.seriAdi(ad0)) as { son_no: number } | undefined)?.son_no ?? 0;
    return n ? n + this.seriOfseti(ad0) : 0;
  }
}

/** Bellekte çalışan tam depo (testler ve geçici kullanım). */
export class BellekKartDepo extends BellekDepo implements KartDepo {
  private k = new Map<string, string>();
  private s = new Map<string, number>();
  islemde<T>(f: () => T): T {
    const k = new Map(this.k), s = new Map(this.s), n = this.fisler().length;
    try { return f(); }
    catch (e) {
      this.k = k; this.s = s;
      if (this.fisler().length !== n) throw new Error('Bellek deposunda fiş geri alınamaz');
      throw e;
    }
  }
  kart<T>(tur: string, anahtar: string) { const v = this.k.get(`${tur}\u0000${anahtar}`); return v ? coz<T>(v) : undefined; }
  kartlar<T>(tur: string) { return [...this.k.entries()].filter(([a]) => a.startsWith(`${tur}\u0000`)).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => coz<T>(v)); }
  kartYaz<T>(tur: string, anahtar: string, veri: T) { this.k.set(`${tur}\u0000${anahtar}`, json(veri)); }
  kartSil(tur: string, anahtar: string) { this.k.delete(`${tur}\u0000${anahtar}`); }
  kartTurleri() { return [...new Set([...this.k.keys()].map(a => a.slice(0, a.indexOf('\u0000'))))].sort(); }
  seriSonraki(ad: string) { const n = (this.s.get(ad) ?? 0) + 1; this.s.set(ad, n); return n; }
  seriSon(ad: string) { return this.s.get(ad) ?? 0; }
  seriBaslat(ad: string, n: number) { if (this.s.has(ad)) throw new Error('Seri zaten açılmış; yeniden başlatılamaz'); this.s.set(ad, n); }
}
