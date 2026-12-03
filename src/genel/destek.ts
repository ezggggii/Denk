import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { HIZMETLER, hizmetBul, hizmetiAnlat } from '../bilgi/index.ts';
import { maskele } from '../guvenlik/guvenlik.ts';

/**
 * Destek ve yardım merkezi (hizmet: genel.destek). Sık sorulan sorular el ile yazılmaz, bilgi katmanından üretilir: her hizmetin
 * "ne işe yarar, nerede, nasıl çalışır" cevabı hazırdır; ürün değiştikçe yardım da kendiliğinden güncel kalır.
 * Hata kodları kullanıcı diline ve ilgili hizmete bağlanır. Destek kaydında kişisel veri maskelenir; destek ekibi kullanıcının
 * verisine yalnız işletme sahibinin süreli izniyle erişir ve her erişim denetim izine yazılır.
 */
export interface Sss { soru: string; cevap: string; hizmet: string; alan: string }

export function sss(): Sss[] {
  return HIZMETLER.flatMap(h => [
    { soru: `${h.ad} ne işe yarar?`, cevap: `${h.amac} ${h.neIcinKullanilir.length ? `Örneğin: ${h.neIcinKullanilir.join('; ')}.` : ''}`.trim(), hizmet: h.kod, alan: h.alan },
    { soru: `${h.ad} nerede?`, cevap: `${h.ekran}`, hizmet: h.kod, alan: h.alan },
    { soru: `${h.ad} nasıl çalışır?`, cevap: hizmetiAnlat(h), hizmet: h.kod, alan: h.alan },
  ]);
}

/** Hata kodunun kullanıcıya açıklaması ve nereye bakılacağı. */
const HATA_YARDIMI: Record<string, { aciklama: string; hizmet: string }> = {
  YETKI: { aciklama: 'Bu işlem için rolünüzün yetkisi yok. İşletme sahibinden ya da mali müşavirden yetki isteyin.', hizmet: 'ayar.kullanici' },
  KILITLI: { aciklama: 'Dönem kapatılmış; kapanmış aya kayıt girilmez. Düzeltme gerekiyorsa mali müşavir dönemi gerekçeyle açar.', hizmet: 'defter.donem-kilidi' },
  DENGE: { aciklama: 'Fişte borç ve alacak toplamı eşit değil.', hizmet: 'defter.yevmiye' },
  KDV_ORANI: { aciklama: 'KDV oranı yürürlükteki oranlardan biri değil (2026: %1, %10, %20).', hizmet: 'fatura.satis' },
  ISTISNA: { aciklama: 'KDV %0 satırda istisna kodu zorunlu.', hizmet: 'fatura.satis' },
  KDV_SURESI: { aciklama: 'Bu belgenin KDV\'si indirim süresini (izleyen yıl sonu) geçmiş.', hizmet: 'fatura.alis' },
  MUKERRER: { aciklama: 'Aynı belge daha önce kaydedilmiş.', hizmet: 'belge.onay' },
  STOK_EKSI: { aciklama: 'Depoda yeterli miktar yok; stok eksiye düşemez.', hizmet: 'stok.kart' },
  KASA_EKSI: { aciklama: 'Kasa eksiye düşüyor; kasadan olmayan parayla ödeme yapılamaz. Tarih ya da hesap yanlış olabilir.', hizmet: 'banka.hesap' },
  TERSIN_TERSI: { aciklama: 'Ters kaydın tersi alınmaz; asıl kaydı yeniden girin.', hizmet: 'defter.ters-kayit' },
  SAKLAMA: { aciklama: 'Belgenin yasal saklama süresi dolmadı.', hizmet: 'belge.diger' },
  GIZLI: { aciklama: 'Parola ve anahtarlar veritabanına yazılmaz; işletim sisteminin anahtar deposunda tutulur.', hizmet: 'ayar.baglanti' },
  PAROLA: { aciklama: 'Yedek parolası yanlış ya da dosya bozuk.', hizmet: 'ayar.guvenlik' },
  VKN: { aciklama: 'Vergi numarası ya da T.C. kimlik numarası geçersiz (kontrol hanesi tutmuyor).', hizmet: 'cari.hesap' },
};
export function hataYardimi(kod: string, mesaj?: string): { aciklama: string; hizmet?: string; ayrinti?: string } {
  const y = HATA_YARDIMI[kod];
  if (y) return { aciklama: y.aciklama, hizmet: y.hizmet, ...(mesaj ? { ayrinti: mesaj } : {}) };
  const h = mesaj ? hizmetBul(mesaj, 1)[0] : undefined;
  return { aciklama: mesaj ?? 'Beklenmeyen bir durum oluştu.', ...(h ? { hizmet: h.kod } : {}) };
}

export interface DestekKaydi { no: number; konu: string; metin: string; acan: string; zaman: string; durum: 'acik' | 'kapandi'; ilgiliHizmetler: string[] }
const DESTEK = 'destek', IZIN = 'destek-izin';

/** Destek kaydı: metindeki kişisel veriler maskelenir, ilgili hizmetler eklenir. */
export function destekKaydiAc(depo: TamDepo, konu: string, metin: string, kim: Kullanici, zaman = new Date()): DestekKaydi {
  if (!konu.trim() || !metin.trim()) throw new DefterHatasi('DESTEK', 'Konu ve açıklama boş olamaz');
  const k: DestekKaydi = { no: depo.seriSonraki('destek'), konu: maskele(konu).metin, metin: maskele(metin).metin, acan: kim.id, zaman: zaman.toISOString(), durum: 'acik', ilgiliHizmetler: hizmetBul(`${konu} ${metin}`).map(h => h.kod) };
  depo.kartYaz(DESTEK, String(k.no).padStart(6, '0'), k);
  return k;
}
export const destekKayitlari = (depo: TamDepo) => depo.kartlar<DestekKaydi>(DESTEK);

/** İşletme sahibinin destek ekibine verdiği süreli erişim izni. */
export function destekErisimIzni(depo: TamDepo, gun: number, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Destek erişim iznini işletme sahibi verir');
  if (gun < 0 || gun > 7) throw new DefterHatasi('SURE', 'İzin en fazla 7 gün verilebilir; 0 izni kaldırır');
  const bitis = new Date(zaman.getTime() + gun * 86_400_000).toISOString();
  depo.islemde(() => {
    depo.kartYaz(IZIN, 'izin', { bitis, veren: kim.id });
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'destek erişim izni', ayrinti: gun ? `${gun} gün, ${bitis} tarihine kadar` : 'izin kaldırıldı' });
  });
}

/** Destek ekibi veriye erişmeden önce çağırır; izin yoksa reddeder, varsa erişimi kaydeder. */
export function destekErisimi(depo: TamDepo, destekci: string, neden: string, zaman = new Date()) {
  const izin = depo.kart<{ bitis: string }>(IZIN, 'izin');
  if (!izin || izin.bitis <= zaman.toISOString()) throw new DefterHatasi('YETKI', 'İşletme sahibinin geçerli erişim izni yok');
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${destekci} (destek)`, islem: 'destek erişimi', ayrinti: neden });
}
