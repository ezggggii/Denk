import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { turkiyeGunu } from '../genel/tarih.ts';
import { MUSTAHSIL_STOPAJ, type MustahsilKalemTuru } from '../cekirdek/kurallar.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { nakitHesapOku } from '../kartlar/nakit.ts';
import { stopajKaydet } from '../vergi/muhtasar.ts';

/**
 * Müstahsil makbuzu ve e-Müstahsil makbuzu (hizmet: belge.mustahsil; VUK 235, GVK 94/11, VUK GT 509 V.5).
 *
 * Defter tutan tüccar ya da çiftçi, gerçek usulde vergilendirilmeyen çiftçiden ürün aldığında (ya da zirai hizmet
 * satın aldığında) bedeli öderken müstahsil makbuzu düzenler ve gelir vergisi kesintisi yapar. KDV yoktur.
 *
 * - Kesinti oranı ürün türüne ve borsa tescili olup olmadığına göre kural tablosundan (MUSTAHSIL_STOPAJ).
 * - Diğer kesintiler (mera fonu, borsa tescil ücreti, SGK prim kesintisi) kullanıcı tutar olarak girer; oranları
 *   kural tablosuna alınmadı, SMMM'ye sorulacak (SORULACAKLAR).
 * - Kayıt: Borç 153 (ya da seçilen hesap) brüt; Alacak 360 gelir vergisi kesintisi ve mera fonu, 336 borsa tescil ücreti,
 *   361 SGK prim kesintisi; kalan net tutar kasa/bankadan ödenir ya da çiftçinin carisine (320) alacak yazılır.
 * - Kesinti muhtasar listesine "zirai-urun" olarak düşer.
 * - e-Müstahsil (VUK GT 509 V.5.5, GİB e-MM teknik kılavuzu V1.1, 22.05.2026): 05.11.2026'dan itibaren çiftçinin
 *   ıslak imzası yerine telefonuna gönderilen SMS kodu, telefon numarası ve SMS hizmeti veren uygulamanın bilgisi
 *   belgede yer alır. Bu yüzden e-MM'de SMS doğrulaması zorunlu tutulur (makbuz.ts).
 * - Numara GİB biçiminde: 3 karakter seri + yıl + 9 hane (MMK2026000000001).
 */
export interface MustahsilKalemi { aciklama: string; miktar: string; birim: string; birimFiyat: Kurus }
export interface MustahsilGirdisi {
  /** Çiftçinin cari kartı (tedarikçi, T.C. kimlik numaralı) */
  cariKodu: string;
  tarih: string;
  kalemler: MustahsilKalemi[];
  tur: MustahsilKalemTuru;
  /** Ürün ticaret borsasında tescil ettirildi mi (indirimli oran) */
  borsaTescili: boolean;
  kesintiler?: { meraFonu?: Kurus; borsaTescilUcreti?: Kurus; sgkPrim?: Kurus };
  /** Ödendiği kasa/banka (K01, B01). Verilmezse çiftçinin carisine borç yazılır. */
  odemeHesabi?: string;
  /** Alınan malın yazılacağı hesap; varsayılan 153 Ticari Mallar */
  hesap?: string;
  seri?: string;
}

export interface Mustahsil {
  no: string; cariKodu: string; ciftci: string; tckn: string; tarih: string; tur: MustahsilKalemTuru; borsaTescili: boolean;
  kalemler: (MustahsilKalemi & { tutar: Kurus })[];
  brut: Kurus; stopajOrani: number; stopaj: Kurus; meraFonu: Kurus; borsaTescilUcreti: Kurus; sgkPrim: Kurus; net: Kurus;
  yevmiyeNo: number; odemeHesabi?: string;
}

const KART = 'mustahsil';
export const mustahsilOku = (depo: TamDepo, no: string) => depo.kart<Mustahsil>(KART, no);
export const mustahsiller = (depo: TamDepo) => depo.kartlar<Mustahsil>(KART);

