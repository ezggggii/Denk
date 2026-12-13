import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DefterHatasi, type Kullanici, type Rol } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Kullanıcı hesapları ve giriş (hizmet: ayar.kullanici, ayar.guvenlik; mevzuat: KVKK 12 veri güvenliği).
 *
 *  - Parola düz metin olarak hiçbir yerde tutulmaz: scrypt ile tuzlanmış özet saklanır.
 *  - Art arda 5 yanlış parolada hesap 15 dakika kilitlenir; her giriş ve başarısız deneme denetim kaydına yazılır.
 *  - İki adımlı giriş: telefondaki doğrulama uygulamasıyla (Google Authenticator gibi) 6 haneli kod, RFC 6238 (TOTP).
 *  - Kullanıcıyı yalnız işletme sahibi ekler ve kapatır. Son etkin işletme sahibi kapatılamaz, rolü düşürülemez.
 *  - İlk kurulumda hiç kullanıcı yoksa ilk hesap işletme sahibi olarak açılır.
 *  - Kullanıcı silinmez (denetim kaydında adı geçer), pasif yapılır.
 */
export interface Hesap {
  id: string; ad: string; eposta?: string; rol: Exclude<Rol, 'sistem' | 'asistan'>;
  parolaOzeti: string; tuz: string; aktif: boolean; olusturma: string;
  hataliDeneme: number; kilitliBitis?: string; totpGizli?: string; sonGiris?: string;
  /** Son kabul edilen TOTP zaman adımı: aynı kod (ya da daha eski adım) ikinci kez kullanılamaz */
  totpSonAdim?: number;
}
const KART = 'kullanici';
export const PAROLA_EN_AZ = 10;
const KILIT_DENEME = 5, KILIT_DAKIKA = 15;

const ozet = (parola: string, tuz: string) => scryptSync(parola.normalize('NFC'), Buffer.from(tuz, 'base64'), 64).toString('base64');
const esit = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const kim = (h: Hesap): Kullanici => ({ id: h.id, ad: h.ad, rol: h.rol });
const denetim = (depo: TamDepo, zaman: Date, kimMetni: string, islem: string, ayrinti: string) => depo.denetimEkle({ zaman: zaman.toISOString(), kim: kimMetni, islem, ayrinti });

export const hesaplar = (depo: TamDepo) => depo.kartlar<Hesap>(KART);
const hesapBul = (depo: TamDepo, ad: string) => hesaplar(depo).find(h => h.ad.toLocaleLowerCase('tr') === ad.trim().toLocaleLowerCase('tr'));
/** Ekranda gösterilecek bilgi (özet, tuz ve gizli anahtar asla dışarı verilmez) */
export const hesapOzeti = (h: Hesap) => ({ id: h.id, ad: h.ad, ...(h.eposta ? { eposta: h.eposta } : {}), rol: h.rol, aktif: h.aktif, ikiAdimli: !!h.totpGizli, ...(h.sonGiris ? { sonGiris: h.sonGiris } : {}) });

export function parolaHatalari(parola: string, ad: string): string[] {
  const h: string[] = [];
  if (parola.length < PAROLA_EN_AZ) h.push(`Parola en az ${PAROLA_EN_AZ} karakter olmalı`);
  if (parola.toLocaleLowerCase('tr').includes(ad.trim().toLocaleLowerCase('tr'))) h.push('Parola kullanıcı adını içermemeli');
  if (/^(.)\1+$/.test(parola) || /^(0123456789|1234567890|qwertyuiop)/i.test(parola)) h.push('Parola tahmin edilmesi kolay');
  return h;
}

export const kurulumGerekli = (depo: TamDepo) => hesaplar(depo).length === 0;

