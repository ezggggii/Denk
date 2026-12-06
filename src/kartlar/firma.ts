import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { BILANCO_SINIRLARI } from '../cekirdek/kurallar.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { vergiKimligi, type VergiKimlikTuru } from './kimlik.ts';

/**
 * Firma kartı (hizmet: ayar.firma). Firma bilgisi bütün kuralların girdisidir: hangi defterin tutulacağı,
 * e-belge yükümlülükleri, KDV oranı kontrolü bu karttan okunur. Her değişiklik denetim izine yazılır.
 */
export type HukukiYapi =
  | 'sahis' | 'adi-ortaklik' | 'serbest-meslek'
  | 'kollektif' | 'komandit' | 'limited' | 'anonim' | 'kooperatif'
  | 'dernek-vakif-iktisadi' | 'kamu-iktisadi';

export type DefterTuru = 'bilanco' | 'isletme' | 'serbest-meslek' | 'ciftci-isletme';
export type FaaliyetTuru = 'alim-satim' | 'imalat' | 'hizmet' | 'karma' | 'serbest-meslek' | 'tarim';

export interface Sube { kod: string; ad: string; adres?: string; il?: string; ilce?: string }

export interface Firma {
  vergiNo: string;
  kimlikTuru: VergiKimlikTuru;
  unvan: string;
  vergiDairesi: string;
  hukukiYapi: HukukiYapi;
  faaliyet: FaaliyetTuru;
  defterTuru: DefterTuru;
  /** NACE faaliyet kodu: "47.11.01" gibi. KDV oranı kontrolünde kullanılır. */
  nace?: string;
  /** Vergi dairesine kayıtlı diğer faaliyet kodları (ana faaliyet dışında satılan mal ve hizmetler için) */
  ekNaceKodlari?: string[];
  adres?: string; il?: string; ilce?: string;
  mersisNo?: string;
  ticaretSicilNo?: string;
  eFatura: boolean; eArsiv: boolean; eDefter: boolean; eIrsaliye: boolean;
  subeler: Sube[];
}

/** VUK 177/2-6: iş hacmine bakılmadan bilanço esasına tabi olanlar. */
export const ZORUNLU_BILANCO: ReadonlySet<HukukiYapi> = new Set(['kollektif', 'komandit', 'limited', 'anonim', 'kooperatif', 'dernek-vakif-iktisadi', 'kamu-iktisadi']);

const KART = 'firma', ANAHTAR = 'firma';
const DUZENLEYEBILIR = new Set(['sahip', 'mali-musavir']);

/** Kartın kendi içinde tutarlı ve yasal olup olmadığını kontrol eder; hataların listesini döndürür. */
export function firmaHatalari(f: Omit<Firma, 'kimlikTuru'> & { kimlikTuru?: VergiKimlikTuru }): string[] {
  const h: string[] = [];
  const tur = vergiKimligi(f.vergiNo);
  if (!tur) h.push('Vergi numarası geçersiz: 10 haneli VKN ya da 11 haneli T.C. kimlik numarası olmalı ve kontrol hanesi tutmalı');
  if (tur === 'tckn' && !['sahis', 'serbest-meslek', 'adi-ortaklik'].includes(f.hukukiYapi)) h.push('Şirketler T.C. kimlik numarasıyla değil, 10 haneli vergi numarasıyla kaydedilir');
  if (!f.unvan.trim()) h.push('Unvan boş olamaz');
  if (!f.vergiDairesi.trim()) h.push('Vergi dairesi boş olamaz');
  if (ZORUNLU_BILANCO.has(f.hukukiYapi) && f.defterTuru !== 'bilanco') h.push(`${f.hukukiYapi} iş hacminden bağımsız olarak bilanço esasına göre defter tutar (VUK 177)`);
  if (f.defterTuru === 'serbest-meslek' && f.faaliyet !== 'serbest-meslek') h.push('Serbest meslek kazanç defteri yalnız serbest meslek faaliyetinde tutulur (VUK 210)');
  if (f.faaliyet === 'serbest-meslek' && !['serbest-meslek', 'bilanco'].includes(f.defterTuru)) h.push('Serbest meslek erbabı serbest meslek kazanç defteri ya da isteğe bağlı bilanço tutar');
  if (f.defterTuru === 'ciftci-isletme' && f.faaliyet !== 'tarim') h.push('Çiftçi işletme defteri yalnız tarımsal faaliyette tutulur');
  if (f.nace !== undefined && !/^\d{2}\.\d{2}(\.\d{2})?$/.test(f.nace)) h.push(`NACE kodu biçimi hatalı: ${f.nace} (örnek: 47.11.01)`);
  for (const n of f.ekNaceKodlari ?? []) if (!/^\d{2}\.\d{2}(\.\d{2})?$/.test(n)) h.push(`Ek NACE kodu biçimi hatalı: ${n} (örnek: 47.11.01)`);
  if (f.mersisNo !== undefined && !/^\d{16}$/.test(f.mersisNo)) h.push('MERSİS numarası 16 hane olmalı');
  if (f.eDefter && f.defterTuru !== 'bilanco') h.push('e-Defter bilanço esasında tutulur; işletme ve serbest meslek defterleri DBS üzerinden');
  if (f.eDefter && !f.eFatura) h.push('e-Defter kullanan e-Fatura kullanıcısı olmalıdır');
  const kodlar = f.subeler.map(s => s.kod);
  if (new Set(kodlar).size !== kodlar.length) h.push('Şube kodları tekrar edemez');
  return h;
}

