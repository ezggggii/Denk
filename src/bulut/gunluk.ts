import type Database from 'better-sqlite3-multiple-ciphers';
import { DefterHatasi } from '../cekirdek/defter.ts';

/**
 * Yerel değişiklik günlüğü (hizmet: ayar.bulut). Eşitleme açılınca yerel veritabanına tetikleyiciler eklenir: defterde,
 * kartlarda, numara serilerinde, dönem kilitlerinde ve denetim kayıtlarında olan her değişiklik aynı işlem içinde
 * `esitleme_degisiklik` tablosuna da yazılır. Program kodunun hiçbir yerinde "buluta da yaz" demek gerekmez; unutulan
 * değişiklik olmaz.
 *
 * Başka cihazdan gelen değişiklikler uygulanırken tetikleyiciler susturulur (esitleme_uygulama.aktif = 1), yoksa
 * gelen değişiklik tekrar gönderilirdi. Defterin kendi kuralları (fiş silinmez, değişmez, numara atlamaz) uygulama
 * sırasında da geçerlidir; kurala aykırı gelen değişiklik çakışma olarak durdurulur, sessizce uygulanmaz.
 *
 * Buluta gitmeyen yerel bilgiler: bu bilgisayarın kullanıcı hesapları (parola özeti, iki adımlı giriş sırrı), güvenlik
 * kartı, API anahtarları ve bağlantı ayarları. Bunlar cihaza özeldir.
 */
export const YEREL_KART_TURLERI = ['guvenlik', 'kullanici', 'api-anahtar', 'baglanti', 'mcp-erisim', 'motor-istek'] as const;

interface TabloTanimi { sutunlar: string[]; buyuk: string[] }
/** Eşitlenen tablolar. `buyuk`: kuruş tutarları; JSON'da metin olarak taşınır, 64 bit hassasiyet kaybolmaz. */
export const TABLOLAR: Record<string, TabloTanimi> = {
  fis: { sutunlar: ['yevmiye_no', 'tarih', 'aciklama', 'kaynak_belge', 'asistan_guveni', 'kaydeden', 'kayit_zamani', 'ters_kayit_oldugu_fis', 'iptal_eden_fis', 'onceki_ozet', 'ozet'], buyuk: [] },
  fis_satir: { sutunlar: ['yevmiye_no', 'sira', 'hesap', 'borc', 'alacak', 'aciklama', 'doviz_birim', 'doviz_tutar', 'kur', 'kur_kaynak', 'kdv_matrahi'], buyuk: ['borc', 'alacak', 'doviz_tutar', 'kdv_matrahi'] },
  kart: { sutunlar: ['tur', 'anahtar', 'veri'], buyuk: [] },
  seri: { sutunlar: ['ad', 'son_no'], buyuk: [] },
  kilitli_donem: { sutunlar: ['donem'], buyuk: [] },
  denetim: { sutunlar: ['zaman', 'kim', 'islem', 'ayrinti'], buyuk: [] },
};

export type Islem = 'ekle' | 'guncelle' | 'sil';
export interface Degisiklik { t: keyof typeof TABLOLAR; o: Islem; v: Record<string, unknown> }

const nesne = (tablo: string, on: 'NEW' | 'OLD', sutunlar = TABLOLAR[tablo]!.sutunlar) =>
  `json_object(${sutunlar.map(s => `'${s}', ${TABLOLAR[tablo]!.buyuk.includes(s) ? `CAST(${on}.${s} AS TEXT)` : `${on}.${s}`}`).join(', ')})`;
const sessiz = `(SELECT aktif FROM esitleme_uygulama) = 0`;
const yerelDegil = (on: string) => `${on}.tur NOT IN (${YEREL_KART_TURLERI.map(t => `'${t}'`).join(', ')})`;

function tetikleyici(ad: string, olay: string, tablo: string, kosul: string, islem: Islem, veri: string) {
  return `CREATE TRIGGER IF NOT EXISTS esitle_${ad} AFTER ${olay} ON ${tablo} WHEN ${kosul}
BEGIN INSERT INTO esitleme_degisiklik (tablo, islem, veri) VALUES ('${tablo}', '${islem}', ${veri}); END;`;
}