/** Kullanıcı ekler. Hiç kullanıcı yoksa (ilk kurulum) yalnız işletme sahibi açılabilir ve ekleyen gerekmez. */
export function kullaniciEkle(depo: TamDepo, g: { ad: string; eposta?: string; rol: Hesap['rol']; parola: string }, ekleyen: Kullanici | null, zaman = new Date()): Hesap {
  const ilk = kurulumGerekli(depo);
  if (ilk && g.rol !== 'sahip') throw new DefterHatasi('KURULUM', 'İlk kullanıcı işletme sahibi olmalı');
  if (!ilk && ekleyen?.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Kullanıcıyı yalnız işletme sahibi ekler');
  if (!g.ad.trim()) throw new DefterHatasi('KULLANICI', 'Kullanıcı adı boş olamaz');
  if (hesapBul(depo, g.ad)) throw new DefterHatasi('MUKERRER', 'Bu adla kullanıcı var');
  const hatalar = parolaHatalari(g.parola, g.ad);
  if (hatalar.length) throw new DefterHatasi('PAROLA', hatalar.join('; '));
  const tuz = randomBytes(16).toString('base64');
  const h: Hesap = { id: `K${String(depo.seriSonraki('kullanici')).padStart(4, '0')}`, ad: g.ad.trim(), ...(g.eposta ? { eposta: g.eposta } : {}), rol: g.rol, parolaOzeti: ozet(g.parola, tuz), tuz, aktif: true, olusturma: zaman.toISOString(), hataliDeneme: 0 };
  depo.kartYaz(KART, h.id, h);
  denetim(depo, zaman, ekleyen ? `${ekleyen.ad} (${ekleyen.rol})` : 'İlk kurulum', 'kullanıcı eklendi', `${h.id} · ${h.ad} · ${h.rol}`);
  return h;
}

/** Giriş. İki adımlı giriş açıksa kod da gerekir. Hata mesajı hangi bilginin yanlış olduğunu söylemez. */
export function girisYap(depo: TamDepo, ad: string, parola: string, zaman = new Date(), kod?: string): Kullanici {
  const h = hesapBul(depo, ad);
  const yanlis = () => new DefterHatasi('GIRIS', 'Kullanıcı adı, parola ya da kod hatalı');
  if (!h || !h.aktif) { denetim(depo, zaman, ad.slice(0, 40), 'başarısız giriş', 'bilinmeyen ya da pasif kullanıcı'); throw yanlis(); }
  if (h.kilitliBitis && h.kilitliBitis > zaman.toISOString()) throw new DefterHatasi('KILITLI', `Çok sayıda hatalı deneme; hesap ${h.kilitliBitis.slice(11, 16)} (UTC) saatine kadar kilitli`);
  const parolaDogru = esit(ozet(parola, h.tuz), h.parolaOzeti);
  const adim = h.totpGizli && kod !== undefined ? totpAdimi(h.totpGizli, kod, zaman) : undefined;
  const kodDogru = !h.totpGizli || (adim !== undefined && adim > (h.totpSonAdim ?? -1));
  if (!parolaDogru || !kodDogru) {
    const n = h.hataliDeneme + 1;
    const kilit = n >= KILIT_DENEME ? new Date(zaman.getTime() + KILIT_DAKIKA * 60_000).toISOString() : undefined;
    depo.kartYaz<Hesap>(KART, h.id, { ...h, hataliDeneme: kilit ? 0 : n, ...(kilit ? { kilitliBitis: kilit } : {}) });
    denetim(depo, zaman, h.ad, 'başarısız giriş', kilit ? `hesap ${KILIT_DAKIKA} dakika kilitlendi` : `${n}. hatalı deneme`);
    throw yanlis();
  }
  const { kilitliBitis: _k, ...temiz } = h;
  depo.kartYaz<Hesap>(KART, h.id, { ...temiz, hataliDeneme: 0, sonGiris: zaman.toISOString(), ...(adim !== undefined ? { totpSonAdim: adim } : {}) });
  denetim(depo, zaman, `${h.ad} (${h.rol})`, 'giriş', h.totpGizli ? 'iki adımlı' : 'parola');
  return kim(h);
}

export function parolaDegistir(depo: TamDepo, id: string, eski: string, yeni: string, zaman = new Date()) {
  const h = depo.kart<Hesap>(KART, id);
  if (!h) throw new DefterHatasi('BULUNAMADI', 'Kullanıcı yok');
  if (!esit(ozet(eski, h.tuz), h.parolaOzeti)) throw new DefterHatasi('GIRIS', 'Mevcut parola hatalı');
  const hatalar = parolaHatalari(yeni, h.ad);
  if (hatalar.length) throw new DefterHatasi('PAROLA', hatalar.join('; '));
  const tuz = randomBytes(16).toString('base64');
  depo.kartYaz<Hesap>(KART, id, { ...h, tuz, parolaOzeti: ozet(yeni, tuz) });
  denetim(depo, zaman, `${h.ad} (${h.rol})`, 'parola değişti', id);
}

/** Rol değiştirir ya da hesabı kapatır/açar. İşletme sahibi. */
export function hesapGuncelle(depo: TamDepo, id: string, g: { rol?: Hesap['rol']; aktif?: boolean }, yapan: Kullanici, zaman = new Date()): Hesap {
  if (yapan.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Kullanıcıları yalnız işletme sahibi yönetir');
  const h = depo.kart<Hesap>(KART, id);
  if (!h) throw new DefterHatasi('BULUNAMADI', 'Kullanıcı yok');
  const y: Hesap = { ...h, ...(g.rol ? { rol: g.rol } : {}), ...(g.aktif !== undefined ? { aktif: g.aktif } : {}) };
  if (!hesaplar(depo).some(x => (x.id === id ? y : x).rol === 'sahip' && (x.id === id ? y : x).aktif)) throw new DefterHatasi('SON_SAHIP', 'En az bir etkin işletme sahibi kalmalı');
  depo.kartYaz(KART, id, y);
  denetim(depo, zaman, `${yapan.ad} (${yapan.rol})`, 'kullanıcı güncellendi', `${id} · rol ${y.rol} · ${y.aktif ? 'etkin' : 'pasif'}`);
  return y;
}

// ── İki adımlı giriş (TOTP, RFC 6238: 30 saniye, 6 hane, HMAC-SHA1) ──
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(b: Buffer): string {
  let bit = 0, deger = 0, s = '';
  for (const x of b) { deger = (deger << 8) | x; bit += 8; while (bit >= 5) { s += B32[(deger >>> (bit - 5)) & 31]; bit -= 5; } }
  if (bit > 0) s += B32[(deger << (5 - bit)) & 31];
  return s;
}
function base32Coz(s: string): Buffer {
  let bit = 0, deger = 0; const o: number[] = [];
  for (const c of s.replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(c); if (i < 0) throw new Error('base32'); deger = (deger << 5) | i; bit += 5; if (bit >= 8) { o.push((deger >>> (bit - 8)) & 255); bit -= 8; } }
  return Buffer.from(o);
}
export function totpKodu(gizli: string, zaman: Date, adim = 0): string {
  const sayac = Buffer.alloc(8);
  sayac.writeBigUInt64BE(BigInt(Math.floor(zaman.getTime() / 30_000) + adim));
  const h = createHmac('sha1', base32Coz(gizli)).update(sayac).digest();
  const o = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Saat kaymasına karşı bir önceki ve bir sonraki 30 saniyelik kod da kabul edilir. */
export const totpDogrula = (gizli: string, kod: string, zaman: Date) => totpAdimi(gizli, kod, zaman) !== undefined;
/** Kodun tuttuğu zaman adımı (30 saniyelik sayaç); tutmazsa undefined. Tekrar kullanımı önlemek için saklanır. */
export function totpAdimi(gizli: string, kod: string, zaman: Date): number | undefined {
  if (!/^\d{6}$/.test(kod)) return undefined;
  const a = [-1, 0, 1].find(a => esit(totpKodu(gizli, zaman, a), kod));
  return a === undefined ? undefined : Math.floor(zaman.getTime() / 30_000) + a;
}

/** İki adımlı girişi başlatır: gizli anahtar ve doğrulama uygulamasına okutulacak adres döner. İlk kod doğrulanınca açılır. */
export function ikiAdimliBaslat(urunAdi: string, hesapAdi: string): { gizli: string; adres: string } {
  const gizli = base32(randomBytes(20));
  return { gizli, adres: `otpauth://totp/${encodeURIComponent(`${urunAdi}:${hesapAdi}`)}?secret=${gizli}&issuer=${encodeURIComponent(urunAdi)}` };
}
export function ikiAdimliAc(depo: TamDepo, id: string, gizli: string, kod: string, zaman = new Date()) {
  const h = depo.kart<Hesap>(KART, id);
  if (!h) throw new DefterHatasi('BULUNAMADI', 'Kullanıcı yok');
  if (!totpDogrula(gizli, kod, zaman)) throw new DefterHatasi('KOD', 'Kod doğrulanamadı; telefonun saatini kontrol edin');
  // Yeni gizli anahtar: önceki anahtarın adım kaydı geçmez
  const { totpSonAdim: _a, ...temiz } = h;
  depo.kartYaz<Hesap>(KART, id, { ...temiz, totpGizli: gizli });
  denetim(depo, zaman, `${h.ad} (${h.rol})`, 'iki adımlı giriş açıldı', id);
}