export function firmaOku(depo: TamDepo): Firma | undefined { return depo.kart<Firma>(KART, ANAHTAR); }

/** Firma kartını yazar. Hatalıysa hiçbir şey yazılmaz. Değişen alanlar denetim izine geçer. */
export function firmaKaydet(depo: TamDepo, girdi: Omit<Firma, 'kimlikTuru'>, kim: Kullanici, zaman = new Date()): Firma {
  if (!DUZENLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', 'Firma bilgilerini yalnız işletme sahibi veya mali müşavir değiştirir');
  const hatalar = firmaHatalari(girdi);
  if (hatalar.length) throw new DefterHatasi('FIRMA', hatalar.join('; '));
  const firma: Firma = { ...girdi, vergiNo: girdi.vergiNo.replace(/\s/g, ''), kimlikTuru: vergiKimligi(girdi.vergiNo)! };
  const eski = firmaOku(depo);
  const degisen = eski
    ? (Object.keys(firma) as (keyof Firma)[]).filter(k => JSON.stringify(eski[k]) !== JSON.stringify(firma[k]))
    : ['ilk kayıt'];
  depo.islemde(() => {
    depo.kartYaz(KART, ANAHTAR, firma);
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'firma bilgisi', ayrinti: degisen.join(', ') || 'değişiklik yok' });
  });
  return firma;
}

// ───────────────────────── Defter türü ve bilanço sınırı ─────────────────────────

export type DefterTuruDurumu = 'uygun' | 'yaklasiyor' | 'gecis-gerekli' | 'dogrulanamadi';

export interface DefterTuruUyarisi {
  durum: DefterTuruDurumu;
  mesaj: string;
  mevzuat: string[];
}

export interface YillikHacim {
  yil: number;
  /** Yıllık alış tutarı (alım-satım, imalat) */
  alis?: Kurus;
  /** Yıllık satış tutarı */
  satis?: Kurus;
  /** Gayrisafi iş hasılatı (hizmet) */
  hizmetHasilati?: Kurus;
}

const YAKLASMA_ORANI = 90n; // yüzde

/**
 * İşletme hesabı esasındaki firmanın yıllık iş hacmini VUK 177 sınırlarıyla karşılaştırır.
 * Sınır aşılırsa ertesi yıl bilanço esasına geçilmesi gerektiğini, %90'ı geçince yaklaştığını söyler.
 * Sınırın kaynakta doğrulanmadığı durumda (hizmet, karma) tahmin yürütmez, 'dogrulanamadi' der.
 */
