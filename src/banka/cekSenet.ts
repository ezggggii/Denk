import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { nakitHesapOku, tlNakitDenetle } from '../kartlar/nakit.ts';

/**
 * Çek ve senet (hizmet: banka.cek-senet; 5941 Çek Kanunu, TTK kıymetli evrak).
 *
 * Alınan çek:   portföyde (101.01) → tahsile verildi (101.02) → tahsil edildi (102) | ciro edildi (320) | karşılıksız (120'ye geri, 128 önerisi)
 * Verilen çek:  verildi (103) → ödendi (102)
 * Alacak senedi: portföyde (121) → tahsil (100/102) | ciro (320) | protestolu (128 önerisi)
 * Borç senedi:   verildi (321) → ödendi (100/102)
 * Her durum değişikliği bir fiş yazar ve geçmişe eklenir. Çek geri dönülemez bir durumdan (tahsil, ödendi) çıkamaz.
 * Yanlış girilen son adım geri alınabilir (evrakGeriAl): fişi ters kayıtla iptal edilir, evrak önceki durumuna döner;
 * yalnız giriş adımı kalmışsa evrak "iptal" olur. Hiçbir fiş silinmez.
 * Karekodlu çekte karekod bilgisi saklanır (5941 sayılı Kanun ve TCMB karekod düzenlemesi).
 */
export type EvrakTuru = 'alinan-cek' | 'verilen-cek' | 'alacak-senedi' | 'borc-senedi';
export type EvrakDurumu = 'portfoy' | 'tahsilde' | 'tahsil-edildi' | 'ciro-edildi' | 'karsiliksiz' | 'verildi' | 'odendi' | 'protestolu' | 'iptal';

export interface Evrak {
  no: string; tur: EvrakTuru; seriNo: string; cariKodu: string; tutar: Kurus; vade: string; duzenlemeTarihi: string;
  banka?: string; sube?: string; hesapNo?: string; karekod?: string; borclu?: string;
  durum: EvrakDurumu; hesap: string;
  gecmis: { tarih: string; durum: EvrakDurumu; yevmiyeNo: number; aciklama?: string }[];
  /** Geri alınan adımlar: hangi fiş, hangi ters kayıtla, neden */
  geriAlinan?: { tarih: string; durum: EvrakDurumu; yevmiyeNo: number; tersNo: number; gerekce: string }[];
}

const KART = 'evrak';
const HESAP: Record<EvrakTuru, string> = { 'alinan-cek': '101.01', 'verilen-cek': '103', 'alacak-senedi': '121', 'borc-senedi': '321' };
export const evrakOku = (depo: TamDepo, no: string) => depo.kart<Evrak>(KART, no);
export const evraklar = (depo: TamDepo, tur?: EvrakTuru, durum?: EvrakDurumu) => depo.kartlar<Evrak>(KART).filter(e => (!tur || e.tur === tur) && (!durum || e.durum === durum));

export interface EvrakGirdisi { tur: EvrakTuru; seriNo: string; cariKodu: string; tutar: Kurus; vade: string; tarih: string; banka?: string; sube?: string; hesapNo?: string; karekod?: string; borclu?: string }

