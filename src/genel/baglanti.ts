import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Bağlantılar ve uygulamalar (hizmet: ayar.baglanti): özel entegratör, banka (açık bankacılık), WhatsApp, e-posta kutusu,
 * yapay zekâ servisi, mali müşavir programı, pazaryeri ve e-ticaret.
 * Kural: şifre, anahtar ve jeton veritabanına yazılmaz; işletim sisteminin anahtar zincirinde (Windows Credential Manager,
 * macOS Keychain) durur, burada yalnız adı tutulur. Bu kural kodda zorlanır.
 */
export type BaglantiTuru = 'entegrator' | 'banka' | 'whatsapp' | 'eposta' | 'yapay-zeka' | 'musavir-programi' | 'pazaryeri' | 'e-ticaret' | 'gib';
export interface Baglanti { kod: string; tur: BaglantiTuru; ad: string; acik: boolean; ayarlar: Record<string, string>; gizliAnahtar?: string; sonDeneme?: { zaman: string; basarili: boolean; mesaj?: string } }

const KART = 'baglanti';
const GIZLI = /(sifre|şifre|parola|password|secret|token|apikey|api_key|anahtar|key)$/i;
export const baglantilar = (depo: TamDepo) => depo.kartlar<Baglanti>(KART);

export function baglantiKaydet(depo: TamDepo, b: Baglanti, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Bağlantıları işletme sahibi veya mali müşavir yönetir');
  for (const [k, v] of Object.entries(b.ayarlar)) {
    if (GIZLI.test(k)) throw new DefterHatasi('GIZLI', `"${k}" gizli bilgidir; veritabanına yazılmaz, anahtar zincirine kaydedilir`);
    if (/^(sk-|eyJ|ghp_|xox)/.test(v)) throw new DefterHatasi('GIZLI', `"${k}" alanı bir erişim anahtarına benziyor; veritabanına yazılmaz`);
  }
  depo.kartYaz(KART, b.kod, b);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'bağlantı ayarı', ayrinti: `${b.kod} ${b.tur} ${b.acik ? 'açık' : 'kapalı'}` });
}