const SEMA = `
CREATE TABLE IF NOT EXISTS esitleme_degisiklik (id INTEGER PRIMARY KEY AUTOINCREMENT, tablo TEXT NOT NULL, islem TEXT NOT NULL, veri TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS esitleme_ayar (ad TEXT PRIMARY KEY, deger TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS esitleme_uygulama (aktif INTEGER NOT NULL);
INSERT INTO esitleme_uygulama (aktif) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM esitleme_uygulama);
${tetikleyici('fis_ekle', 'INSERT', 'fis', sessiz, 'ekle', nesne('fis', 'NEW'))}
${tetikleyici('fis_guncelle', 'UPDATE', 'fis', sessiz, 'guncelle', nesne('fis', 'NEW', ['yevmiye_no', 'iptal_eden_fis']))}
${tetikleyici('fis_satir_ekle', 'INSERT', 'fis_satir', sessiz, 'ekle', nesne('fis_satir', 'NEW'))}
${tetikleyici('kart_ekle', 'INSERT', 'kart', `${sessiz} AND ${yerelDegil('NEW')}`, 'ekle', nesne('kart', 'NEW'))}
${tetikleyici('kart_guncelle', 'UPDATE', 'kart', `${sessiz} AND ${yerelDegil('NEW')}`, 'guncelle', nesne('kart', 'NEW'))}
${tetikleyici('kart_sil', 'DELETE', 'kart', `${sessiz} AND ${yerelDegil('OLD')}`, 'sil', nesne('kart', 'OLD', ['tur', 'anahtar']))}
${tetikleyici('seri_ekle', 'INSERT', 'seri', sessiz, 'ekle', nesne('seri', 'NEW'))}
${tetikleyici('seri_guncelle', 'UPDATE', 'seri', sessiz, 'guncelle', nesne('seri', 'NEW'))}
${tetikleyici('donem_ekle', 'INSERT', 'kilitli_donem', sessiz, 'ekle', nesne('kilitli_donem', 'NEW'))}
${tetikleyici('donem_sil', 'DELETE', 'kilitli_donem', sessiz, 'sil', nesne('kilitli_donem', 'OLD'))}
${tetikleyici('denetim_ekle', 'INSERT', 'denetim', sessiz, 'ekle', nesne('denetim', 'NEW'))}
`;

/** Günlük tablolarını ve tetikleyicileri kurar (tekrar çağrılabilir). */
export function gunlukKur(db: Database.Database) {
  // Kart tetikleyicileri yerel kart listesini içinde taşır; liste büyüdüğünde (örn. mcp-erisim) eski veritabanında da
  // güncellensin diye her kurulumda yeniden yazılır.
  db.exec('DROP TRIGGER IF EXISTS esitle_kart_ekle; DROP TRIGGER IF EXISTS esitle_kart_guncelle; DROP TRIGGER IF EXISTS esitle_kart_sil;');
  db.exec(SEMA);
}
/** Günlüğü tümüyle kaldırır: yarım kalan bulut açma/kurtarma geri alınırken veritabanı eski hâline döner. */
export function gunlukKaldir(db: Database.Database) {
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'esitle\\_%' ESCAPE '\\'").all() as { name: string }[]) db.exec(`DROP TRIGGER IF EXISTS "${t.name}"`);
  db.exec('DROP TABLE IF EXISTS esitleme_degisiklik; DROP TABLE IF EXISTS esitleme_ayar; DROP TABLE IF EXISTS esitleme_uygulama;');
}
export const gunlukKurulu = (db: Database.Database) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'esitleme_degisiklik'").get();

export function ayarOku(db: Database.Database, ad: string): string | undefined {
  return (db.prepare('SELECT deger FROM esitleme_ayar WHERE ad = ?').get(ad) as { deger: string } | undefined)?.deger;
}
export function ayarYaz(db: Database.Database, ad: string, deger: string | number) {
  db.prepare('INSERT INTO esitleme_ayar (ad, deger) VALUES (?, ?) ON CONFLICT(ad) DO UPDATE SET deger = excluded.deger').run(ad, String(deger));
}