const OLCEK = 10_000n;
function kalemTutari(k: MustahsilKalemi): Kurus {
  if (!/^\d+(\.\d{1,4})?$/.test(k.miktar)) throw new DefterHatasi('MIKTAR', `Miktar hatalı: ${k.miktar}`);
  if (k.birimFiyat <= 0n) throw new DefterHatasi('TUTAR', 'Birim fiyat pozitif olmalı');
  const [t, kes = ''] = k.miktar.split('.');
  const m = BigInt(t!) * OLCEK + BigInt((kes + '0000').slice(0, 4));
  // "00", "0.0" gibi yazımlar da sıfırdır; sıfır tutarlı kalem oluşmasın.
  if (m === 0n) throw new DefterHatasi('MIKTAR', `Miktar hatalı: ${k.miktar}`);
  return (m * k.birimFiyat + OLCEK / 2n) / OLCEK;
}

/** Brüt tutardan kesintileri ve çiftçiye ödenecek net tutarı hesaplar. */
/** Muhtasar ödeme tür kodu: [borsada tescilli, tescilsiz] (MUHSGK_22_Kodlar 091-096; GVK 94/11). */
export const MUHTASAR_ZIRAI_KODU: Readonly<Record<MustahsilKalemTuru, readonly [string, string]>> = {
  hayvansal: ['091', '092'], bitkisel: ['093', '094'], 'orman-hizmeti': ['095', '095'], 'zirai-hizmet': ['096', '096'],
};
export function mustahsilHesapla(g: Pick<MustahsilGirdisi, 'kalemler' | 'tur' | 'borsaTescili' | 'kesintiler' | 'tarih'>) {
  if (!g.kalemler.length) throw new DefterHatasi('KALEM', 'Makbuzda en az bir kalem olmalı');
  const kalemler = g.kalemler.map(k => ({ ...k, tutar: kalemTutari(k) }));
  const brut = kalemler.reduce((a, k) => a + k.tutar, 0n);
  const o = MUSTAHSIL_STOPAJ.gecerli(g.tarih).deger.get(g.tur);
  if (!o) throw new DefterHatasi('TUR', `Ürün türü bilinmiyor: ${g.tur}`);
  if (g.borsaTescili && o.borsa === null) throw new DefterHatasi('BORSA', 'Hizmet alımlarında borsa tescili olmaz');
  const stopajOrani = g.borsaTescili ? o.borsa! : o.normal;
  const stopaj = oranla(brut, BigInt(stopajOrani * 100), 10_000n);
  const meraFonu = g.kesintiler?.meraFonu ?? 0n, borsaTescilUcreti = g.kesintiler?.borsaTescilUcreti ?? 0n, sgkPrim = g.kesintiler?.sgkPrim ?? 0n;
  if ([meraFonu, borsaTescilUcreti, sgkPrim].some(x => x < 0n)) throw new DefterHatasi('TUTAR', 'Kesinti tutarı negatif olamaz');
  const net = brut - stopaj - meraFonu - borsaTescilUcreti - sgkPrim;
  if (net <= 0n) throw new DefterHatasi('TUTAR', 'Kesintiler brüt tutarı aşıyor');
  return { kalemler, brut, stopajOrani, stopaj, meraFonu, borsaTescilUcreti, sgkPrim, net };
}

