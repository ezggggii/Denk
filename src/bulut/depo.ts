import { randomUUID, timingSafeEqual } from 'node:crypto';
import { jetonUret, ozet } from './sifre.ts';

/**
 * Bulut sunucusunun saklama katmanı (hizmet: ayar.bulut). Üretimde Huawei Cloud Türkiye (İstanbul) yönetilen PostgreSQL
 * (postgres.ts); testlerde bellek. Sunucu yalnız şifreli paketleri, sıralarını ve cihaz bilgisini tutar; muhasebe verisini
 * açamaz (sifre.ts).
 *
 * Kurallar:
 *  - Paketler yalnız eklenir; değiştirilemez, silinemez (defterin değişmezliği bulutta da sürer).
 *  - Aynı firmaya iki cihaz aynı anda yazarsa ikincisi "geride" yanıtı alır: önce diğerinin değişikliklerini alıp uygular,
 *    sonra tekrar gönderir (iyimser eşzamanlılık). Böylece paketler her cihazda aynı sırayla uygulanır.
 *  - Bir cihaz aynı paketi iki kez gönderirse (bağlantı kopması) ikinci gönderim "tekrar" yanıtı alır, çift kayıt olmaz.
 *  - Erişim jetonu, davet kodu ve kurtarma girişi sunucuda yalnız SHA-256 özetiyle tutulur.
 */
/** calisan: Denk'in bulut çalışanı (bilgisayar kapalıyken gece işleri; src/bulut/calisan.ts). */
export type CihazRolu = 'sahip' | 'musavir' | 'cihaz' | 'calisan';
export interface CihazBilgisi { ad: string; acikAnahtar: string }
export interface Cihaz { id: string; firmaId: string; ad: string; rol: CihazRolu; acikAnahtar: string; eklenme: string; iptal?: string }
export interface Kimlik { firmaId: string; cihazId: string; rol: CihazRolu }
export interface Giris { firmaId: string; cihazId: string; jeton: string }
export interface YeniPaket { ilkSira: number; sonSira: number; anahtarNo: number; veri: Buffer }
export interface Paket extends YeniPaket { sira: number; cihazId: string; zaman: string }
export type GonderimSonucu = { durum: 'tamam'; sira: number } | { durum: 'geride' } | { durum: 'tekrar'; sonCihazSira: number };
export interface Goruntu { sira: number; anahtarNo: number; veri: Buffer; zaman: string }
export interface SariliAnahtar { anahtarNo: number; veri: Buffer }
/** Kurtarma kaydının alıcı adı (sarılı anahtar tablosunda cihaz yerine) */
export const KURTARMA_ALICI = 'kurtarma';
/** WhatsApp gelen kutusu kaydı: belge rastgele bir içerik anahtarıyla şifreli; anahtar her cihazın açık anahtarına ayrı sarılı. */
export interface YeniGelen { mesajId: string; zaman: string; veri: Buffer; zarflar: { cihazId: string; veri: Buffer }[] }
export interface Gelen { id: string; zaman: string; veri: Buffer; zarf: Buffer }

