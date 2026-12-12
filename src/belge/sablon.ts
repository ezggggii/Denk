import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { BINEK_OTO, STOPAJ_ORANLARI, kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { kdvAyir, oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { stopajKaydet } from '../vergi/muhtasar.ts';

/**
 * Gider şablonları (hizmet: belge.sablon). Şablon = hazır gider hesabı + KDV + kısıtlama/stopaj kuralları.
 *
 * - Binek otomobil (GVK 40/5, KVK 11/1-ğ): giderin giderOrani kadarı (2026: %70) indirilir, kalan KKEG olarak
 *   689 hesabına ayrı satırda yazılır; KDV'nin aynı oranı indirilecek KDV, kalanı da KKEG. Binek oto kirasında aylık
 *   kira sınırını aşan kısım ayrıca KKEG'dir. Sınır ve oran kural tablosundan.
 * - İşyeri kirası (GVK 94/5-a): gerçek kişiden kiralanan işyerinde brüt kira üzerinden %20 stopaj kesilir;
 *   stopaj 360 Ödenecek Vergi ve Fonlar'a, net kira ödeme hesabına (kasa/banka/336) yazılır. KDV yok.
 * - Şablon yalnız fiş önerisi üretir; kayıt kullanıcı (ya da onaylı otomatik onay limiti) ile kesinleşir.
 */
export type SablonTuru = 'genel' | 'serbest-meslek-alimi' | 'akaryakit-binek' | 'binek-kira' | 'binek-gider' | 'isyeri-kirasi-stopajli' | 'elektrik-su-dogalgaz' | 'telefon-internet' | 'mutfak' | 'kirtasiye';

export interface GiderSablonu {
  kod: string;
  ad: string;
  tur: SablonTuru;
  giderHesabi: string;
  kdvOrani: bigint;
  aciklama: string;
}

export const HAZIR_SABLONLAR: readonly GiderSablonu[] = [
  { kod: 'AKARYAKIT', ad: 'Akaryakıt (binek otomobil)', tur: 'akaryakit-binek', giderHesabi: '770', kdvOrani: 20n, aciklama: 'Binek otomobil kısıtlaması uygulanır' },
  { kod: 'BINEK-KIRA', ad: 'Binek otomobil kirası', tur: 'binek-kira', giderHesabi: '770', kdvOrani: 20n, aciklama: 'Aylık kira sınırı ve %70 kuralı' },
  { kod: 'BINEK-BAKIM', ad: 'Binek otomobil bakım, sigorta, otopark', tur: 'binek-gider', giderHesabi: '770', kdvOrani: 20n, aciklama: 'Binek otomobil kısıtlaması uygulanır' },
  { kod: 'KIRA', ad: 'İşyeri kirası (gerçek kişiden)', tur: 'isyeri-kirasi-stopajli', giderHesabi: '770', kdvOrani: 0n, aciklama: 'Brüt kira üzerinden stopaj' },
  { kod: 'AVUKAT-SMMM', ad: 'Serbest meslek hizmeti alımı (avukat, mali müşavir...)', tur: 'serbest-meslek-alimi', giderHesabi: '770', kdvOrani: 20n, aciklama: 'Brüt ücretten %20 stopaj kesilir' },
  { kod: 'ELEKTRIK', ad: 'Elektrik, su, doğalgaz', tur: 'elektrik-su-dogalgaz', giderHesabi: '770', kdvOrani: 20n, aciklama: '' },
  { kod: 'TELEFON', ad: 'Telefon ve internet', tur: 'telefon-internet', giderHesabi: '770', kdvOrani: 20n, aciklama: '' },
  { kod: 'MUTFAK', ad: 'Mutfak malzemesi (personel)', tur: 'mutfak', giderHesabi: '770', kdvOrani: 10n, aciklama: '' },
  { kod: 'KIRTASIYE', ad: 'Kırtasiye', tur: 'kirtasiye', giderHesabi: '770', kdvOrani: 20n, aciklama: '' },
];

const KART = 'gider-sablonu';
export const sablonlar = (depo: TamDepo): GiderSablonu[] => [...HAZIR_SABLONLAR, ...depo.kartlar<GiderSablonu>(KART)];
export const sablonOku = (depo: TamDepo, kod: string) => sablonlar(depo).find(s => s.kod === kod);

/** Mali müşavir firmaya özel şablon açabilir. */
export function sablonEkle(depo: TamDepo, s: GiderSablonu, kim: Kullanici) {
  if (kim.rol !== 'mali-musavir' && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Şablonu mali müşavir veya işletme sahibi ekler');
  if (!/^[A-Z0-9-]{2,20}$/.test(s.kod)) throw new DefterHatasi('SABLON', `Şablon kodu hatalı: ${s.kod}`);
  if (sablonOku(depo, s.kod)) throw new DefterHatasi('TEKRAR', `${s.kod} şablonu zaten var`);
  if (!anaHesap(s.giderHesabi)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${s.giderHesabi}`);
  depo.kartYaz(KART, s.kod, s);
}

export interface SablonGirdisi {
  sablon: string;
  tarih: string;
  /** Belgedeki KDV dahil toplam (kira şablonunda brüt kira) */
  tutar: Kurus;
  /** Ödeme/borç hesabı: 100.01, 102.01, 320.0003, 336 */
  karsiHesap: string;
  belgeNo: string;
  /** Binek kira şablonunda kiranın kaç aylık olduğu (sınır aylık uygulanır) */
  ay?: number;
  /** Stopajlı ödemede alıcı (muhtasar listesi için) */
  alici?: { ad: string; vkn?: string; adres?: string };
}

export interface SablonOnerisi { satirlar: FisSatiri[]; aciklama: string; kkeg: Kurus; stopaj: Kurus; notlar: string[] }

/** Şablondan fiş satırlarını hesaplar (kayıt yapmaz). */
export function sablonUygula(depo: TamDepo, g: SablonGirdisi): SablonOnerisi {
  const s = sablonOku(depo, g.sablon);
  if (!s) throw new DefterHatasi('BULUNAMADI', `Şablon yok: ${g.sablon}`);
  if (g.tutar <= 0n) throw new DefterHatasi('TUTAR', 'Tutar pozitif olmalı');
  if (!anaHesap(g.karsiHesap)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${g.karsiHesap}`);
  if (!kdvOraniGecerliMi(g.tarih, s.kdvOrani)) throw new DefterHatasi('KDV_ORANI', `%${s.kdvOrani} KDV geçerli değil`);
  const notlar: string[] = [];
  const kdvH = `191.${s.kdvOrani.toString().padStart(2, '0')}`;
  const aciklama = `${s.ad} · ${g.belgeNo}`;

  if (s.tur === 'serbest-meslek-alimi') {
    // Tutar KDV hariç brüt ücrettir: gider (B) + 191 (B) / 360 stopaj (A) / ödeme hesabı net + KDV (A)
    const oran = STOPAJ_ORANLARI.gecerli(g.tarih).deger.get('serbest-meslek')!;
    const stopaj = oranla(g.tutar, BigInt(oran), 100n);
    const kdv = oranla(g.tutar, s.kdvOrani, 100n);
    notlar.push(`Brüt ${tlYaz(g.tutar)} TL üzerinden %${oran} stopaj ${tlYaz(stopaj)} TL muhtasarla beyan edilir`);
    return { aciklama, kkeg: 0n, stopaj, notlar, satirlar: [
      { hesap: s.giderHesabi, borc: g.tutar, alacak: 0n, aciklama: 'Brüt ücret' },
      ...(kdv ? [{ hesap: kdvH, borc: kdv, alacak: 0n, aciklama: `%${s.kdvOrani} KDV`, kdvMatrahi: g.tutar }] : []),
      { hesap: '360', borc: 0n, alacak: stopaj, aciklama: `Serbest meslek stopajı %${oran}` },
      { hesap: g.karsiHesap, borc: 0n, alacak: g.tutar - stopaj + kdv, aciklama: 'Net ödeme' },
    ] };
  }

  if (s.tur === 'isyeri-kirasi-stopajli') {
    const oran = STOPAJ_ORANLARI.gecerli(g.tarih).deger.get('kira-isyeri')!;
    const stopaj = oranla(g.tutar, BigInt(oran), 100n);
    notlar.push(`Brüt kira ${tlYaz(g.tutar)} TL, %${oran} stopaj ${tlYaz(stopaj)} TL muhtasarla beyan edilir`);
    return { aciklama, kkeg: 0n, stopaj, notlar, satirlar: [
      { hesap: s.giderHesabi, borc: g.tutar, alacak: 0n, aciklama: 'Brüt kira' },
      { hesap: '360', borc: 0n, alacak: stopaj, aciklama: `Kira stopajı %${oran}` },
      { hesap: g.karsiHesap, borc: 0n, alacak: g.tutar - stopaj, aciklama: 'Net kira' },
    ] };
  }

  const { matrah, kdv } = s.kdvOrani > 0n ? kdvAyir(g.tutar, s.kdvOrani) : { matrah: g.tutar, kdv: 0n };
  if (s.tur === 'akaryakit-binek' || s.tur === 'binek-gider' || s.tur === 'binek-kira') {
    const b = BINEK_OTO.gecerli(g.tarih).deger;
    let kabulMatrah = matrah, kkeg = 0n;
    if (s.tur === 'binek-kira') {
      const sinir = b.aylikKira * BigInt(g.ay ?? 1);
      if (matrah > sinir) { kkeg += matrah - sinir; kabulMatrah = sinir; notlar.push(`Aylık kira sınırı ${tlYaz(b.aylikKira)} TL; aşan ${tlYaz(matrah - sinir)} TL KKEG`); }
    }
    const indirilen = oranla(kabulMatrah, BigInt(b.giderOrani), 100n);
    kkeg += kabulMatrah - indirilen;
    // KDV: kabul edilen gider oranında indirilir; kalan KDV de KKEG (gider olarak yazılır ama vergi matrahından indirilmez).
    const kdvIndirilen = oranla(kdv, indirilen, matrah);
    const kdvKkeg = kdv - kdvIndirilen;
    notlar.push(`Binek otomobil: giderin %${b.giderOrani}'i indirilir; ${tlYaz(kkeg + kdvKkeg)} TL kanunen kabul edilmeyen gider (689)`);
    const satirlar: FisSatiri[] = [{ hesap: s.giderHesabi, borc: indirilen, alacak: 0n, aciklama: 'İndirilebilir kısım' }];
    if (kkeg + kdvKkeg > 0n) satirlar.push({ hesap: '689', borc: kkeg + kdvKkeg, alacak: 0n, aciklama: 'KKEG (binek oto kısıtlaması)' });
    if (kdvIndirilen > 0n) satirlar.push({ hesap: kdvH, borc: kdvIndirilen, alacak: 0n, aciklama: `%${s.kdvOrani} KDV`, kdvMatrahi: indirilen });
    satirlar.push({ hesap: g.karsiHesap, borc: 0n, alacak: g.tutar });
    return { aciklama, kkeg: kkeg + kdvKkeg, stopaj: 0n, notlar, satirlar };
  }
  const satirlar: FisSatiri[] = [{ hesap: s.giderHesabi, borc: matrah, alacak: 0n }];
  if (kdv > 0n) satirlar.push({ hesap: kdvH, borc: kdv, alacak: 0n, aciklama: `%${s.kdvOrani} KDV`, kdvMatrahi: matrah });
  satirlar.push({ hesap: g.karsiHesap, borc: 0n, alacak: g.tutar });
  return { aciklama, kkeg: 0n, stopaj: 0n, notlar, satirlar };
}

/** Şablonu uygular ve fişi kaydeder. */
export function sablonlaKaydet(depo: TamDepo, defter: Defter, g: SablonGirdisi, kim: Kullanici): { fis: Fis; oneri: SablonOnerisi } {
  const oneri = sablonUygula(depo, g);
  const s = sablonOku(depo, g.sablon)!;
  return depo.islemde(() => {
    const fis = defter.kaydet({ tarih: g.tarih, aciklama: oneri.aciklama, kaynakBelge: g.belgeNo, satirlar: oneri.satirlar }, kim);
    if (oneri.stopaj > 0n) stopajKaydet(depo, { tarih: g.tarih, tur: s.tur === 'isyeri-kirasi-stopajli' ? 'kira-isyeri' : 'serbest-meslek', aliciAd: g.alici?.ad ?? 'Belirtilmedi', ...(g.alici?.vkn ? { aliciVkn: g.alici.vkn } : {}), ...(g.alici?.adres ? { aliciAdres: g.alici.adres } : {}), brut: g.tutar, stopaj: oneri.stopaj, yevmiyeNo: fis.yevmiyeNo, ...(s.tur === 'isyeri-kirasi-stopajli' ? { muhtasarKodu: '041', belgeTuru: '5' } : { muhtasarKodu: '022', belgeTuru: '1' }) });
    return { fis, oneri };
  });
}
