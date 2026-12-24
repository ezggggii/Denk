import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { evraklar, type Evrak } from '../banka/cekSenet.ts';

/**
 * Senet reeskontu (hizmet: defter.donem-sonu; VUK 281 alacak senetleri, VUK 285 borç senetleri).
 * Değerleme günü vadesi gelmemiş senetler, vadeye kalan gün için iç iskonto yöntemiyle bugünkü değere indirilir:
 *   iskonto = nominal × oran × gün / (gün tabanı × 100 + oran × gün)
 * Oran Merkez Bankasının reeskont işlemlerinde uyguladığı faizdir (TCMB "Reeskont ve Avans Faiz Oranları" sayfası); sık
 * değiştiği için program oranı tahmin etmez, kullanıcı ya da mali müşavir girer. Alacak senedi reeskontu isteğe bağlıdır; ama
 * alacak senedini reeskonta tabi tutan borç senetlerini de tutmak zorundadır (VUK 285/2), bu yüzden ikisi birlikte yapılır.
 * Kayıt: alacak 657 / 122, borç 322 / 647. İzleyen dönemin ilk günü ters kayıtla açılır (iptal fişi, REESKONT-IPTAL).
 * Vadeli çekler (101) çek görüldüğünde ödendiği için varsayılan dışarıda; `cekDahil` ile eklenebilir (mali müşavir kararı).
 */
export interface ReeskontSatiri { no: string; tur: Evrak['tur']; seriNo: string; vade: string; nominal: Kurus; gun: number; iskonto: Kurus }
export interface ReeskontSonucu { tarih: string; oran: string; gunTabani: 360 | 365; alacak: ReeskontSatiri[]; borc: ReeskontSatiri[]; alacakToplam: Kurus; borcToplam: Kurus; satirlar: FisSatiri[] }

const GUN = 86_400_000;

/** Bir senedin iç iskontosu (kuruş, yarım kuruş yukarı). Oran yüzde metin: "37" ya da "37.5". */
export function icIskonto(nominal: Kurus, oran: string, gun: number, gunTabani: 360 | 365 = 365): Kurus {
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(oran) || Number(oran) <= 0) throw new DefterHatasi('ORAN', 'Reeskont oranı yüzde olarak girilmeli ("37" ya da "37.5")');
  if (gun <= 0) return 0n;
  const [t, k = ''] = oran.split('.');
  const o = BigInt(t! + k), olcek = 10n ** BigInt(k.length);
  const pay = nominal * o * BigInt(gun), payda = BigInt(gunTabani) * 100n * olcek + o * BigInt(gun);
  return (pay * 2n + payda) / (payda * 2n);
}

export function reeskontHesapla(depo: TamDepo, g: { tarih: string; oran: string; gunTabani?: 360 | 365; cekDahil?: boolean }): ReeskontSonucu {
  const tab = g.gunTabani ?? 365;
  const satir = (e: Evrak): ReeskontSatiri => {
    const gun = Math.round((Date.parse(e.vade) - Date.parse(g.tarih)) / GUN);
    return { no: e.no, tur: e.tur, seriNo: e.seriNo, vade: e.vade, nominal: e.tutar, gun, iskonto: icIskonto(e.tutar, g.oran, gun, tab) };
  };
  // Değerleme gününde elde (portföy/tahsilde) olan ve vadesi gelmemiş evrak: giriş tarihi değerleme gününden sonra olan sayılmaz.
  const elde = (e: Evrak, durumlar: string[]) => e.duzenlemeTarihi <= g.tarih && e.vade > g.tarih && durumlar.includes(e.gecmis.filter(x => x.tarih <= g.tarih).at(-1)?.durum ?? '');
  const alacak = evraklar(depo).filter(e => (e.tur === 'alacak-senedi' || (g.cekDahil && e.tur === 'alinan-cek')) && elde(e, ['portfoy', 'tahsilde'])).map(satir).filter(s => s.iskonto > 0n);
  const borc = evraklar(depo).filter(e => (e.tur === 'borc-senedi' || (g.cekDahil && e.tur === 'verilen-cek')) && elde(e, ['verildi'])).map(satir).filter(s => s.iskonto > 0n);
  const alacakToplam = alacak.reduce((a, s) => a + s.iskonto, 0n), borcToplam = borc.reduce((a, s) => a + s.iskonto, 0n);
  const satirlar: FisSatiri[] = [];
  if (alacakToplam) satirlar.push({ hesap: '657', borc: alacakToplam, alacak: 0n, aciklama: 'Alacak senetleri reeskontu' }, { hesap: '122', borc: 0n, alacak: alacakToplam, aciklama: `${alacak.length} senet, %${g.oran}` });
  if (borcToplam) satirlar.push({ hesap: '322', borc: borcToplam, alacak: 0n, aciklama: `${borc.length} senet, %${g.oran}` }, { hesap: '647', borc: 0n, alacak: borcToplam, aciklama: 'Borç senetleri reeskontu' });
  return { tarih: g.tarih, oran: g.oran, gunTabani: tab, alacak, borc, alacakToplam, borcToplam, satirlar };
}

/** Reeskont fişini değerleme günü yazar, izleyen günün ters kaydını da (iptal) yazar. */
export function reeskontKaydet(depo: TamDepo, defter: Defter, g: { tarih: string; oran: string; gunTabani?: 360 | 365; cekDahil?: boolean }, kim: Kullanici): { sonuc: ReeskontSonucu; fis: Fis; iptal: Fis } {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Reeskontu işletme sahibi ya da mali müşavir kaydeder');
  const r = reeskontHesapla(depo, g);
  if (r.satirlar.length < 2) throw new DefterHatasi('BOS', 'Reeskonta tabi senet yok');
  const ertesi = new Date(Date.parse(g.tarih) + GUN).toISOString().slice(0, 10);
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Senet reeskontu ${g.tarih} (%${g.oran}): alacak ${tlYaz(r.alacakToplam)}, borç ${tlYaz(r.borcToplam)} TL`, kaynakBelge: `REESKONT-${g.tarih}`, satirlar: r.satirlar }, kim);
    const iptal = defter.kaydet({ tarih: ertesi, aciklama: `Reeskontun iptali (yeni dönem açılışı) #${fis.yevmiyeNo}`, kaynakBelge: `REESKONT-IPTAL-${g.tarih}`,
      satirlar: r.satirlar.map(s => ({ ...s, borc: s.alacak, alacak: s.borc })) }, kim);
    return { sonuc: r, fis, iptal };
  });
}