export function defterTuruUyarisi(firma: Pick<Firma, 'hukukiYapi' | 'faaliyet' | 'defterTuru'>, hacim: YillikHacim): DefterTuruUyarisi {
  const mevzuat = ['VUK-177', 'VUK-178-180', 'VUK-GT-588'];
  if (ZORUNLU_BILANCO.has(firma.hukukiYapi)) return { durum: firma.defterTuru === 'bilanco' ? 'uygun' : 'gecis-gerekli', mesaj: 'Bu hukuki yapı iş hacminden bağımsız olarak bilanço esasına tabidir.', mevzuat };
  if (firma.defterTuru === 'bilanco') return { durum: 'uygun', mesaj: 'Bilanço esasında defter tutuluyor.', mevzuat };
  if (firma.defterTuru === 'serbest-meslek') return { durum: 'uygun', mesaj: 'Serbest meslek kazanç defterinde iş hacmi sınırı yoktur.', mevzuat: ['VUK-210'] };
  if (firma.defterTuru === 'ciftci-isletme') return { durum: 'dogrulanamadi', mesaj: 'Çiftçi işletme defteri sınırları henüz kaynaktan doğrulanmadı (araştırma kuyruğu madde 14).', mevzuat };

  const s = BILANCO_SINIRLARI.gecerli(`${hacim.yil}-12-31`).deger;
  const kiyas: { ad: string; tutar: Kurus; sinir: Kurus }[] = [];
  if (firma.faaliyet === 'alim-satim' || firma.faaliyet === 'imalat') {
    if (hacim.alis === undefined || hacim.satis === undefined) return { durum: 'dogrulanamadi', mesaj: 'Yıllık alış ve satış tutarı gerekli.', mevzuat };
    kiyas.push({ ad: 'Yıllık alış', tutar: hacim.alis, sinir: s.alis }, { ad: 'Yıllık satış', tutar: hacim.satis, sinir: s.satis });
  } else if (firma.faaliyet === 'hizmet' || firma.faaliyet === 'karma') {
    if (s.hizmet === null) return { durum: 'dogrulanamadi', mesaj: `${hacim.yil} hizmet hasılatı sınırı henüz kaynaktan doğrulanmadı (araştırma kuyruğu madde 14); mali müşavirle kontrol edin.`, mevzuat };
    if (firma.faaliyet === 'hizmet') {
      if (hacim.hizmetHasilati === undefined) return { durum: 'dogrulanamadi', mesaj: 'Gayrisafi iş hasılatı gerekli.', mevzuat };
      kiyas.push({ ad: 'Gayrisafi iş hasılatı', tutar: hacim.hizmetHasilati, sinir: s.hizmet });
    } else {
      if (hacim.hizmetHasilati === undefined || hacim.satis === undefined) return { durum: 'dogrulanamadi', mesaj: 'Hizmet hasılatı ve satış tutarı gerekli.', mevzuat };
      kiyas.push({ ad: 'Hizmet hasılatının 5 katı ile satışların toplamı', tutar: hacim.hizmetHasilati * 5n + hacim.satis, sinir: s.satis });
    }
  } else {
    return { durum: 'dogrulanamadi', mesaj: 'Bu faaliyet türü için sınır kontrolü tanımlı değil.', mevzuat };
  }

  const asan = kiyas.find(k => k.tutar > k.sinir);
  if (asan) return { durum: 'gecis-gerekli', mesaj: `${asan.ad} ${tlYaz(asan.tutar)} TL ile ${hacim.yil} sınırını (${tlYaz(asan.sinir)} TL) aştı; ${hacim.yil + 1} başından bilanço esasına geçilmeli.`, mevzuat };
  const yakin = kiyas.find(k => k.tutar * 100n >= k.sinir * YAKLASMA_ORANI);
  if (yakin) return { durum: 'yaklasiyor', mesaj: `${yakin.ad} ${tlYaz(yakin.tutar)} TL, ${hacim.yil} sınırının (${tlYaz(yakin.sinir)} TL) %90'ını geçti.`, mevzuat };
  return { durum: 'uygun', mesaj: `${hacim.yil} iş hacmi bilanço esası sınırlarının altında.`, mevzuat };
}