export interface GunlukSatiri { id: number; degisiklik: Degisiklik }

/**
 * Gönderilmemiş değişiklikler (id > sonra), en çok `sinir` adet. Bir fiş ile satırları bölünmez: sınır bir fişin ortasına
 * denk gelirse o fişin satırları da pakete alınır, karşı tarafta yarım fiş görünmez.
 */
export function bekleyenler(db: Database.Database, sonra: number, sinir = 2000): GunlukSatiri[] {
  const satirlar = db.prepare('SELECT id, tablo, islem, veri FROM esitleme_degisiklik WHERE id > ? ORDER BY id LIMIT ?').all(sonra, sinir) as { id: number; tablo: string; islem: Islem; veri: string }[];
  if (satirlar.length === sinir) {
    const ek = db.prepare("SELECT id, tablo, islem, veri FROM esitleme_degisiklik WHERE id > ? ORDER BY id LIMIT 1");
    for (let son = satirlar.at(-1)!.id; ;) {
      const s = ek.get(son) as { id: number; tablo: string; islem: Islem; veri: string } | undefined;
      if (!s || s.tablo !== 'fis_satir') break;
      satirlar.push(s); son = s.id;
    }
  }
  return satirlar.map(s => ({ id: s.id, degisiklik: { t: s.tablo as Degisiklik['t'], o: s.islem, v: JSON.parse(s.veri) } }));
}
export const bekleyenSayisi = (db: Database.Database, sonra: number) => (db.prepare('SELECT count(*) n FROM esitleme_degisiklik WHERE id > ?').get(sonra) as { n: number }).n;

const deger = (tablo: string, s: string, v: unknown) => (v !== null && v !== undefined && TABLOLAR[tablo]!.buyuk.includes(s) ? BigInt(v as string) : v ?? null);

/** Gelen değişikliklerin birini uygular. Kurala aykırıysa hata fırlatır (çağıran işlemi geri alır). */
function birUygula(db: Database.Database, d: Degisiklik) {
  const tanim = TABLOLAR[d.t];
  if (!tanim) throw new DefterHatasi('BULUT', `Tanınmayan tablo: ${d.t}`);
  const v = d.v;
  if (d.t === 'kart' && (YEREL_KART_TURLERI as readonly string[]).includes(v.tur as string)) return; // cihaza özel bilgi uygulanmaz
  if (d.o === 'ekle' && d.t === 'kilitli_donem') {
    // İki cihaz aynı ayı kilitleyebilir; kilit zaten varsa sonuç aynıdır, çakışma sayılmaz.
    db.prepare('INSERT INTO kilitli_donem (donem) VALUES (?) ON CONFLICT(donem) DO NOTHING').run(v.donem as string);
  } else if (d.o === 'ekle' && d.t !== 'kart') {
    const s = tanim.sutunlar.filter(x => x in v);
    db.prepare(`INSERT INTO ${d.t} (${s.join(', ')}) VALUES (${s.map(() => '?').join(', ')})`).run(...s.map(x => deger(d.t, x, v[x])) as any[]);
  } else if (d.t === 'kart' && d.o !== 'sil') {
    db.prepare('INSERT INTO kart (tur, anahtar, veri) VALUES (?, ?, ?) ON CONFLICT(tur, anahtar) DO UPDATE SET veri = excluded.veri').run(v.tur as string, v.anahtar as string, v.veri as string);
  } else if (d.t === 'kart' && d.o === 'sil') {
    db.prepare('DELETE FROM kart WHERE tur = ? AND anahtar = ?').run(v.tur as string, v.anahtar as string);
  } else if (d.t === 'fis' && d.o === 'guncelle') {
    const r = db.prepare('UPDATE fis SET iptal_eden_fis = ? WHERE yevmiye_no = ?').run(v.iptal_eden_fis as number, v.yevmiye_no as number);
    if (r.changes !== 1) throw new DefterHatasi('CAKISMA', `#${v.yevmiye_no} fişi bu bilgisayarda yok`);
  } else if (d.t === 'seri' && d.o === 'guncelle') {
    const r = db.prepare('UPDATE seri SET son_no = ? WHERE ad = ?').run(v.son_no as number, v.ad as string);
    if (r.changes !== 1) throw new DefterHatasi('CAKISMA', `${v.ad} numara serisi bu bilgisayarda yok`);
  } else if (d.t === 'kilitli_donem' && d.o === 'sil') {
    db.prepare('DELETE FROM kilitli_donem WHERE donem = ?').run(v.donem as string);
  } else throw new DefterHatasi('BULUT', `Desteklenmeyen değişiklik: ${d.t} ${d.o}`);
}

