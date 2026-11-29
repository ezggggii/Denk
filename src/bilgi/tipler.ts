/**
 * Bilgi katmanı tipleri. Program bu katman sayesinde kendi amacını, her hizmetinin ne işe yaradığını,
 * kimin ne için kullandığını, neyi otomatikleştirdiğini ve hangi kanuna dayandığını "bilir".
 * Asistan cevaplarını, ekranlardaki yardım metinlerini ve mevzuat uyarılarını buradan üretir.
 */

/** Hizmeti kim kullanır. */
export type Kullanan = 'isletme-sahibi' | 'calisan' | 'mali-musavir' | 'musavir-calisani';

/** Hizmetin ürün içindeki durumu. */
export type Durum =
  | 'cekirdekte' // çalışan kodda var ve testli
  | 'demoda' // arayüz demosunda gösteriliyor, kodu yazılacak
  | 'planli'; // gereksinimde var, henüz ekranı yok

export type Alan =
  | 'Defter'
  | 'Faturalar'
  | 'Giderler ve Fişler'
  | 'Cari Hesaplar'
  | 'Kasa ve Banka'
  | 'Stok'
  | 'Raporlar'
  | 'Vergi'
  | 'e-Belgeler'
  | 'Mali Müşavir'
  | 'Asistan'
  | 'Ayarlar ve Güvenlik'
  | 'Genel';

export interface Hizmet {
  /** Kalıcı kimlik, örn. "fatura.satis". Değişmez, başka yerlerden buna bağlanılır. */
  kod: string;
  ad: string;
  alan: Alan;
  /** Hizmet neden var, hangi sorunu çözüyor (tek cümle). */
  amac: string;
  kimKullanir: readonly Kullanan[];
  /** Kullanıcı bunu gerçek hayatta ne için açar. */
  neIcinKullanilir: readonly string[];
  /** Program kendiliğinden ne yapar (insan dokunmadan). */
  otomasyon: readonly string[];
  /** Yapay zekânın rolü. Boşsa hizmet tamamen kurala dayalıdır. */
  asistan?: string;
  /** Uyulması gereken kurallar, düz cümleyle. Sayısal değerler kural tablolarında durur. */
  kurallar: readonly string[];
  /** Dayandığı mevzuat, MEVZUAT tablosundaki kimliklerle. */
  mevzuat: readonly string[];
  /** Nasıl çalışır: arkadaki yöntem ve tasarım kararı. */
  strateji: string;
  /** Standart bir muhasebe programında da olan bir işlev mi, yoksa bizim farkımız mı? */
  tur: 'temel' | 'fark';
  /** Programda nerede durur (menü > sekme). */
  ekran: string;
  /** Yol haritasındaki giriş fazı (0-5). */
  faz: 0 | 1 | 2 | 3 | 4 | 5;
  durum: Durum;
  /** Asistanın soruyu bu hizmetle eşleştirmesi için ek kelimeler. */
  anahtarKelimeler?: readonly string[];
}

export interface Mevzuat {
  kimlik: string;
  /** Resmî adı. */
  ad: string;
  /** Kısa adı veya madde: "VUK 231/5". */
  kisa: string;
  /** Bu düzenleme programda neyi belirliyor. */
  belirledigi: string;
  /** Resmî metinle (Resmî Gazete, GİB) karşılaştırılıp doğrulandı mı? */
  dogrulandi: boolean;
}
