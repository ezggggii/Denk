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
  /** e-Defter firma bilgileri (GİB şeması zorunlu tutar): bina no, posta kodu, telefon, e-posta, web sitesi (boş olabilir). */
  binaNo?: string; postaKodu?: string; telefon?: string; eposta?: string; webSitesi?: string;
  /** Defteri tutan mali müşavir: adı ve sözleşme açıklaması ("SMMM sözleşmesi, 2026-01-01, M10120" gibi). e-Defterde zorunlu. */
  musavir?: { ad: string; sozlesme: string };
  mersisNo?: string;
  /**
   * Deneme firması: entegratörün test ortamında denemek için. GİB test VKN'leri (1234567801...) kabul edilir,
   * e-belge bağlantısı canlı ortama açılamaz. Gerçek firmada kapalı kalır.
   */
  testFirmasi?: boolean;
  ticaretSicilNo?: string;
  /** SGK işyeri sicil numarası (26 hane: mahiyet 1, işkolu 4, ünite yeni 2 ve eski 2, sıra 7, il 3, ilçe 2, kontrol 2, aracı 3). Muhtasar ve SGK bildirgelerinde. */
  sgkSicil?: string;
  eFatura: boolean; eArsiv: boolean; eDefter: boolean; eIrsaliye: boolean;
  /**
   * e-Defter ve berat dosyalarının yükleme tercihi (e-Defter GT Sıra No: 1, 4.3.4; GİB duyurusu 20.01.2026).
   * Hesap döneminin ilk ayında e-Defter uygulamasında seçilir; seçilmezse aylık sayılır.
   */
  eDefterYukleme?: 'aylik' | 'gecici-vergi';
  /** İşe başlama (kuruluş) tarihi: asgari kurumlar vergisinde ilk üç hesap dönemi kapsam dışıdır. */
  iseBaslama?: string;
  /** Birleşme, devir, tür değişikliği ya da bölünmeyle kuruldu (ilk faaliyet sayılmaz). */
  devirYoluylaKuruldu?: boolean;
  subeler: Sube[];
}

/** VUK 177/2-6: iş hacmine bakılmadan bilanço esasına tabi olanlar. */
export const ZORUNLU_BILANCO: ReadonlySet<HukukiYapi> = new Set(['kollektif', 'komandit', 'limited', 'anonim', 'kooperatif', 'dernek-vakif-iktisadi', 'kamu-iktisadi']);

const KART = 'firma', ANAHTAR = 'firma';
const DUZENLEYEBILIR = new Set(['sahip', 'mali-musavir']);

