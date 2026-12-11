import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { STOPAJ_ORANLARI, kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { nakitHesapOku } from '../kartlar/nakit.ts';
import { PESIN_KESINTI } from '../vergi/beyanname.ts';

/**
 * Serbest meslek makbuzu ve e-SMM (hizmet: belge.smm; VUK 236, GVK 65-68, GVK 94, VUK GT 509).
 *
 * - Makbuz ücret tahsil edildiğinde düzenlenir (tahsil esası, GVK 67); bu yüzden tahsil hesabı (kasa/banka) zorunludur,
 *   ya da müşteri carisine borç yazılır ve tahsil ayrıca kaydedilir (kazanç defteri bunu uyarır).
 * - Alıcı vergi kesintisi yapmakla yükümlüyse (şirket, bilanço esası tacir, kamu) brüt ücret üzerinden %20 stopaj
 *   kesilir; kesilen vergi 193.02 (Peşin Ödenen Vergiler, kesinti yoluyla) hesabına alınır ve yıllık beyanda mahsup edilir.
 * - KDV brüt ücret üzerinden hesaplanır; stopaj KDV'den kesilmez.
 * - Numara GİB biçimindedir (SMM2026000000001); seri yıl içinde atlamaz.
 */
export interface SmmGirdisi {
  cariKodu: string;
  tarih: string;
  aciklama: string;
  /** KDV hariç brüt ücret (kuruş) */
  brut: Kurus;
  kdvOrani: bigint;
  /** Alıcı gelir vergisi kesintisi yapıyor mu (tüzel kişi, bilanço esası tacir) */
  stopajVar: boolean;
  /** Tahsil edildiği kasa/banka hesabı kodu (K01, B01). Verilmezse müşteri carisine borç yazılır. */
  tahsilHesabi?: string;
  seri?: string;
}

export interface Smm {
  no: string; cariKodu: string; cariUnvan: string; tarih: string; aciklama: string;
  brut: Kurus; stopaj: Kurus; kdv: Kurus; netTahsil: Kurus; yevmiyeNo: number; tahsilHesabi?: string;
  /** KDV ve stopaj oranı (yüzde). e-SMM'de yazılır; eski kayıtlarda yoksa tutarlardan bulunur. */
  kdvOrani?: bigint; stopajOrani?: number;
}

const KART = 'smm';
export const smmOku = (depo: TamDepo, no: string) => depo.kart<Smm>(KART, no);
export const smmler = (depo: TamDepo) => depo.kartlar<Smm>(KART);

/** Brüt ücretten stopaj, KDV ve net tahsilatı hesaplar. */
export function smmHesapla(brut: Kurus, kdvOrani: bigint, stopajVar: boolean, tarih: string) {
  if (brut <= 0n) throw new DefterHatasi('TUTAR', 'Brüt ücret pozitif olmalı');
  if (!kdvOraniGecerliMi(tarih, kdvOrani)) throw new DefterHatasi('KDV_ORANI', `%${kdvOrani} KDV oranı geçerli değil`);
  const oran = STOPAJ_ORANLARI.gecerli(tarih).deger.get('serbest-meslek')!;
  const stopaj = stopajVar ? oranla(brut, BigInt(oran), 100n) : 0n;
  const kdv = oranla(brut, kdvOrani, 100n);
  return { brut, stopaj, kdv, netTahsil: brut - stopaj + kdv, stopajOrani: stopajVar ? oran : 0 };
}

/** Brüt ücreti net tutardan bulur (müşteri "elime şu kadar geçsin" dediğinde). Yuvarlamada net kuruşu kuruşuna tutturulur. */
export function smmNettenBrut(net: Kurus, kdvOrani: bigint, stopajVar: boolean, tarih: string): Kurus {
  const oran = stopajVar ? BigInt(STOPAJ_ORANLARI.gecerli(tarih).deger.get('serbest-meslek')!) : 0n;
  let brut = oranla(net, 100n, 100n - oran + kdvOrani);
  for (let i = 0; i < 5 && smmHesapla(brut, kdvOrani, stopajVar, tarih).netTahsil !== net; i++) brut += smmHesapla(brut, kdvOrani, stopajVar, tarih).netTahsil < net ? 1n : -1n;
  return brut;
}

export function smmDuzenle(depo: TamDepo, defter: Defter, g: SmmGirdisi, kim: Kullanici, simdi = new Date()): { smm: Smm; fis: Fis } {
  // Satış faturasındaki kurallar: geçerli biçim, ileri tarih yok (makbuz tahsilde düzenlenir).
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${g.tarih}`);
  if (g.tarih > turkiyeGunu(simdi)) throw new DefterHatasi('TARIH', 'İleri tarihli makbuz düzenlenemez');
  const cari = cariOku(depo, g.cariKodu);
  if (!cari) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${g.cariKodu}`);
  if (!g.aciklama.trim()) throw new DefterHatasi('ACIKLAMA', 'Makbuzda yapılan işin açıklaması zorunlu');
  const h = smmHesapla(g.brut, g.kdvOrani, g.stopajVar, g.tarih);
  if (g.stopajVar && cari.kimlikTuru === 'tckn') throw new DefterHatasi('STOPAJ', 'Gerçek kişi (nihai tüketici) alıcı vergi kesintisi yapmaz; stopaj seçilemez');
  let borcHesabi: string;
  if (g.tahsilHesabi) {
    const n = nakitHesapOku(depo, g.tahsilHesabi);
    if (!n) throw new DefterHatasi('BULUNAMADI', `Kasa/banka yok: ${g.tahsilHesabi}`);
    if (n.paraBirimi !== 'TRY') throw new DefterHatasi('DOVIZ', 'Dövizli makbuz henüz desteklenmiyor');
    borcHesabi = n.hesap;
  } else {
    if (!cari.alacakHesabi) throw new DefterHatasi('CARI_TUR', `${cari.kod} müşteri değil`);
    borcHesabi = cari.alacakHesabi;
  }
  const seri = g.seri ?? 'SMM';
  const yil = g.tarih.slice(0, 4);
  // Tarih sırası: sonraki numaralı makbuz önceki tarihi taşıyamaz.
  const son = smmler(depo).filter(m => m.no.length === seri.length + 13 && m.no.startsWith(seri + yil)).sort((a, b) => a.no.localeCompare(b.no)).at(-1);
  if (son && g.tarih < son.tarih) throw new DefterHatasi('TARIH_SIRASI', `${seri} serisinin son makbuzu ${son.no} ${son.tarih} tarihli; daha önceki tarihe makbuz düzenlenemez`);
  return depo.islemde(() => {
    const no = `${seri}${yil}${String(depo.seriSonraki(`smm-${seri}-${yil}`)).padStart(9, '0')}`;
    const satirlar = [
      { hesap: borcHesabi, borc: h.netTahsil, alacak: 0n, aciklama: no },
      ...(h.stopaj ? [{ hesap: PESIN_KESINTI, borc: h.stopaj, alacak: 0n, aciklama: `${no} gelir vergisi stopajı %${h.stopajOrani}` }] : []),
      { hesap: '600', borc: 0n, alacak: h.brut, aciklama: no },
      ...(h.kdv ? [{ hesap: `391.${g.kdvOrani.toString().padStart(2, '0')}`, borc: 0n, alacak: h.kdv, aciklama: `%${g.kdvOrani} KDV`, kdvMatrahi: h.brut }] : []),
    ];
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Serbest meslek makbuzu ${no} · ${cari.unvan}`, kaynakBelge: no, satirlar }, kim);
    const smm: Smm = { no, cariKodu: cari.kod, cariUnvan: cari.unvan, tarih: g.tarih, aciklama: g.aciklama, brut: h.brut, stopaj: h.stopaj, kdv: h.kdv, netTahsil: h.netTahsil, kdvOrani: g.kdvOrani, stopajOrani: h.stopajOrani, yevmiyeNo: fis.yevmiyeNo, ...(g.tahsilHesabi ? { tahsilHesabi: g.tahsilHesabi } : {}) };
    depo.kartYaz(KART, no, smm);
    return { smm, fis };
  });
}
