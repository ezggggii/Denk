import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { vergiKimligi } from '../kartlar/kimlik.ts';
import { csvOku } from '../banka/hareket.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { kuyruk } from '../belge/kuyruk.ts';
import { kdvBeyani } from '../vergi/kdv.ts';
import { dijitalDenetim } from '../rapor/denetim.ts';
import { acikTalepler } from './talep.ts';

/**
 * Müşavir paneli (hizmet: musavir.panel). Mali müşavir ofisinin kendi veritabanı vardır (ofis deposu): mükellef listesi,
 * ofis çalışanları ve atamalar. Her mükellefin muhasebesi ayrı veritabanı dosyasındadır; panel onları açıp okur, birleştirmez.
 * Böylece bir mükellefin verisi diğerine karışmaz ve mükellef kendi dosyasını ofisten bağımsız taşıyabilir (KVKK, veri sahipliği).
 *
 * Kurallar: mükellef sayısı sınırsız; ofis çalışanı yalnız kendisine atanan mükellefi görür; mükellef bilgisi TÜRMOB KPS / GİB
 * sorgusuyla güncellenebilir (bağlantı arayüzü; erişim izni gerektirir).
 */
export interface Mukellef { vkn: string; unvan: string; dosya: string; atananlar: string[]; eklenme: string; pasif: boolean; not?: string }
export interface OfisCalisani { id: string; ad: string; rol: 'mali-musavir' | 'musavir-calisani' }

const MUK = 'ofis-mukellef', CAL = 'ofis-calisan';
export const mukellefler = (ofis: TamDepo) => ofis.kartlar<Mukellef>(MUK).filter(m => !m.pasif);
export const ofisCalisanlari = (ofis: TamDepo) => ofis.kartlar<OfisCalisani>(CAL);