/** Kartın kendi içinde tutarlı ve yasal olup olmadığını kontrol eder; hataların listesini döndürür. */
export function firmaHatalari(f: Omit<Firma, 'kimlikTuru'> & { kimlikTuru?: VergiKimlikTuru }): string[] {
  const h: string[] = [];
  const tur = vergiKimligi(f.vergiNo, { testVkn: f.testFirmasi });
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
  if (f.sgkSicil !== undefined && !/^\d{26}$/.test(f.sgkSicil.replace(/\s/g, ''))) h.push('SGK işyeri sicil numarası 26 hane olmalı');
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
  const firma: Firma = { ...girdi, vergiNo: girdi.vergiNo.replace(/\s/g, ''), kimlikTuru: vergiKimligi(girdi.vergiNo, { testVkn: girdi.testFirmasi })! };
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

export type DefterTuruDurumu = 'uygun' | 'yaklasiyor' | 'gecis-gerekli' | 'donus-hakki' | 'dogrulanamadi';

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

/** Bir yılın iş hacmini o yılın sınırına oranlar (yüzde × 100, binde hassasiyet). Doğrulanamıyorsa neden döner. */
/** Hacim, sınırın yüzde kaçından fazla mı (kesin, yuvarlamasız). */
const fazla = (h: { tutar: Kurus; sinir: Kurus }, yuzde: bigint) => h.tutar * 100n > h.sinir * yuzde;
const az = (h: { tutar: Kurus; sinir: Kurus }, yuzde: bigint) => h.tutar * 100n < h.sinir * yuzde;

function hacimOrani(firma: Pick<Firma, 'faaliyet'>, hacim: YillikHacim): { oran: bigint; ad: string; tutar: Kurus; sinir: Kurus } | string {
  let s;
  try { s = BILANCO_SINIRLARI.gecerli(`${hacim.yil}-12-31`).deger; } catch { return `${hacim.yil} için sınır tablosu yok; tahmin yürütülmez.`; }
  const kiyas: { ad: string; tutar: Kurus; sinir: Kurus }[] = [];
  if (firma.faaliyet === 'alim-satim' || firma.faaliyet === 'imalat') {
    if (hacim.alis === undefined || hacim.satis === undefined) return 'Yıllık alış ve satış tutarı gerekli.';
    kiyas.push({ ad: 'Yıllık alış', tutar: hacim.alis, sinir: s.alis }, { ad: 'Yıllık satış', tutar: hacim.satis, sinir: s.satis });
  } else if (firma.faaliyet === 'hizmet') {
    if (s.hizmet === null) return `${hacim.yil} hizmet hasılatı sınırı kaynaktan doğrulanmadı; mali müşavirle kontrol edin.`;
    if (hacim.hizmetHasilati === undefined) return 'Gayrisafi iş hasılatı gerekli.';
    kiyas.push({ ad: 'Gayrisafi iş hasılatı', tutar: hacim.hizmetHasilati, sinir: s.hizmet });
  } else if (firma.faaliyet === 'karma') {
    if (s.karma === null) return `${hacim.yil} karma faaliyet sınırı kaynaktan doğrulanmadı; mali müşavirle kontrol edin.`;
    if (hacim.hizmetHasilati === undefined || hacim.satis === undefined) return 'Hizmet hasılatı ve satış tutarı gerekli.';
    kiyas.push({ ad: 'Hizmet hasılatının 5 katı ile satışların toplamı', tutar: hacim.hizmetHasilati * 5n + hacim.satis, sinir: s.karma });
  } else return 'Bu faaliyet türü için sınır kontrolü tanımlı değil.';
  // 177/1'de alış ya da satıştan birinin aşılması yeter: en yüksek oran belirleyicidir.
  // Kesin karşılaştırma: tutar × sınırB > sınır × tutarB (yuvarlama yok)
  const enYuksek = kiyas.reduce((a, k) => (k.tutar * a.sinir > a.tutar * k.sinir ? k : a));
  return { ...enYuksek, oran: enYuksek.tutar * 10_000n / enYuksek.sinir };
}

/**
 * Defter sınıfı değerlendirmesi (VUK 177, 179, 180). hacimler: son yıllar, en yenisi sonda, yıllar ardışık olmalı.
 * - Bilançoya geçiş (180): bir yılda sınır %20'den fazla aşılırsa ya da iki yıl üst üste aşılırsa (her biri %20'ye kadar)
 *   izleyen yıl başından bilanço esası zorunludur.
 * - İşletme esasına dönüş (179): bir yılda iş hacmi sınırın %20'den fazla altında kalırsa (oran < %80) ya da üç yıl üst üste
 *   sınırın altında kalırsa izleyen yıldan işletme esasına geçme HAKKI doğar; zorunluluk değildir.
 * Kaynak: alomaliye (A. Kartal, 03.12.2025) ve İSMMMO/muhasebenews özetleri birbiriyle tutarlı; kanun metni SMMM incelemesinde.
 */
export function defterTuruUyarisi(firma: Pick<Firma, 'hukukiYapi' | 'faaliyet' | 'defterTuru'>, hacim: YillikHacim, oncekiYillar: readonly YillikHacim[] = []): DefterTuruUyarisi {
  const mevzuat = ['VUK-177', 'VUK-178-180', 'VUK-GT-588'];
  if (ZORUNLU_BILANCO.has(firma.hukukiYapi)) return { durum: firma.defterTuru === 'bilanco' ? 'uygun' : 'gecis-gerekli', mesaj: 'Bu hukuki yapı iş hacminden bağımsız olarak bilanço esasına tabidir.', mevzuat };
  if (firma.defterTuru === 'serbest-meslek') return { durum: 'uygun', mesaj: 'Serbest meslek kazanç defterinde iş hacmi sınırı yoktur.', mevzuat: ['VUK-210'] };
  if (firma.defterTuru === 'ciftci-isletme') return { durum: 'dogrulanamadi', mesaj: 'Çiftçi işletme defteri sınırları henüz kaynaktan doğrulanmadı (araştırma kuyruğu madde 14).', mevzuat };
  const yillar = [...oncekiYillar, hacim];
  for (let i = 1; i < yillar.length; i++) if (yillar[i]!.yil !== yillar[i - 1]!.yil + 1) throw new DefterHatasi('HACIM', 'Yıllar ardışık ve eskiden yeniye sıralı olmalı');
  const son = hacimOrani(firma, hacim);
  if (typeof son === 'string') return { durum: 'dogrulanamadi', mesaj: son, mevzuat };
  const sonraki = hacim.yil + 1;
  const yuzde = (o: bigint) => `%${o / 100n}`;
  const onceki = oncekiYillar.length ? hacimOrani(firma, oncekiYillar.at(-1)!) : undefined;

  if (firma.defterTuru === 'bilanco') {
    if (az(son, 80n)) return { durum: 'donus-hakki', mesaj: `${hacim.yil} iş hacmi sınırın ${yuzde(son.oran)}'i; %20'den fazla altında kaldığı için ${sonraki} başından işletme esasına geçebilirsiniz (zorunlu değil).`, mevzuat };
    const uc = yillar.slice(-3).map(h => hacimOrani(firma, h));
    if (uc.length === 3 && uc.every(x => typeof x !== 'string' && az(x, 100n))) return { durum: 'donus-hakki', mesaj: `Üç yıl üst üste sınırın altında kalındı; ${sonraki} başından işletme esasına geçebilirsiniz (zorunlu değil).`, mevzuat };
    return { durum: 'uygun', mesaj: 'Bilanço esasında defter tutuluyor.', mevzuat };
  }

  if (fazla(son, 120n)) return { durum: 'gecis-gerekli', mesaj: `${son.ad} ${tlYaz(son.tutar)} TL ile ${hacim.yil} sınırını (${tlYaz(son.sinir)} TL) %20'den fazla aştı; ${sonraki} başından bilanço esasına geçilmeli.`, mevzuat };
  if (fazla(son, 100n)) {
    if (onceki === undefined) return { durum: 'dogrulanamadi', mesaj: `${son.ad} ${hacim.yil} sınırını %20'ye kadar aştı. Önceki yıl da aşıldıysa ${sonraki} başından bilanço zorunlu; ${hacim.yil - 1} iş hacmini girin.`, mevzuat };
    if (typeof onceki === 'string') return { durum: 'dogrulanamadi', mesaj: `${son.ad} ${hacim.yil} sınırını %20'ye kadar aştı; önceki yıl değerlendirilemedi: ${onceki}`, mevzuat };
    if (fazla(onceki, 100n)) return { durum: 'gecis-gerekli', mesaj: `İki yıl üst üste sınır aşıldı (${hacim.yil - 1} ve ${hacim.yil}); ${sonraki} başından bilanço esasına geçilmeli.`, mevzuat };
    return { durum: 'yaklasiyor', mesaj: `${son.ad} ${hacim.yil} sınırını %20'ye kadar aştı (${yuzde(son.oran)}). ${sonraki} yılında da aşılırsa ${sonraki + 1} başından bilanço esası zorunlu olur.`, mevzuat };
  }
  if (!az(son, YAKLASMA_ORANI)) return { durum: 'yaklasiyor', mesaj: `${son.ad} ${tlYaz(son.tutar)} TL, ${hacim.yil} sınırının (${tlYaz(son.sinir)} TL) %90'ını geçti.`, mevzuat };
  return { durum: 'uygun', mesaj: `${hacim.yil} iş hacmi bilanço esası sınırlarının altında.`, mevzuat };
}
