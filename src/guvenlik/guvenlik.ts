import { URUN } from '../urun.ts';
import { createHash, createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import { anahtarCoz, anahtarDosyasiOku, anahtarDosyasiYolu } from './anahtar.ts';
import { DefterHatasi, Defter, type Kullanici } from '../cekirdek/defter.ts';
import { SAKLAMA_SURELERI } from '../cekirdek/kurallar.ts';
import { SqliteDepo, type TamDepo } from '../depo/sqlite.ts';
import { cariOku, cariler, cariBakiyesi, type Cari } from '../kartlar/cari.ts';
import { tcknGecerli } from '../kartlar/kimlik.ts';

/**
 * Güvenlik, yedek ve KVKK (hizmet: ayar.guvenlik).
 * - Yedek: SQLite "VACUUM INTO" ile tutarlı anlık kopya; özet (SHA-256) yazılır, isteğe bağlı parolayla AES-256-GCM şifrelenir.
 *   Geri yüklemeden önce yedek açılıp yevmiye zinciri doğrulanır; bozuk yedek yüklenmez.
 * - KVKK: kişisel veri envanteri, ilgili kişi başvurusu (bilgi, düzeltme, silme). Saklama süresi (VUK 5, TTK 10 yıl) dolmadan
 *   muhasebe kaydındaki kişisel veri silinmez; başvurana gerekçesiyle bildirilir. Süre dolunca kart anonimleştirilir.
 * - Yurt dışı yapay zekâ servisine gidecek metinde T.C. kimlik no, IBAN, telefon ve e-posta maskelenir (araştırma 10).
 */

// ── Yedek ──
export interface YedekBilgisi { yol: string; ozet: string; zaman: string; fisSayisi: number; sifreli: boolean }

export function yedekAl(depo: SqliteDepo, yol: string, parola?: string, zaman = new Date()): YedekBilgisi {
  if (existsSync(yol)) throw new DefterHatasi('YEDEK', 'Hedef dosya zaten var; üzerine yazılmaz');
  // Parola kopya alınmadan denetlenir: kısa parolada diskte açık kopya kalmasın
  if (parola) parolaDenetle(parola);
  const gecici = parola ? `${yol}.acik` : yol;
  // Önceki yarım kalmış denemenin artığı VACUUM INTO'yu engellemesin
  if (parola) geciciSil(gecici);
  let veri: Buffer;
  try {
    // Şifreli veritabanında VACUUM INTO aynı anahtarla şifreli kopya üretir; düz metin hiçbir an diske yazılmaz.
    depo.db.exec(`VACUUM INTO '${gecici.replace(/'/g, "''")}'`);
    veri = readFileSync(gecici);
    if (parola) {
      veri = sifrele(veri, parola);
      writeFileSync(yol, veri);
    }
  } finally { if (parola) geciciSil(gecici); }
  // Yedek başka bilgisayarda kurtarma anahtarıyla açılabilsin diye anahtar dosyası (kurtarma koduyla sarılı) yanına konur.
  if (depo.sifreli && depo.yol) copyFileSync(anahtarDosyasiYolu(depo.yol), anahtarDosyasiYolu(yol));
  return { yol, ozet: createHash('sha256').update(veri).digest('hex'), zaman: zaman.toISOString(), fisSayisi: depo.fisler().length, sifreli: !!parola || depo.sifreli };
}

/**
 * Yedeği açar, özetini ve yevmiye zincirini doğrular. Başarılıysa açılmış depoyu döndürür.
 * Şifreli veritabanının yedeği kurtarma anahtarıyla (yanındaki .anahtar dosyası üzerinden) ya da doğrudan veri anahtarıyla açılır.
 */
export function yedekDogrula(yol: string, beklenenOzet?: string, parola?: string, kurtarma?: string | Buffer): SqliteDepo {
  let veri: Buffer = readFileSync(yol);
  if (beklenenOzet && createHash('sha256').update(veri).digest('hex') !== beklenenOzet) throw new DefterHatasi('YEDEK', 'Yedek dosyası değişmiş ya da bozulmuş (özet tutmuyor)');
  let acilacak = yol;
  if (parola) veri = coz(veri, parola);
  let anahtar: Buffer | undefined;
  if (Buffer.isBuffer(kurtarma)) anahtar = kurtarma;
  else if (kurtarma) {
    const d = anahtarDosyasiOku(anahtarDosyasiYolu(yol));
    if (!d) throw new DefterHatasi('YEDEK', 'Yedeğin anahtar dosyası (.anahtar) yanında değil');
    anahtar = anahtarCoz(d, kurtarma);
  }
  if (parola) { acilacak = `${yol}.dogrulama`; geciciSil(acilacak); writeFileSync(acilacak, veri, { mode: 0o600 }); }
  let d: SqliteDepo | undefined;
  try {
    d = new SqliteDepo(acilacak, anahtar ? { anahtar } : {});
    const bozuk = new Defter(d).dogrula();
    if (bozuk !== null) throw new DefterHatasi('YEDEK', `Yedekteki defter zinciri #${bozuk} numaralı fişte bozuk`);
  } catch (e) {
    d?.kapat();
    if (parola) geciciSil(acilacak);
    throw e;
  }
  if (parola) {
    // Çözülmüş geçici kopya depo kapanınca silinir; açık veri diskte kalmasın
    const depo = d, kapat = depo.kapat.bind(depo);
    depo.kapat = () => { try { kapat(); } finally { geciciSil(acilacak); } };
  }
  return d;
}

/** Geçici kopyayı SQLite yan dosyalarıyla birlikte siler. */
function geciciSil(yol: string) {
  for (const ek of ['', '-wal', '-shm', '-journal']) rmSync(`${yol}${ek}`, { force: true });
}

const SIHIR = Buffer.from('NZMYDK1');
function parolaDenetle(parola: string) {
  if (parola.length < 10) throw new DefterHatasi('PAROLA', 'Yedek parolası en az 10 karakter olmalı');
}
export function sifrele(veri: Buffer, parola: string): Buffer {
  parolaDenetle(parola);
  const tuz = randomBytes(16), iv = randomBytes(12);
  const anahtar = scryptSync(parola, tuz, 32);
  const c = createCipheriv('aes-256-gcm', anahtar, iv);
  const govde = Buffer.concat([c.update(veri), c.final()]);
  return Buffer.concat([SIHIR, tuz, iv, c.getAuthTag(), govde]);
}
export function coz(veri: Buffer, parola: string): Buffer {
  if (!veri.subarray(0, SIHIR.length).equals(SIHIR)) throw new DefterHatasi('YEDEK', `Şifreli ${URUN.ad} yedeği değil`);
  let i = SIHIR.length;
  const tuz = veri.subarray(i, i += 16), iv = veri.subarray(i, i += 12), etiket = veri.subarray(i, i += 16);
  const d = createDecipheriv('aes-256-gcm', scryptSync(parola, tuz, 32), iv);
  d.setAuthTag(etiket);
  try { return Buffer.concat([d.update(veri.subarray(i)), d.final()]); } catch { throw new DefterHatasi('PAROLA', 'Parola yanlış ya da yedek bozuk'); }
}

// ── Maskeleme (yapay zekâya giden metin) ──
export interface Maske { metin: string; harita: Map<string, string> }
export function maskele(metin: string): Maske {
  const harita = new Map<string, string>();
  let n = 0;
  const yer = (tur: string, deger: string) => { for (const [k, v] of harita) if (v === deger) return k; const k = `[${tur}-${++n}]`; harita.set(k, deger); return k; };
  let m = metin.replace(/\bTR\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/gi, x => yer('IBAN', x));
  m = m.replace(/\b\d{11}\b/g, x => (tcknGecerli(x) ? yer('TCKN', x) : x));
  m = m.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, x => yer('EPOSTA', x));
  // Ayraç boşluk ya da tire, alan kodu parantezli olabilir: 0532-123-45-67, (532) 123 45 67
  m = m.replace(/(?:\+90[\s-]?|0[\s-]?)?(?:\(5\d{2}\)|5\d{2})[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g, x => yer('TELEFON', x));
  return { metin: m, harita };
}
export const maskeyiAc = (metin: string, harita: Map<string, string>) => metin.replace(/\[(IBAN|TCKN|EPOSTA|TELEFON)-\d+\]/g, k => harita.get(k) ?? k);

// ── KVKK ──
export function kisiselVeriEnvanteri(depo: TamDepo) {
  return cariler(depo, true).filter(c => c.kisiselVeri).map(c => ({ kod: c.kod, ad: c.unvan, alanlar: (['vergiNo', 'adres', 'eposta', 'telefon', 'iban'] as const).filter(a => c[a]), amac: 'Fatura düzenleme ve muhasebe kaydı (VUK, TTK)', saklama: 'Son işlemden itibaren 10 yıl' }));
}

export type BasvuruTuru = 'bilgi' | 'silme';
/** İlgili kişi başvurusu (KVKK 11). Silme: saklama süresi dolmadıysa reddedilir, dolduysa kart anonimleştirilir. */
export function kvkkBasvurusu(depo: TamDepo, cariKodu: string, tur: BasvuruTuru, kim: Kullanici, bugun: string): { sonuc: string; veri?: Partial<Cari> } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'KVKK başvurusunu işletme sahibi veya mali müşavir yanıtlar');
  const c = cariOku(depo, cariKodu);
  if (!c) throw new DefterHatasi('BULUNAMADI', 'Cari yok');
  const kaydet = (s: string) => depo.denetimEkle({ zaman: new Date(`${bugun}T12:00:00Z`).toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: `KVKK ${tur}`, ayrinti: `${cariKodu} · ${s}` });
  if (tur === 'bilgi') { kaydet('bilgi verildi'); return { sonuc: 'Kayıtlı kişisel veriler', veri: { unvan: c.unvan, ...(c.vergiNo ? { vergiNo: c.vergiNo } : {}), ...(c.adres ? { adres: c.adres } : {}), ...(c.eposta ? { eposta: c.eposta } : {}), ...(c.telefon ? { telefon: c.telefon } : {}) } }; }
  const fisler = depo.fisler();
  const hesaplar = [c.alacakHesabi, c.borcHesabi].filter(Boolean) as string[];
  const son = fisler.filter(f => f.satirlar.some(s => hesaplar.some(h => s.hesap === h || s.hesap.startsWith(`${h}.`)))).map(f => f.tarih).sort().at(-1);
  const sure = SAKLAMA_SURELERI.gecerli(bugun).deger.ttk;
  if (son) {
    const bitis = `${Number(son.slice(0, 4)) + sure + 1}-01-01`;
    if (bugun < bitis) { kaydet(`reddedildi, saklama ${bitis} tarihine kadar`); return { sonuc: `Muhasebe kayıtlarında yer aldığı için ${sure} yıllık yasal saklama süresi (TTK 82, VUK 253) dolmadan silinemez; ${bitis} tarihinden sonra anonimleştirilecek` }; }
    const b = cariBakiyesi(fisler, c);
    if (b.alacak || b.borc) return { sonuc: 'Açık bakiye var; anonimleştirilemez' };
  }
  const anonim: Cari = { ...c, unvan: `Anonim kişi ${c.kod}`, pasif: true };
  for (const a of ['vergiNo', 'kimlikTuru', 'adres', 'eposta', 'telefon', 'iban', 'il', 'ilce'] as const) delete (anonim as any)[a];
  depo.kartYaz('cari', c.kod, anonim);
  kaydet('anonimleştirildi');
  return { sonuc: 'Kişisel veriler anonimleştirildi' };
}