const yetkili = (kim: Kullanici) => { if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Ofis ayarlarını mali müşavir yapar'); };

export function mukellefEkle(ofis: TamDepo, g: { vkn: string; unvan: string; dosya: string }, kim: Kullanici, zaman = new Date()): Mukellef {
  yetkili(kim);
  const vkn = g.vkn.replace(/\s/g, '');
  if (!vergiKimligi(vkn)) throw new DefterHatasi('VKN', `Vergi numarası geçersiz: ${g.vkn}`);
  const eski = ofis.kart<Mukellef>(MUK, vkn);
  if (eski && !eski.pasif) throw new DefterHatasi('MUKERRER', `${vkn} zaten kayıtlı`);
  if (eski) {
    // Bırakılan (pasif) mükellef yeniden eklenir: kayıt geri açılır, atamalar korunur, bırakma notu düşer.
    const { not: _not, ...kalan } = eski;
    const m: Mukellef = { ...kalan, pasif: false, ...(g.unvan.trim() ? { unvan: g.unvan.trim() } : {}), ...(g.dosya.trim() ? { dosya: g.dosya.trim() } : {}) };
    ofis.kartYaz(MUK, vkn, m);
    return m;
  }
  if (!g.unvan.trim()) throw new DefterHatasi('UNVAN', 'Unvan boş olamaz');
  const m: Mukellef = { vkn, unvan: g.unvan.trim(), dosya: g.dosya, atananlar: [], eklenme: zaman.toISOString(), pasif: false };
  ofis.kartYaz(MUK, vkn, m);
  return m;
}

/** Excel'den (CSV) toplu mükellef ekler: sütunlar "Vergi No;Unvan;Dosya". Hatalı satırlar atlanır ve raporlanır. */
export function mukellefleriIceAl(ofis: TamDepo, metin: string, kim: Kullanici): { eklenen: number; hatalar: { satir: number; hata: string }[] } {
  yetkili(kim);
  const [, ...satirlar] = csvOku(metin);
  const hatalar: { satir: number; hata: string }[] = [];
  let eklenen = 0;
  satirlar.forEach((s, i) => {
    try { mukellefEkle(ofis, { vkn: s[0] ?? '', unvan: s[1] ?? '', dosya: s[2] || `${(s[0] ?? '').trim()}.denk` }, kim); eklenen++; }
    catch (e) { hatalar.push({ satir: i + 2, hata: (e as Error).message }); }
  });
  return { eklenen, hatalar };
}

export function calisanEkle(ofis: TamDepo, c: OfisCalisani, kim: Kullanici) { yetkili(kim); ofis.kartYaz(CAL, c.id, c); }

export function calisanAta(ofis: TamDepo, vkn: string, calisanId: string, kim: Kullanici) {
  yetkili(kim);
  const m = ofis.kart<Mukellef>(MUK, vkn);
  if (!m) throw new DefterHatasi('BULUNAMADI', `Mükellef yok: ${vkn}`);
  if (!ofis.kart(CAL, calisanId)) throw new DefterHatasi('BULUNAMADI', `Çalışan yok: ${calisanId}`);
  if (!m.atananlar.includes(calisanId)) ofis.kartYaz(MUK, vkn, { ...m, atananlar: [...m.atananlar, calisanId] });
}

/** Kullanıcının görebileceği mükellefler: mali müşavir hepsini, ofis çalışanı yalnız atananları. */
export function gorulebilirMukellefler(ofis: TamDepo, kim: Kullanici): Mukellef[] {
  if (kim.rol === 'mali-musavir') return mukellefler(ofis);
  return mukellefler(ofis).filter(m => m.atananlar.includes(kim.id));
}

export function mukellefPasifle(ofis: TamDepo, vkn: string, kim: Kullanici, not: string) {
  yetkili(kim);
  const m = ofis.kart<Mukellef>(MUK, vkn);
  if (!m) throw new DefterHatasi('BULUNAMADI', `Mükellef yok: ${vkn}`);
  ofis.kartYaz(MUK, vkn, { ...m, pasif: true, not });
}

export interface AyDurumu {
  donem: string; fisSayisi: number; kilitli: boolean; kdvMahsup: boolean; odenecekKdv: Kurus;
  durum: 'bos' | 'devam' | 'kapandi';
}
export interface MukellefDurumu { vkn: string; unvan: string; aylar: AyDurumu[]; onayBekleyen: number; okunamayan: number; acikTalep: number; kritikBulgu: number; hata?: string }

/**
 * Dönem kontrol tablosu: mükellef × ay. `ac` mükellef dosyasını açan işlevdir (masaüstünde SqliteDepo; testte bellek).
 * Açılamayan dosya tabloyu durdurmaz, satırda hata olarak görünür.
 */
export function donemKontrol(ofis: TamDepo, kim: Kullanici, yil: number, bugun: string, ac: (m: Mukellef) => TamDepo): MukellefDurumu[] {
  return gorulebilirMukellefler(ofis, kim).map(m => {
    try {
      const d = ac(m);
      const f = firmaOku(d);
      if (f && f.vergiNo !== m.vkn) throw new Error(`Dosyadaki firma (${f.vergiNo}) bu mükellef değil`);
      const fisler = d.fisler();
      const kilit = d.kilitliDonemler();
      const aylar: AyDurumu[] = Array.from({ length: 12 }, (_, i) => {
        const donem = `${yil}-${String(i + 1).padStart(2, '0')}`;
        const fisSayisi = fisler.filter(x => x.tarih.startsWith(donem)).length;
        const kdvMahsup = fisler.some(x => x.kaynakBelge === `KDV-MAHSUP-${donem}` && !x.iptalEdenFis);
        const kilitli = kilit.has(donem);
        let odenecekKdv = 0n;
        if (fisSayisi && f) { try { odenecekKdv = kdvBeyani(d, donem).odenecek; } catch { /* yok */ } }
        return { donem, fisSayisi, kilitli, kdvMahsup, odenecekKdv, durum: kilitli ? 'kapandi' : fisSayisi ? 'devam' : 'bos' };
      });
      return {
        vkn: m.vkn, unvan: m.unvan, aylar, onayBekleyen: kuyruk(d, 'okundu').length, okunamayan: kuyruk(d, 'okunamadi').length,
        acikTalep: acikTalepler(d).length, kritikBulgu: dijitalDenetim(d, bugun).filter(b => b.seviye === 'kritik').length,
      };
    } catch (e) {
      return { vkn: m.vkn, unvan: m.unvan, aylar: [], onayBekleyen: 0, okunamayan: 0, acikTalep: 0, kritikBulgu: 0, hata: (e as Error).message };
    }
  });
}

/** Mükellef bilgisi sorgu bağlantısı (TÜRMOB KPS, GİB mükellef sorgu). Gerçek bağlayıcı erişim izni alınınca yazılacak. */
export interface MukellefSorgu { sorgula(vkn: string): Promise<{ unvan: string; vergiDairesi: string; adres?: string; nace?: string } | undefined> }

/**
 * Motorun ofis kipinde kullandığı bağlantı. `depo` ofis veritabanı, `ac` mükellef defterini açar. Gerçek ofiste
 * (MukellefDosyalari) defterler bulut eşitlemesiyle gelir; deneme ofisinde yalnız depo ve ac vardır.
 */
export interface OfisBaglantisi {
  readonly depo: TamDepo;
  ac: (m: Mukellef) => TamDepo;
  davetleBagla?: (g: { vkn: string; unvan?: string; adres: string; kod: string; cihazAdi: string }, kim: Kullanici, zaman?: Date) => Promise<unknown>;
  durumlar?: (kim: Kullanici) => Record<string, unknown>;
  esitle?: (vkn: string, kim: Kullanici) => Promise<unknown>;
  degisti?: (vkn: string) => void;
  birakildi?: (vkn: string) => void;
  /** Mükellefe özel anahtar zinciri (mükellefin entegratör anahtarı ofisin bilgisayarında bu adlarla durur) */
  kasa?: (vkn: string) => { oku(ad: string): Promise<string | undefined>; yaz(ad: string, deger: string): Promise<boolean> };
  /** Dosyaları açıp eşitlemeyi başlatır (açılışta ve ofis veritabanının kilidi açılınca) */
  baslat?: () => Promise<void>;
}

/** Defterin bu mükellefe ait olduğunu doğrulayıp döndürür (deftere geçişte). */
export function mukellefDefteri(o: OfisBaglantisi, m: Mukellef): TamDepo {
  const d = o.ac(m);
  const f = firmaOku(d);
  if (!f) throw new DefterHatasi('BULUT', 'Mükellefin defteri henüz gelmedi: mükellef, Ayarlar > Bulut\'ta bu bilgisayarı parmak iziyle onaylamalı');
  if (f.vergiNo !== m.vkn) throw new DefterHatasi('BULUT', `Dosyadaki firma (${f.vergiNo}) bu mükellef değil`);
  return d;
}

/**
 * Veritabanının kipi: "isletme" (kendi defteri) ya da "ofis" (mali müşavir ofisi: mükellef listesi, çalışanlar; defter
 * tutulmaz, mükellef defterleri ayrı dosyalarda). Masaüstünde ilk kurulumda seçilir ve sonradan değişmez.
 */
export type IsletmeKipi = 'isletme' | 'ofis';
export const isletmeKipi = (d: TamDepo): IsletmeKipi => d.kart<{ kip: IsletmeKipi }>('ofis-ayar', 'kip')?.kip ?? 'isletme';
export function isletmeKipiYaz(d: TamDepo, kip: IsletmeKipi, kim: Kullanici, zaman = new Date()) {
  if (d.kart('ofis-ayar', 'kip')) throw new DefterHatasi('KIP', 'Kip ilk kurulumda seçilir, sonradan değişmez');
  d.kartYaz('ofis-ayar', 'kip', { kip, zaman: zaman.toISOString(), kim: kim.id });
  d.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'kurulum kipi', ayrinti: kip });
}
