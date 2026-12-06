import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { DefterHatasi } from '../cekirdek/defter.ts';

/**
 * Veritabanı anahtarı ve kurtarma anahtarı (hizmet: ayar.guvenlik; KVKK 12 veri güvenliği).
 *
 * İki katman:
 *  1. Veri anahtarı: 32 rastgele bayt; veritabanını (SQLCipher 4, AES-256) şifreler. Program bu anahtarı bilgisayarın
 *     güvenli kasasında tutar (Windows Kimlik Bilgisi Yöneticisi, macOS Anahtar Zinciri, Linux Secret Service); masaüstü
 *     kabuğu (Tauri) anahtarı kasadan alıp motora özel kanaldan (girdi akışı) verir. Anahtar diske düz yazılmaz,
 *     komut satırında ya da ortam değişkeninde taşınmaz.
 *  2. Kurtarma anahtarı: ilk kurulumda bir kez gösterilen 24 karakterlik kod (120 bit). Veri anahtarı bu kodla sarılıp
 *     (scrypt + AES-256-GCM) veritabanının yanındaki ".anahtar" dosyasına yazılır. Bilgisayar değişir, kasa silinir ya da
 *     yedek başka bilgisayarda açılırsa veri bu kodla açılır. Kod kaybolur ve kasa da yoksa veri kurtarılamaz; bu yüzden
 *     kurulum, kod yazılıp onaylanmadan bitmiş sayılmaz ve işletme sahibi kodu istediği an yenileyebilir.
 */
export interface AnahtarDosyasi {
  surum: 1;
  sifre: 'sqlcipher4';
  /** Veri anahtarının SHA-256 özetinin ilk 16 hanesi: doğru anahtarın açıldığını kontrol için (anahtarı ele vermez) */
  parmakIzi: string;
  kurtarma: { kdf: 'scrypt'; N: number; r: number; p: number; tuz: string; iv: string; etiket: string; sarili: string };
  olusturma: string;
}

const ALFABE = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: I, L, O, U yok, karışmaz
const SCRYPT = { N: 1 << 15, r: 8, p: 1 };

export const veriAnahtariUret = () => randomBytes(32);
export const parmakIzi = (anahtar: Buffer) => createHash('sha256').update(anahtar).digest('hex').slice(0, 16);
export const anahtarDosyasiYolu = (veritabani: string) => `${veritabani}.anahtar`;

/** "7K2M-..." biçiminde 24 karakter (6 grup), 120 bit rastgelelik. */
export function kurtarmaAnahtariUret(): string {
  const b = randomBytes(15);
  let bit = 0, deger = 0, s = '';
  for (const x of b) { deger = (deger << 8) | x; bit += 8; while (bit >= 5) { s += ALFABE[(deger >>> (bit - 5)) & 31]; bit -= 5; } }
  return s.match(/.{4}/g)!.join('-');
}

/** Kullanıcının yazdığı kodu sadeleştirir: boşluk ve tire atılır, küçük harf büyür, O→0, I/L→1 (elle yazımda karışanlar). */
export function kurtarmaNormalle(kod: string): string {
  const s = kod.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{24}$/.test(s)) throw new DefterHatasi('KURTARMA', 'Kurtarma anahtarı 24 karakter olmalı (ör. 7K2M-QX9P-...)');
  return s;
}

const kek = (kod: string, tuz: Buffer, k = SCRYPT) => scryptSync(kurtarmaNormalle(kod), tuz, 32, { ...k, maxmem: 64 * 1024 * 1024 });

export function anahtarSar(veriAnahtari: Buffer, kurtarmaKodu: string, zaman = new Date()): AnahtarDosyasi {
  const tuz = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', kek(kurtarmaKodu, tuz), iv);
  c.setAAD(Buffer.from('nizam-veri-anahtari-1'));
  const sarili = Buffer.concat([c.update(veriAnahtari), c.final()]);
  return {
    surum: 1, sifre: 'sqlcipher4', parmakIzi: parmakIzi(veriAnahtari), olusturma: zaman.toISOString(),
    kurtarma: { kdf: 'scrypt', ...SCRYPT, tuz: tuz.toString('base64'), iv: iv.toString('base64'), etiket: c.getAuthTag().toString('base64'), sarili: sarili.toString('base64') },
  };
}

export function anahtarCoz(d: AnahtarDosyasi, kurtarmaKodu: string): Buffer {
  if (d.surum !== 1 || d.kurtarma.kdf !== 'scrypt') throw new DefterHatasi('KURTARMA', 'Anahtar dosyası tanınmıyor (daha yeni bir sürüm olabilir)');
  const k = d.kurtarma;
  const de = createDecipheriv('aes-256-gcm', kek(kurtarmaKodu, Buffer.from(k.tuz, 'base64'), { N: k.N, r: k.r, p: k.p }), Buffer.from(k.iv, 'base64'));
  de.setAAD(Buffer.from('nizam-veri-anahtari-1'));
  de.setAuthTag(Buffer.from(k.etiket, 'base64'));
  let a: Buffer;
  try { a = Buffer.concat([de.update(Buffer.from(k.sarili, 'base64')), de.final()]); }
  catch { throw new DefterHatasi('KURTARMA', 'Kurtarma anahtarı uymuyor'); }
  if (parmakIzi(a) !== d.parmakIzi) throw new DefterHatasi('KURTARMA', 'Anahtar dosyası bozuk');
  return a;
}

/** Anahtar dosyasını atomik yazar (yarım dosya kalmaz). */
export function anahtarDosyasiYaz(yol: string, d: AnahtarDosyasi) {
  writeFileSync(`${yol}.yeni`, JSON.stringify(d, null, 2), { mode: 0o600 });
  renameSync(`${yol}.yeni`, yol);
}
export function anahtarDosyasiOku(yol: string): AnahtarDosyasi | undefined {
  if (!existsSync(yol)) return undefined;
  return JSON.parse(readFileSync(yol, 'utf8')) as AnahtarDosyasi;
}