/** Çek/senet girişi: alınan evrak cariyi alacaklandırır, verilen evrak cariyi borçlandırır. */
export function evrakGir(depo: TamDepo, defter: Defter, g: EvrakGirdisi, kim: Kullanici): { evrak: Evrak; fis: Fis } {
  const c = cariOku(depo, g.cariKodu);
  if (!c) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${g.cariKodu}`);
  if (g.tutar <= 0n) throw new DefterHatasi('TUTAR', 'Tutar pozitif olmalı');
  if (!g.seriNo.trim()) throw new DefterHatasi('EVRAK', 'Seri/çek numarası zorunlu');
  if (g.vade < g.tarih) throw new DefterHatasi('TARIH', 'Vade düzenleme tarihinden önce olamaz');
  if (evraklar(depo, g.tur).some(e => e.seriNo === g.seriNo && e.banka === g.banka && e.durum !== 'iptal')) throw new DefterHatasi('TEKRAR', `${g.seriNo} numaralı evrak zaten kayıtlı`);
  const alinan = g.tur === 'alinan-cek' || g.tur === 'alacak-senedi';
  const cariHesap = alinan ? c.alacakHesabi : c.borcHesabi;
  if (!cariHesap) throw new DefterHatasi('CARI_TUR', `${c.kod} ${alinan ? 'müşteri' : 'tedarikçi'} değil`);
  const hesap = HESAP[g.tur];
  return depo.islemde(() => {
    const no = `${g.tur === 'alinan-cek' ? 'AC' : g.tur === 'verilen-cek' ? 'VC' : g.tur === 'alacak-senedi' ? 'AS' : 'BS'}${String(depo.seriSonraki(`evrak-${g.tur}`)).padStart(6, '0')}`;
    const satirlar: FisSatiri[] = alinan
      ? [{ hesap, borc: g.tutar, alacak: 0n, aciklama: g.seriNo }, { hesap: cariHesap, borc: 0n, alacak: g.tutar }]
      : [{ hesap: cariHesap, borc: g.tutar, alacak: 0n }, { hesap, borc: 0n, alacak: g.tutar, aciklama: g.seriNo }];
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `${{ 'alinan-cek': 'Alınan çek', 'verilen-cek': 'Verilen çek', 'alacak-senedi': 'Alacak senedi', 'borc-senedi': 'Borç senedi' }[g.tur]} ${g.seriNo} · ${c.unvan} · vade ${g.vade}`, kaynakBelge: no, satirlar }, kim);
    const durum: EvrakDurumu = alinan ? 'portfoy' : 'verildi';
    const evrak: Evrak = { ...g, no, durum, hesap, duzenlemeTarihi: g.tarih, gecmis: [{ tarih: g.tarih, durum, yevmiyeNo: fis.yevmiyeNo }] } as Evrak;
    delete (evrak as any).tarih;
    depo.kartYaz(KART, no, evrak);
    return { evrak, fis };
  });
}

const GECIS: Record<EvrakDurumu, EvrakDurumu[]> = {
  portfoy: ['tahsilde', 'tahsil-edildi', 'ciro-edildi', 'karsiliksiz', 'protestolu'],
  tahsilde: ['tahsil-edildi', 'karsiliksiz', 'portfoy'],
  verildi: ['odendi'],
  'tahsil-edildi': [], 'ciro-edildi': [], karsiliksiz: [], odendi: [], protestolu: [], iptal: [],
};

/** Evrakın bir durumdayken durduğu hesap (geri almada önceki duruma dönerken). */
function durumHesabi(tur: EvrakTuru, durum: EvrakDurumu): string {
  if (durum === 'tahsilde') return tur === 'alacak-senedi' ? '121.02' : '101.02';
  return HESAP[tur];
}

export interface DurumGirdisi {
  durum: EvrakDurumu; tarih: string;
  /** Tahsil/ödeme: kasa/banka kodu (K01, B01). Ciro: ciro edilen tedarikçinin cari kodu. */
  karsi?: string;
  /** Tahsil/ödemede banka masrafı (653) */
  masraf?: Kurus;
  aciklama?: string;
}

/** Evrakın durumunu değiştirir ve muhasebe fişini yazar. */
export function evrakDurumu(depo: TamDepo, defter: Defter, no: string, g: DurumGirdisi, kim: Kullanici): { evrak: Evrak; fis: Fis } {
  const e = evrakOku(depo, no);
  if (!e) throw new DefterHatasi('BULUNAMADI', `Evrak yok: ${no}`);
  if (!GECIS[e.durum].includes(g.durum)) throw new DefterHatasi('DURUM', `${e.durum} durumundaki evrak ${g.durum} yapılamaz`);
  if (g.tarih < e.gecmis.at(-1)!.tarih) throw new DefterHatasi('TARIH', 'Durum tarihi son hareketten önce olamaz');
  const masraf = g.masraf ?? 0n;
  if (masraf < 0n || masraf >= e.tutar) throw new DefterHatasi('TUTAR', 'Masraf hatalı');
  const cari = cariOku(depo, e.cariKodu)!;
  // cikis: ödemede kasadan çıkan tutar; kasa eksiye düşmemeli. Satırlar yalnız TL olduğundan dövizli hesap kabul edilmez.
  const nakit = (cikis?: Kurus) => {
    const n = g.karsi && nakitHesapOku(depo, g.karsi);
    if (!n) throw new DefterHatasi('KARSI', 'Kasa/banka hesabı belirtilmeli');
    tlNakitDenetle(depo, n, cikis === undefined ? undefined : { tarih: g.tarih, tutar: cikis });
    return n.hesap;
  };
  // Senet tahsile verilince 121 altında kalır (121.02), çek 101.02'ye geçer; portföye dönüşte giriş hesabına döner.
  const senet = e.tur === 'alacak-senedi';
  let satirlar: FisSatiri[];
  let yeniHesap = e.hesap;
  switch (g.durum) {
    case 'tahsilde': yeniHesap = senet ? '121.02' : '101.02'; satirlar = [{ hesap: yeniHesap, borc: e.tutar, alacak: 0n }, { hesap: e.hesap, borc: 0n, alacak: e.tutar }]; break;
    case 'portfoy': yeniHesap = senet ? HESAP['alacak-senedi'] : '101.01'; satirlar = [{ hesap: yeniHesap, borc: e.tutar, alacak: 0n }, { hesap: e.hesap, borc: 0n, alacak: e.tutar }]; break;
    case 'tahsil-edildi': {
      const n = nakit();
      satirlar = [{ hesap: n, borc: e.tutar - masraf, alacak: 0n }, ...(masraf ? [{ hesap: '653', borc: masraf, alacak: 0n, aciklama: 'Tahsil masrafı' }] : []), { hesap: e.hesap, borc: 0n, alacak: e.tutar }];
      break;
    }
    case 'odendi': {
      const n = nakit(e.tutar + masraf);
      satirlar = [{ hesap: e.hesap, borc: e.tutar, alacak: 0n }, ...(masraf ? [{ hesap: '653', borc: masraf, alacak: 0n }] : []), { hesap: n, borc: 0n, alacak: e.tutar + masraf }];
      break;
    }
    case 'ciro-edildi': {
      const t = g.karsi ? cariOku(depo, g.karsi) : undefined;
      if (!t?.borcHesabi) throw new DefterHatasi('KARSI', 'Ciro edilecek tedarikçi carisi belirtilmeli');
      satirlar = [{ hesap: t.borcHesabi, borc: e.tutar, alacak: 0n, aciklama: `Ciro ${e.seriNo}` }, { hesap: e.hesap, borc: 0n, alacak: e.tutar }];
      break;
    }
    case 'karsiliksiz': case 'protestolu':
      // Alacak cariye geri yazılır; şüpheli alacak (128) karşılığı dava/icra şartı oluşunca ayrıca ayrılır (VUK 323).
      satirlar = [{ hesap: cari.alacakHesabi!, borc: e.tutar, alacak: 0n, aciklama: `${g.durum === 'karsiliksiz' ? 'Karşılıksız çek' : 'Protestolu senet'} ${e.seriNo}` }, { hesap: e.hesap, borc: 0n, alacak: e.tutar }];
      break;
    default: throw new DefterHatasi('DURUM', g.durum);
  }
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: `${e.seriNo} · ${g.durum}${g.aciklama ? ` · ${g.aciklama}` : ''}`, kaynakBelge: e.no, satirlar }, kim);
    const yeni: Evrak = { ...e, durum: g.durum, hesap: yeniHesap, gecmis: [...e.gecmis, { tarih: g.tarih, durum: g.durum, yevmiyeNo: fis.yevmiyeNo, ...(g.aciklama ? { aciklama: g.aciklama } : {}) }] };
    depo.kartYaz(KART, e.no, yeni);
    return { evrak: yeni, fis };
  });
}

/**
 * Evrakın son adımını geri alır (yanlış tahsil, yanlış ciro, yanlış giriş): son adımın fişi ters kayıtla iptal edilir
 * ve evrak önceki durumuna döner. Yalnız giriş adımı varsa evrak "iptal" olur (aynı numara yeniden girilebilir).
 * Geri alma tarihi son adımın tarihinden önce olamaz.
 */
export function evrakGeriAl(depo: TamDepo, defter: Defter, no: string, tarih: string, gerekce: string, kim: Kullanici): { evrak: Evrak; fis: Fis } {
  const e = evrakOku(depo, no);
  if (!e) throw new DefterHatasi('BULUNAMADI', `Evrak yok: ${no}`);
  if (e.durum === 'iptal') throw new DefterHatasi('DURUM', 'Evrak zaten iptal');
  if (!gerekce.trim()) throw new DefterHatasi('GEREKCE', 'Geri almak için gerekçe zorunlu');
  const son = e.gecmis.at(-1)!;
  if (tarih < son.tarih) throw new DefterHatasi('TARIH', 'Geri alma tarihi son adımın tarihinden önce olamaz');
  return depo.islemde(() => {
    const fis = defter.tersKayit(son.yevmiyeNo, tarih, `${e.seriNo} ${son.durum} geri alındı: ${gerekce}`, kim);
    const kalan = e.gecmis.slice(0, -1);
    const onceki = kalan.at(-1);
    const yeni: Evrak = {
      ...e, gecmis: kalan.length ? kalan : e.gecmis,
      durum: onceki ? onceki.durum : 'iptal', hesap: onceki ? durumHesabi(e.tur, onceki.durum) : e.hesap,
      geriAlinan: [...(e.geriAlinan ?? []), { tarih, durum: son.durum, yevmiyeNo: son.yevmiyeNo, tersNo: fis.yevmiyeNo, gerekce }],
    };
    depo.kartYaz(KART, e.no, yeni);
    return { evrak: yeni, fis };
  });
}

/** Vadesi yaklaşan/geçen evrak listesi (bildirim ve nakit akışı için). */
export function vadeListesi(depo: TamDepo, bugun: string, gun = 7) {
  const sinir = new Date(Date.parse(bugun) + gun * 86_400_000).toISOString().slice(0, 10);
  const acik = evraklar(depo).filter(e => ['portfoy', 'tahsilde', 'verildi'].includes(e.durum));
  return { gecmis: acik.filter(e => e.vade < bugun), yaklasan: acik.filter(e => e.vade >= bugun && e.vade <= sinir) };
}