export interface BulutDeposu {
  firmaOlustur(c: CihazBilgisi, zaman: Date): Promise<Giris>;
  kimlik(jeton: string): Promise<Kimlik | undefined>;
  davetOlustur(firmaId: string, rol: Exclude<CihazRolu, 'sahip'>, bitis: Date): Promise<string>;
  davetKullan(kod: string, c: CihazBilgisi, zaman: Date): Promise<Giris | undefined>;
  cihazlar(firmaId: string): Promise<Cihaz[]>;
  cihazIptal(firmaId: string, cihazId: string, zaman: Date): Promise<boolean>;
  anahtarBirak(firmaId: string, alici: string, a: SariliAnahtar): Promise<void>;
  anahtarlar(firmaId: string, alici: string): Promise<SariliAnahtar[]>;
  paketEkle(firmaId: string, cihazId: string, sonGorulen: number, p: YeniPaket, zaman: Date): Promise<GonderimSonucu>;
  paketler(firmaId: string, sonra: number, sinir: number): Promise<Paket[]>;
  goruntuYaz(firmaId: string, g: Goruntu): Promise<void>;
  sonGoruntu(firmaId: string): Promise<Goruntu | undefined>;
  kurtarmaYaz(firmaId: string, vknOzeti: string, anahtarDosyasi: string, girisAnahtari: Buffer): Promise<void>;
  kurtarmaAra(vknOzeti: string): Promise<{ firmaId: string; anahtarDosyasi: string }[]>;
  kurtarmaGiris(firmaId: string, girisAnahtari: Buffer, c: CihazBilgisi, zaman: Date): Promise<Giris | undefined>;
  /** Firmanın belge gönderebilecek WhatsApp numaralarını (özet) değiştirir; başka firmanın numarası alınmaz, cakisan'da döner. */
  waNumaraYaz(firmaId: string, ozetler: readonly string[]): Promise<{ cakisan: string[] }>;
  waFirma(ozet: string): Promise<string | undefined>;
  /** Aynı mesaj ikinci kez gelirse (Meta yeniden dener) eklenmez, false döner. */
  gelenEkle(firmaId: string, g: YeniGelen): Promise<boolean>;
  gelenler(firmaId: string, cihazId: string, sinir: number): Promise<Gelen[]>;
  gelenSil(firmaId: string, id: string): Promise<boolean>;
  kapat?(): Promise<void>;
}

export const esitMi = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** Bellekte çalışan bulut deposu (testler ve yerel deneme). */
export class BellekBulut implements BulutDeposu {
  private cihaz = new Map<string, Cihaz & { jetonOzeti: string }>();
  private davet = new Map<string, { firmaId: string; rol: CihazRolu; bitis: number; kullanildi: boolean }>();
  private anahtar = new Map<string, SariliAnahtar[]>();
  private paket: (Paket & { firmaId: string })[] = [];
  private goruntu = new Map<string, Goruntu>();
  private kurtarma = new Map<string, { vknOzeti: string; anahtarDosyasi: string; giris: Buffer }>();
  private waNumara = new Map<string, string>();
  private gelen: (YeniGelen & { id: string; firmaId: string })[] = [];