/** Uygulama kipinde (tetikleyiciler susturulmuş) bir iş yapar. Çağıran bir işlem içinde olmalı. */
export function sessizce<T>(db: Database.Database, f: () => T): T {
  db.prepare('UPDATE esitleme_uygulama SET aktif = 1').run();
  try { return f(); } finally { db.prepare('UPDATE esitleme_uygulama SET aktif = 0').run(); }
}

/** Gelen değişiklikleri sırayla uygular. Hata olursa nedenini çakışma olarak bildirir. */
export function uygula(db: Database.Database, degisiklikler: Degisiklik[]) {
  sessizce(db, () => {
    for (const d of degisiklikler) {
      try { birUygula(db, d); }
      catch (e) {
        if (e instanceof DefterHatasi && e.kod !== 'CAKISMA') throw e;
        throw new DefterHatasi('CAKISMA', `Başka bilgisayardan gelen değişiklik bu bilgisayardaki kayıtla çakışıyor (${d.t} ${d.o} ${JSON.stringify(d.v).slice(0, 120)}): ${(e as Error).message}`);
      }
    }
  });
}

/** Anlık görüntü: eşitlenen tabloların tamamı (yerel kartlar hariç), değişiklik listesi biçiminde. */
export function goruntuAl(db: Database.Database): Degisiklik[] {
  const l: Degisiklik[] = [];
  for (const [t, tanim] of Object.entries(TABLOLAR)) {
    const sira = t === 'fis' ? 'yevmiye_no' : t === 'fis_satir' ? 'yevmiye_no, sira' : t === 'denetim' ? 'id' : 'rowid';
    const q = db.prepare(`SELECT ${tanim.sutunlar.map(s => (tanim.buyuk.includes(s) ? `CAST(${s} AS TEXT) AS ${s}` : s)).join(', ')} FROM ${t} ORDER BY ${sira}`);
    for (const r of q.all() as Record<string, unknown>[]) {
      if (t === 'kart' && (YEREL_KART_TURLERI as readonly string[]).includes(r.tur as string)) continue;
      // iptal işareti ayrı güncelleme olarak gelir: iptal eden fiş, iptal edilenden sonra yazılır (yabancı anahtar sırası).
      if (t === 'fis' && r.iptal_eden_fis !== null) { l.push({ t, o: 'ekle', v: { ...r, iptal_eden_fis: null } }); continue; }
      l.push({ t: t as Degisiklik['t'], o: 'ekle', v: r });
    }
  }
  for (const r of db.prepare('SELECT yevmiye_no, iptal_eden_fis FROM fis WHERE iptal_eden_fis IS NOT NULL ORDER BY yevmiye_no').all() as Record<string, unknown>[])
    l.push({ t: 'fis', o: 'guncelle', v: r });
  return l;
}

/** Boş veritabanına anlık görüntüyü yükler (yeni cihaz, müşavir bilgisayarı, kurtarma). */
export function goruntuYukle(db: Database.Database, g: Degisiklik[]) {
  const dolu = (db.prepare(`SELECT (SELECT count(*) FROM fis) + (SELECT count(*) FROM seri) + (SELECT count(*) FROM kart WHERE ${yerelDegil('kart')}) n`).get() as { n: number }).n;
  if (dolu) throw new DefterHatasi('BULUT', 'Buluttan geri yükleme yalnız boş bir veritabanına yapılır');
  // Seri numaraları görüntüde son değerleriyle eklenir (atlama kuralı yalnız güncellemeyi denetler).
  uygula(db, g);
}
