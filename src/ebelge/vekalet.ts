import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Mali müşavirin mükellef adına e-Belge göndermesi (hizmet: ebelge.fatura, musavir.panel).
 *
 * Her e-Belge, düzenleyen firmanın kendi vergi numarası ve kendi entegratör hesabıyla gider (VUK 509 sıra no.lu GT;
 * entegratör sözleşmesi firmanındır). Bu yüzden müşavir ofisinin kendi entegratör hesabıyla mükellef adına gönderim
 * yapılmaz. Müşavirin gönderebilmesi için iki şart birlikte aranır:
 *  1. İşletme sahibi kendi programında (Ayarlar > e-Belge) "mali müşavirim benim adıma e-Belge gönderebilir" iznini verir.
 *     İzin kartı bulutla müşavirin bilgisayarına gelir; sahip istediği an geri alır, geri alma da aynı yoldan gelir.
 *  2. Müşavir, mükellefin entegratör API anahtarını (mükellefin kendi hesabından) kendi programında o mükellefin
 *     defterine tanımlar. Anahtar müşavirin bilgisayarının kasasında mükellefe özel adla durur; buluta gitmez.
 * Gönderen vergi numarası her zaman mükellefin defterindeki firmadır.
 *
 * Gelen e-Fatura gece çekimi mükellefin kendi bilgisayarında kalır (iki yerden çekim çift kayıt riskini artırır).
 */
export interface EbelgeVekaleti { acik: boolean; veren: string; verenAd: string; zaman: string }

const TUR = 'ebelge-vekalet', ANAHTAR = 'mali-musavir';
export const ebelgeVekaleti = (d: TamDepo): EbelgeVekaleti | undefined => d.kart<EbelgeVekaleti>(TUR, ANAHTAR);
export const vekaletAcik = (d: TamDepo) => ebelgeVekaleti(d)?.acik === true;

export function vekaletVer(d: TamDepo, acik: boolean, kim: Kullanici, zaman = new Date()): EbelgeVekaleti {
  if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Mali müşavire e-Belge gönderme iznini işletme sahibi verir');
  const v: EbelgeVekaleti = { acik, veren: kim.id, verenAd: kim.ad, zaman: zaman.toISOString() };
  d.kartYaz(TUR, ANAHTAR, v);
  d.denetimEkle({ zaman: v.zaman, kim: `${kim.ad} (${kim.rol})`, islem: acik ? 'mali müşavire e-Belge gönderme izni verildi' : 'mali müşavirin e-Belge gönderme izni kaldırıldı', ayrinti: '' });
  return v;
}