export function mustahsilDuzenle(depo: TamDepo, defter: Defter, g: MustahsilGirdisi, kim: Kullanici, simdi = new Date()): { makbuz: Mustahsil; fis: Fis } {
  // Satış faturasındaki kurallar: geçerli biçim, ileri tarih yok.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${g.tarih}`);
  if (g.tarih > turkiyeGunu(simdi)) throw new DefterHatasi('TARIH', 'İleri tarihli makbuz düzenlenemez');
  const cari = cariOku(depo, g.cariKodu);
  if (!cari) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${g.cariKodu}`);
  if (!cari.vergiNo || cari.vergiNo.length !== 11) throw new DefterHatasi('KIMLIK', 'Müstahsil makbuzu gerçek kişi çiftçiye düzenlenir; T.C. kimlik numarası zorunlu');
  if (g.kalemler.some(k => !k.aciklama.trim())) throw new DefterHatasi('ACIKLAMA', 'Her kalemde ürünün adı yazılmalı');
  const h = mustahsilHesapla(g);
  let alacakHesabi: string;
  if (g.odemeHesabi) {
    const n = nakitHesapOku(depo, g.odemeHesabi);
    if (!n) throw new DefterHatasi('BULUNAMADI', `Kasa/banka yok: ${g.odemeHesabi}`);
    if (n.paraBirimi !== 'TRY') throw new DefterHatasi('DOVIZ', 'Müstahsil makbuzu Türk lirası ödenir');
    alacakHesabi = n.hesap;
  } else {
    if (!cari.borcHesabi) throw new DefterHatasi('CARI_TUR', `${cari.kod} tedarikçi değil`);
    alacakHesabi = cari.borcHesabi;
  }
  const seri = g.seri ?? 'MMK';
  if (!/^[A-Z0-9]{3}$/.test(seri)) throw new DefterHatasi('SERI', 'Seri 3 büyük harf ya da rakam olmalı');
  const yil = g.tarih.slice(0, 4);
  // Tarih sırası: sonraki numaralı makbuz önceki tarihi taşıyamaz.
  const son = mustahsiller(depo).filter(m => m.no.startsWith(seri + yil)).sort((a, b) => a.no.localeCompare(b.no)).at(-1);
  if (son && g.tarih < son.tarih) throw new DefterHatasi('TARIH_SIRASI', `${seri} serisinin son makbuzu ${son.no} ${son.tarih} tarihli; daha önceki tarihe makbuz düzenlenemez`);
  return depo.islemde(() => {
    const no = `${seri}${yil}${String(depo.seriSonraki(`mustahsil-${seri}-${yil}`)).padStart(9, '0')}`;
    const satirlar = [
      { hesap: g.hesap ?? '153', borc: h.brut, alacak: 0n, aciklama: `${no} müstahsil alımı` },
      ...(h.stopaj ? [{ hesap: '360', borc: 0n, alacak: h.stopaj, aciklama: `${no} gelir vergisi kesintisi %${h.stopajOrani}` }] : []),
      ...(h.meraFonu ? [{ hesap: '360', borc: 0n, alacak: h.meraFonu, aciklama: `${no} mera fonu` }] : []),
      ...(h.borsaTescilUcreti ? [{ hesap: '339', borc: 0n, alacak: h.borsaTescilUcreti, aciklama: `${no} borsa tescil ücreti` }] : []),
      ...(h.sgkPrim ? [{ hesap: '361', borc: 0n, alacak: h.sgkPrim, aciklama: `${no} SGK prim kesintisi` }] : []),
      { hesap: alacakHesabi, borc: 0n, alacak: h.net, aciklama: `${no} ${cari.unvan}` },
    ];
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `Müstahsil makbuzu ${no} · ${cari.unvan}`, kaynakBelge: no, satirlar }, kim);
    if (h.stopaj) stopajKaydet(depo, { tarih: g.tarih, tur: 'zirai-urun', aliciAd: cari.unvan, aliciVkn: cari.vergiNo!, brut: h.brut, stopaj: h.stopaj, yevmiyeNo: fis.yevmiyeNo, muhtasarKodu: MUHTASAR_ZIRAI_KODU[g.tur][g.borsaTescili ? 0 : 1], belgeTuru: '2', belgeNo: no });
    const makbuz: Mustahsil = {
      no, cariKodu: cari.kod, ciftci: cari.unvan, tckn: cari.vergiNo!, tarih: g.tarih, tur: g.tur, borsaTescili: g.borsaTescili, kalemler: h.kalemler,
      brut: h.brut, stopajOrani: h.stopajOrani, stopaj: h.stopaj, meraFonu: h.meraFonu, borsaTescilUcreti: h.borsaTescilUcreti, sgkPrim: h.sgkPrim, net: h.net,
      yevmiyeNo: fis.yevmiyeNo, ...(g.odemeHesabi ? { odemeHesabi: g.odemeHesabi } : {}),
    };
    depo.kartYaz(KART, no, makbuz);
    return { makbuz, fis };
  });
}
