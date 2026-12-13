import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { jetonUret, ozet } from './sifre.ts';
import type { BulutDeposu, CihazBilgisi, CihazRolu, Gelen, Giris, GonderimSonucu, Goruntu, SariliAnahtar, YeniGelen, YeniPaket } from './depo.ts';

/**
 * Bulut deposu: PostgreSQL (hizmet: ayar.bulut). Hedef Huawei Cloud Türkiye TR-Istanbul "RDS for PostgreSQL" (yedekli,
 * şifreli disk, zamana dönük geri yükleme). Yalnız standart PostgreSQL kullanılır (sağlayıcıya özel eklenti yok); başka
 * bir Türkiye bulutuna ya da kendi sunucumuza taşınabilir. Sürüm 13 ve üstü.
 *
 * Bağlantı adresi koda yazılmaz; sunucunun ortamından (DENK_BULUT_PG) okunur, TLS ile bağlanılır.
 * Paket ve görüntü tablolarında değiştirme/silme tetikleyiciyle engellenir (yalnız ekleme).
 */
export const PG_SEMA = `
CREATE TABLE IF NOT EXISTS bulut_sema (surum integer NOT NULL);
CREATE TABLE IF NOT EXISTS bulut_firma (id uuid PRIMARY KEY, olusturma timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS bulut_cihaz (
  id uuid PRIMARY KEY,
  firma_id uuid NOT NULL REFERENCES bulut_firma(id),
  ad text NOT NULL CHECK (length(ad) BETWEEN 1 AND 200),
  rol text NOT NULL CHECK (rol IN ('sahip', 'musavir', 'cihaz', 'calisan')),
  acik_anahtar text NOT NULL,
  jeton_ozeti bytea NOT NULL UNIQUE,
  eklenme timestamptz NOT NULL,
  iptal timestamptz
);
CREATE INDEX IF NOT EXISTS bulut_cihaz_firma ON bulut_cihaz(firma_id);
CREATE TABLE IF NOT EXISTS bulut_davet (
  kod_ozeti bytea PRIMARY KEY,
  firma_id uuid NOT NULL REFERENCES bulut_firma(id),
  rol text NOT NULL CHECK (rol IN ('musavir', 'cihaz', 'calisan')),
  bitis timestamptz NOT NULL,
  kullanan uuid REFERENCES bulut_cihaz(id)
);
CREATE TABLE IF NOT EXISTS bulut_anahtar (
  firma_id uuid NOT NULL REFERENCES bulut_firma(id),
  alici text NOT NULL,
  anahtar_no integer NOT NULL CHECK (anahtar_no >= 1),
  veri bytea NOT NULL,
  PRIMARY KEY (firma_id, alici, anahtar_no)
);
CREATE TABLE IF NOT EXISTS bulut_paket (
  sira bigserial PRIMARY KEY,
  firma_id uuid NOT NULL REFERENCES bulut_firma(id),
  cihaz_id uuid NOT NULL REFERENCES bulut_cihaz(id),
  ilk_sira bigint NOT NULL,
  son_sira bigint NOT NULL CHECK (son_sira >= ilk_sira),
  anahtar_no integer NOT NULL,
  veri bytea NOT NULL,
  zaman timestamptz NOT NULL,
  UNIQUE (cihaz_id, son_sira)
);
CREATE INDEX IF NOT EXISTS bulut_paket_firma ON bulut_paket(firma_id, sira);
CREATE TABLE IF NOT EXISTS bulut_goruntu (
  firma_id uuid NOT NULL REFERENCES bulut_firma(id),
  sira bigint NOT NULL,
  anahtar_no integer NOT NULL,
  veri bytea NOT NULL,
  zaman timestamptz NOT NULL,
  PRIMARY KEY (firma_id, sira)
);
CREATE TABLE IF NOT EXISTS bulut_kurtarma (
  firma_id uuid PRIMARY KEY REFERENCES bulut_firma(id),
  vkn_ozeti text NOT NULL,
  anahtar_dosyasi text NOT NULL,
  giris_ozeti bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS bulut_kurtarma_vkn ON bulut_kurtarma(vkn_ozeti);
CREATE TABLE IF NOT EXISTS bulut_wa_numara (
  ozet text PRIMARY KEY CHECK (ozet ~ '^[0-9a-f]{64}$'),
  firma_id uuid NOT NULL REFERENCES bulut_firma(id)
);
CREATE INDEX IF NOT EXISTS bulut_wa_numara_firma ON bulut_wa_numara(firma_id);
CREATE TABLE IF NOT EXISTS bulut_wa_gelen (
  id uuid PRIMARY KEY,
  firma_id uuid NOT NULL REFERENCES bulut_firma(id),
  mesaj_id text NOT NULL UNIQUE,
  zaman timestamptz NOT NULL,
  veri bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS bulut_wa_gelen_firma ON bulut_wa_gelen(firma_id, zaman);
CREATE TABLE IF NOT EXISTS bulut_wa_zarf (
  gelen_id uuid NOT NULL REFERENCES bulut_wa_gelen(id) ON DELETE CASCADE,
  cihaz_id uuid NOT NULL REFERENCES bulut_cihaz(id),
  veri bytea NOT NULL,
  PRIMARY KEY (gelen_id, cihaz_id)
);

CREATE OR REPLACE FUNCTION bulut_degismez() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Bulut kaydı değiştirilemez ve silinemez (%)', TG_TABLE_NAME; END $$;
DROP TRIGGER IF EXISTS bulut_paket_degismez ON bulut_paket;
CREATE TRIGGER bulut_paket_degismez BEFORE UPDATE OR DELETE ON bulut_paket FOR EACH ROW EXECUTE FUNCTION bulut_degismez();
DROP TRIGGER IF EXISTS bulut_goruntu_degismez ON bulut_goruntu;
CREATE TRIGGER bulut_goruntu_degismez BEFORE UPDATE OR DELETE ON bulut_goruntu FOR EACH ROW EXECUTE FUNCTION bulut_degismez();
`;
const SURUM = 2;