  private yeniCihaz(firmaId: string, rol: CihazRolu, c: CihazBilgisi, zaman: Date): Giris {
    const id = randomUUID(), jeton = jetonUret();
    this.cihaz.set(id, { id, firmaId, ad: c.ad, rol, acikAnahtar: c.acikAnahtar, eklenme: zaman.toISOString(), jetonOzeti: ozet(jeton).toString('hex') });
    return { firmaId, cihazId: id, jeton };
  }
  async firmaOlustur(c: CihazBilgisi, zaman: Date) { return this.yeniCihaz(randomUUID(), 'sahip', c, zaman); }
  async kimlik(jeton: string) {
    const o = ozet(jeton).toString('hex');
    const c = [...this.cihaz.values()].find(x => x.jetonOzeti === o && !x.iptal);
    return c ? { firmaId: c.firmaId, cihazId: c.id, rol: c.rol } : undefined;
  }
  async davetOlustur(firmaId: string, rol: Exclude<CihazRolu, 'sahip'>, bitis: Date) {
    const kod = jetonUret().slice(0, 16);
    this.davet.set(ozet(kod).toString('hex'), { firmaId, rol, bitis: bitis.getTime(), kullanildi: false });
    return kod;
  }
  async davetKullan(kod: string, c: CihazBilgisi, zaman: Date) {
    const d = this.davet.get(ozet(kod).toString('hex'));
    if (!d || d.kullanildi || d.bitis < zaman.getTime()) return undefined;
    d.kullanildi = true;
    return this.yeniCihaz(d.firmaId, d.rol, c, zaman);
  }
  async cihazlar(firmaId: string) {
    return [...this.cihaz.values()].filter(c => c.firmaId === firmaId).map(({ jetonOzeti: _, ...c }) => c);
  }
  async cihazIptal(firmaId: string, cihazId: string, zaman: Date) {
    const c = this.cihaz.get(cihazId);
    if (!c || c.firmaId !== firmaId || c.iptal) return false;
    c.iptal = zaman.toISOString();
    return true;
  }
  async anahtarBirak(firmaId: string, alici: string, a: SariliAnahtar) {
    const k = `${firmaId}/${alici}`, l = (this.anahtar.get(k) ?? []).filter(x => x.anahtarNo !== a.anahtarNo);
    this.anahtar.set(k, [...l, a].sort((x, y) => x.anahtarNo - y.anahtarNo));
  }
  async anahtarlar(firmaId: string, alici: string) { return this.anahtar.get(`${firmaId}/${alici}`) ?? []; }
  async paketEkle(firmaId: string, cihazId: string, sonGorulen: number, p: YeniPaket, zaman: Date): Promise<GonderimSonucu> {
    const benim = this.paket.filter(x => x.cihazId === cihazId);
    const sonCihazSira = benim.length ? Math.max(...benim.map(x => x.sonSira)) : 0;
    if (p.ilkSira <= sonCihazSira) return { durum: 'tekrar', sonCihazSira };
    if (this.paket.some(x => x.firmaId === firmaId && x.sira > sonGorulen && x.cihazId !== cihazId)) return { durum: 'geride' };
    const sira = this.paket.length + 1;
    this.paket.push({ ...p, sira, cihazId, firmaId, zaman: zaman.toISOString() });
    return { durum: 'tamam', sira };
  }
  async paketler(firmaId: string, sonra: number, sinir: number) {
    return this.paket.filter(x => x.firmaId === firmaId && x.sira > sonra).slice(0, sinir).map(({ firmaId: _, ...p }) => p);
  }
  async goruntuYaz(firmaId: string, g: Goruntu) { const e = this.goruntu.get(firmaId); if (!e || g.sira > e.sira) this.goruntu.set(firmaId, g); }
  async sonGoruntu(firmaId: string) { return this.goruntu.get(firmaId); }
  async kurtarmaYaz(firmaId: string, vknOzeti: string, anahtarDosyasi: string, girisAnahtari: Buffer) {
    this.kurtarma.set(firmaId, { vknOzeti, anahtarDosyasi, giris: ozet(girisAnahtari) });
  }
  async kurtarmaAra(vknOzeti: string) {
    return [...this.kurtarma.entries()].filter(([, k]) => k.vknOzeti === vknOzeti).map(([firmaId, k]) => ({ firmaId, anahtarDosyasi: k.anahtarDosyasi }));
  }
  async kurtarmaGiris(firmaId: string, girisAnahtari: Buffer, c: CihazBilgisi, zaman: Date) {
    const k = this.kurtarma.get(firmaId);
    if (!k || !esitMi(k.giris, ozet(girisAnahtari))) return undefined;
    return this.yeniCihaz(firmaId, 'sahip', c, zaman);
  }
  async waNumaraYaz(firmaId: string, ozetler: readonly string[]) {
    const cakisan = ozetler.filter(o => this.waNumara.has(o) && this.waNumara.get(o) !== firmaId);
    for (const [o, f] of [...this.waNumara]) if (f === firmaId) this.waNumara.delete(o);
    for (const o of ozetler) if (!cakisan.includes(o)) this.waNumara.set(o, firmaId);
    return { cakisan };
  }
  async waFirma(ozet: string) { return this.waNumara.get(ozet); }
  async gelenEkle(firmaId: string, g: YeniGelen) {
    if (this.gelen.some(x => x.mesajId === g.mesajId)) return false;
    this.gelen.push({ ...g, id: randomUUID(), firmaId });
    return true;
  }
  async gelenler(firmaId: string, cihazId: string, sinir: number) {
    return this.gelen.filter(x => x.firmaId === firmaId).flatMap(x => { const z = x.zarflar.find(y => y.cihazId === cihazId); return z ? [{ id: x.id, zaman: x.zaman, veri: x.veri, zarf: z.veri }] : []; }).slice(0, sinir);
  }
  async gelenSil(firmaId: string, id: string) {
    const i = this.gelen.findIndex(x => x.id === id && x.firmaId === firmaId);
    if (i < 0) return false;
    this.gelen.splice(i, 1);
    return true;
  }
}