export class PostgresBulut implements BulutDeposu {
  readonly havuz: pg.Pool;
  constructor(ayar: pg.PoolConfig | string) {
    this.havuz = new pg.Pool(typeof ayar === 'string' ? { connectionString: ayar } : ayar);
  }

  /** Şemayı kurar (tekrar çağrılabilir). Aynı anda iki sunucu açılırsa danışma kilidiyle sırayla kurar. */
  async kur() {
    await this.islem(async c => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext('denk-bulut-sema'))");
      await c.query(PG_SEMA);
      // Sürüm 2: bulut çalışanı rolü (eski kurulumlarda kısıt yenilenir).
      await c.query(`ALTER TABLE bulut_cihaz DROP CONSTRAINT IF EXISTS bulut_cihaz_rol_check;
        ALTER TABLE bulut_cihaz ADD CONSTRAINT bulut_cihaz_rol_check CHECK (rol IN ('sahip', 'musavir', 'cihaz', 'calisan'));
        ALTER TABLE bulut_davet DROP CONSTRAINT IF EXISTS bulut_davet_rol_check;
        ALTER TABLE bulut_davet ADD CONSTRAINT bulut_davet_rol_check CHECK (rol IN ('musavir', 'cihaz', 'calisan'));`);
      const r = await c.query('SELECT surum FROM bulut_sema');
      if (!r.rowCount) await c.query('INSERT INTO bulut_sema (surum) VALUES ($1)', [SURUM]);
      else if (r.rows[0].surum > SURUM) throw new Error(`Bulut veritabanı daha yeni bir sürümle kurulmuş (${r.rows[0].surum})`);
      else if (r.rows[0].surum < SURUM) await c.query('UPDATE bulut_sema SET surum = $1', [SURUM]);
    });
  }
  async kapat() { await this.havuz.end(); }

  private async islem<T>(f: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await this.havuz.connect();
    try {
      await c.query('BEGIN');
      const r = await f(c);
      await c.query('COMMIT');
      return r;
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
    finally { c.release(); }
  }

  private async yeniCihaz(c: pg.ClientBase, firmaId: string, rol: CihazRolu, b: CihazBilgisi, zaman: Date): Promise<Giris> {
    const id = randomUUID(), jeton = jetonUret();
    await c.query('INSERT INTO bulut_cihaz (id, firma_id, ad, rol, acik_anahtar, jeton_ozeti, eklenme) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, firmaId, b.ad, rol, b.acikAnahtar, ozet(jeton), zaman]);
    return { firmaId, cihazId: id, jeton };
  }

  firmaOlustur(b: CihazBilgisi, zaman: Date) {
    return this.islem(async c => {
      const id = randomUUID();
      await c.query('INSERT INTO bulut_firma (id, olusturma) VALUES ($1, $2)', [id, zaman]);
      return this.yeniCihaz(c, id, 'sahip', b, zaman);
    });
  }
  async kimlik(jeton: string) {
    const r = await this.havuz.query('SELECT id, firma_id, rol FROM bulut_cihaz WHERE jeton_ozeti = $1 AND iptal IS NULL', [ozet(jeton)]);
    return r.rowCount ? { firmaId: r.rows[0].firma_id as string, cihazId: r.rows[0].id as string, rol: r.rows[0].rol as CihazRolu } : undefined;
  }
  async davetOlustur(firmaId: string, rol: Exclude<CihazRolu, 'sahip'>, bitis: Date) {
    const kod = jetonUret().slice(0, 16);
    await this.havuz.query('INSERT INTO bulut_davet (kod_ozeti, firma_id, rol, bitis) VALUES ($1, $2, $3, $4)', [ozet(kod), firmaId, rol, bitis]);
    return kod;
  }
  davetKullan(kod: string, b: CihazBilgisi, zaman: Date) {
    return this.islem(async c => {
      const r = await c.query('SELECT firma_id, rol FROM bulut_davet WHERE kod_ozeti = $1 AND kullanan IS NULL AND bitis >= $2 FOR UPDATE', [ozet(kod), zaman]);
      if (!r.rowCount) return undefined;
      const g = await this.yeniCihaz(c, r.rows[0].firma_id, r.rows[0].rol, b, zaman);
      await c.query('UPDATE bulut_davet SET kullanan = $1 WHERE kod_ozeti = $2', [g.cihazId, ozet(kod)]);
      return g;
    });
  }
  async cihazlar(firmaId: string) {
    const r = await this.havuz.query('SELECT id, firma_id, ad, rol, acik_anahtar, eklenme, iptal FROM bulut_cihaz WHERE firma_id = $1 ORDER BY eklenme, id', [firmaId]);
    return r.rows.map(x => ({ id: x.id, firmaId: x.firma_id, ad: x.ad, rol: x.rol, acikAnahtar: x.acik_anahtar, eklenme: (x.eklenme as Date).toISOString(), ...(x.iptal ? { iptal: (x.iptal as Date).toISOString() } : {}) }));
  }
  async cihazIptal(firmaId: string, cihazId: string, zaman: Date) {
    const r = await this.havuz.query('UPDATE bulut_cihaz SET iptal = $3 WHERE id = $2 AND firma_id = $1 AND iptal IS NULL', [firmaId, cihazId, zaman]);
    return r.rowCount === 1;
  }
  async anahtarBirak(firmaId: string, alici: string, a: SariliAnahtar) {
    await this.havuz.query(`INSERT INTO bulut_anahtar (firma_id, alici, anahtar_no, veri) VALUES ($1, $2, $3, $4)
      ON CONFLICT (firma_id, alici, anahtar_no) DO UPDATE SET veri = excluded.veri`, [firmaId, alici, a.anahtarNo, a.veri]);
  }
  async anahtarlar(firmaId: string, alici: string) {
    const r = await this.havuz.query('SELECT anahtar_no, veri FROM bulut_anahtar WHERE firma_id = $1 AND alici = $2 ORDER BY anahtar_no', [firmaId, alici]);
    return r.rows.map(x => ({ anahtarNo: x.anahtar_no as number, veri: x.veri as Buffer }));
  }
  paketEkle(firmaId: string, cihazId: string, sonGorulen: number, p: YeniPaket, zaman: Date): Promise<GonderimSonucu> {
    return this.islem(async c => {
      // Firma başına sıra: aynı firmaya yazan işlemler birbirini bekler, paketler kesin bir sırayla eklenir.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [firmaId]);
      const t = await c.query('SELECT coalesce(max(son_sira), 0)::bigint AS s FROM bulut_paket WHERE cihaz_id = $1', [cihazId]);
      const sonCihazSira = Number(t.rows[0].s);
      if (p.ilkSira <= sonCihazSira) return { durum: 'tekrar', sonCihazSira } as const;
      const g = await c.query('SELECT 1 FROM bulut_paket WHERE firma_id = $1 AND sira > $2 AND cihaz_id <> $3 LIMIT 1', [firmaId, sonGorulen, cihazId]);
      if (g.rowCount) return { durum: 'geride' } as const;
      const r = await c.query('INSERT INTO bulut_paket (firma_id, cihaz_id, ilk_sira, son_sira, anahtar_no, veri, zaman) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING sira',
        [firmaId, cihazId, p.ilkSira, p.sonSira, p.anahtarNo, p.veri, zaman]);
      return { durum: 'tamam', sira: Number(r.rows[0].sira) } as const;
    });
  }
  async paketler(firmaId: string, sonra: number, sinir: number) {
    const r = await this.havuz.query('SELECT sira, cihaz_id, ilk_sira, son_sira, anahtar_no, veri, zaman FROM bulut_paket WHERE firma_id = $1 AND sira > $2 ORDER BY sira LIMIT $3', [firmaId, sonra, sinir]);
    return r.rows.map(x => ({ sira: Number(x.sira), cihazId: x.cihaz_id, ilkSira: Number(x.ilk_sira), sonSira: Number(x.son_sira), anahtarNo: x.anahtar_no, veri: x.veri as Buffer, zaman: (x.zaman as Date).toISOString() }));
  }
  async goruntuYaz(firmaId: string, g: Goruntu) {
    await this.havuz.query('INSERT INTO bulut_goruntu (firma_id, sira, anahtar_no, veri, zaman) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING', [firmaId, g.sira, g.anahtarNo, g.veri, g.zaman]);
  }
  async sonGoruntu(firmaId: string) {
    const r = await this.havuz.query('SELECT sira, anahtar_no, veri, zaman FROM bulut_goruntu WHERE firma_id = $1 ORDER BY sira DESC LIMIT 1', [firmaId]);
    return r.rowCount ? { sira: Number(r.rows[0].sira), anahtarNo: r.rows[0].anahtar_no, veri: r.rows[0].veri as Buffer, zaman: (r.rows[0].zaman as Date).toISOString() } : undefined;
  }
  async kurtarmaYaz(firmaId: string, vknOzeti: string, anahtarDosyasi: string, girisAnahtari: Buffer) {
    await this.havuz.query(`INSERT INTO bulut_kurtarma (firma_id, vkn_ozeti, anahtar_dosyasi, giris_ozeti) VALUES ($1, $2, $3, $4)
      ON CONFLICT (firma_id) DO UPDATE SET vkn_ozeti = excluded.vkn_ozeti, anahtar_dosyasi = excluded.anahtar_dosyasi, giris_ozeti = excluded.giris_ozeti`,
      [firmaId, vknOzeti, anahtarDosyasi, ozet(girisAnahtari)]);
  }
  async kurtarmaAra(vknOzeti: string) {
    const r = await this.havuz.query('SELECT firma_id, anahtar_dosyasi FROM bulut_kurtarma WHERE vkn_ozeti = $1', [vknOzeti]);
    return r.rows.map(x => ({ firmaId: x.firma_id as string, anahtarDosyasi: x.anahtar_dosyasi as string }));
  }
  kurtarmaGiris(firmaId: string, girisAnahtari: Buffer, b: CihazBilgisi, zaman: Date) {
    return this.islem(async c => {
      const r = await c.query('SELECT 1 FROM bulut_kurtarma WHERE firma_id = $1 AND giris_ozeti = $2', [firmaId, ozet(girisAnahtari)]);
      return r.rowCount ? this.yeniCihaz(c, firmaId, 'sahip', b, zaman) : undefined;
    });
  }
  waNumaraYaz(firmaId: string, ozetler: readonly string[]) {
    return this.islem(async c => {
      const r = await c.query('SELECT ozet FROM bulut_wa_numara WHERE ozet = ANY($1) AND firma_id <> $2', [ozetler, firmaId]);
      const cakisan = r.rows.map(x => x.ozet as string);
      await c.query('DELETE FROM bulut_wa_numara WHERE firma_id = $1', [firmaId]);
      for (const o of ozetler) if (!cakisan.includes(o)) await c.query('INSERT INTO bulut_wa_numara (ozet, firma_id) VALUES ($1, $2) ON CONFLICT (ozet) DO NOTHING', [o, firmaId]);
      return { cakisan };
    });
  }
  async waFirma(ozet: string) {
    const r = await this.havuz.query('SELECT firma_id FROM bulut_wa_numara WHERE ozet = $1', [ozet]);
    return r.rowCount ? r.rows[0].firma_id as string : undefined;
  }
  gelenEkle(firmaId: string, g: YeniGelen) {
    return this.islem(async c => {
      const id = randomUUID();
      const r = await c.query('INSERT INTO bulut_wa_gelen (id, firma_id, mesaj_id, zaman, veri) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (mesaj_id) DO NOTHING', [id, firmaId, g.mesajId, g.zaman, g.veri]);
      if (!r.rowCount) return false;
      for (const z of g.zarflar) await c.query('INSERT INTO bulut_wa_zarf (gelen_id, cihaz_id, veri) VALUES ($1, $2, $3)', [id, z.cihazId, z.veri]);
      return true;
    });
  }
  async gelenler(firmaId: string, cihazId: string, sinir: number): Promise<Gelen[]> {
    const r = await this.havuz.query('SELECT g.id, g.zaman, g.veri, z.veri AS zarf FROM bulut_wa_gelen g JOIN bulut_wa_zarf z ON z.gelen_id = g.id AND z.cihaz_id = $2 WHERE g.firma_id = $1 ORDER BY g.zaman, g.id LIMIT $3', [firmaId, cihazId, sinir]);
    return r.rows.map(x => ({ id: x.id, zaman: new Date(x.zaman).toISOString(), veri: x.veri, zarf: x.zarf }));
  }
  async gelenSil(firmaId: string, id: string) {
    const r = await this.havuz.query('DELETE FROM bulut_wa_gelen WHERE id = $1 AND firma_id = $2', [id, firmaId]);
    return !!r.rowCount;
  }
}
