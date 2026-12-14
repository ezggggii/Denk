import { DefterHatasi } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import type { Kurus } from '../cekirdek/para.ts';
import { csvOku, sadelestir } from '../banka/hareket.ts';
import { xlsxOku } from '../genel/xlsx.ts';

/**
 * Başka muhasebe programından gelen tabloları okuma yardımcıları (hizmet: genel.gecis).
 * Logo, Mikro, Zirve, Luca, ETA, Paraşüt ve benzerleri listeleri Excel (.xlsx) ya da CSV olarak verir; sütun adları
 * programdan programa değişir. Burada her alanın bilinen sütun adları tek yerde durur. Liste programların genel
 * kullanımından derlendi ve gerçek dışa aktarım dosyalarıyla DOĞRULANMADI (yol haritası R13): tanınmayan sütun
 * kullanıcıya gösterilir ve elle eşlenir (`elle` parametresi), dosya hiçbir zaman sessizce yanlış okunmaz.
 */

/** Dosyayı tabloya çevirir: .xlsx (ZIP imzası PK) ya da CSV (UTF-8; noktalı virgül, virgül veya sekme). Eski .xls okunmaz. */
export function tabloOku(veri: Uint8Array | string, dosyaAdi = ''): string[][] {
  if (typeof veri !== 'string') {
    if (veri[0] === 0x50 && veri[1] === 0x4b) return xlsxOku(veri);
    if (veri[0] === 0xd0 && veri[1] === 0xcf) throw new DefterHatasi('GECIS', `${dosyaAdi || 'Dosya'} eski Excel (.xls) biçiminde; Excel'de "Farklı kaydet > .xlsx" ile kaydedip yeniden yükleyin`);
    veri = new TextDecoder('utf-8').decode(veri);
  }
  const metin = veri.replace(/^﻿/, '');
  // Sekmeyle ayrılmış metin (bazı programların "metin dosyası" çıktısı) noktalı virgüle çevrilerek okunur.
  const ilk = metin.split(/\r?\n/, 1)[0] ?? '';
  if (ilk.includes('\t') && !ilk.includes(';')) return metin.split(/\r?\n/).filter(s => s.trim()).map(s => s.split('\t').map(x => x.trim()));
  return csvOku(metin);
}

/** Alan → bilinen sütun adları (sadeleştirilmiş: küçük harf, Türkçe harfsiz). Program adı yalnız bilgi için. */
export const SUTUN_ADLARI = {
  hesapKodu: ['hesap kodu', 'hesap no', 'hesap', 'hesap numarasi', 'muhasebe kodu', 'muhasebe hesap kodu', 'muh kodu', 'hesapkodu', 'hesap kod', 'account code', 'kod'],
  hesapAdi: ['hesap adi', 'hesap ismi', 'hesap aciklamasi', 'hesap tanimi', 'account name'],
  borc: ['borc', 'borc tutari', 'borc toplami', 'toplam borc', 'debit'],
  alacak: ['alacak', 'alacak tutari', 'alacak toplami', 'toplam alacak', 'credit'],
  borcBakiye: ['borc bakiye', 'borc bakiyesi', 'bakiye borc', 'b bakiye'],
  alacakBakiye: ['alacak bakiye', 'alacak bakiyesi', 'bakiye alacak', 'a bakiye'],
  bakiye: ['bakiye', 'net bakiye', 'kalan', 'balance'],
  bakiyeYonu: ['b a', 'borc alacak', 'bakiye turu', 'bakiye yonu', 'ba'],
  fisNo: ['fis no', 'yevmiye no', 'madde no', 'fis numarasi', 'fis sira', 'fis sira no', 'yevmiye madde no', 'fisno', 'fis', 'entry number'],
  tarih: ['tarih', 'fis tarihi', 'islem tarihi', 'yevmiye tarihi', 'kayit tarihi', 'date'],
  aciklama: ['aciklama', 'fis aciklamasi', 'fis aciklama', 'detay aciklama', 'satir aciklamasi', 'aciklamasi', 'description'],
  belgeNo: ['belge no', 'evrak no', 'belge', 'evrak', 'belge numarasi', 'fatura no'],
  belgeTarihi: ['belge tarihi', 'evrak tarihi', 'fatura tarihi'],
  // Cari
  unvan: ['unvan', 'unvani', 'cari unvan', 'cari unvani', 'cari adi', 'cari hesap adi', 'firma adi', 'firma unvani', 'musteri adi', 'adi soyadi', 'ad soyad', 'adi', 'isim', 'name'],
  vergiNo: ['vergi no', 'vkn', 'vergi numarasi', 'vergi kimlik no', 'vkn tckn', 'tckn vkn', 'vergi tc kimlik no', 'tc kimlik no', 'tckn', 'tax number'],
  vergiDairesi: ['vergi dairesi', 'vergi dairesi adi', 'v d', 'vd'],
  cariTuru: ['tur', 'tip', 'cari tipi', 'cari turu', 'hesap turu', 'kategori'],
  il: ['il', 'sehir', 'city'],
  ilce: ['ilce', 'semt'],
  adres: ['adres', 'adres 1', 'fatura adresi', 'address'],
  eposta: ['e posta', 'eposta', 'email', 'e mail', 'mail'],
  telefon: ['telefon', 'tel', 'telefon 1', 'gsm', 'cep telefonu', 'cep', 'phone'],
  iban: ['iban', 'iban no'],
  cariHesapKodu: ['muhasebe kodu', 'muhasebe hesap kodu', 'muh kodu', 'muhasebe hesabi', 'hesap kodu', 'cari hesap kodu', 'cari kodu'],
  // Stok
  stokKodu: ['stok kodu', 'urun kodu', 'malzeme kodu', 'mal kodu', 'kart kodu', 'sku', 'kod'],
  stokAdi: ['stok adi', 'urun adi', 'malzeme adi', 'mal adi', 'urun', 'malzeme aciklamasi', 'ad'],
  birim: ['birim', 'olcu birimi', 'ana birim', 'birim adi', 'unit'],
  kdvOrani: ['kdv', 'kdv orani', 'kdv yuzde', 'satis kdv orani', 'vat'],
  barkod: ['barkod', 'barkod no', 'barcode'],
  satisFiyati: ['satis fiyati', 'birim fiyat', 'fiyat', 'liste fiyati', 'satis fiyati 1'],
  miktar: ['miktar', 'eldeki miktar', 'stok miktari', 'kalan miktar', 'mevcut', 'quantity'],
  birimMaliyet: ['birim maliyet', 'ortalama maliyet', 'alis fiyati', 'maliyet', 'birim alis fiyati'],
} as const satisfies Record<string, readonly string[]>;
export type TabloAlani = keyof typeof SUTUN_ADLARI;

export interface SutunEslesmesi<A extends TabloAlani> { sutun: Partial<Record<A, number>>; taninmayan: string[] }

/**
 * Başlık satırında alanların sütunlarını bulur. `elle`: kullanıcının eşlediği sütun adları (her zaman önceliklidir).
 * Önce birebir ad aranır, sonra bilinen adlar sırasıyla; bir sütun iki alana verilmez.
 */
export function sutunlariBul<A extends TabloAlani>(baslik: readonly string[], alanlar: readonly A[], elle: Partial<Record<A, string>> = {}): SutunEslesmesi<A> {
  const sade = baslik.map(b => sadelestir(b));
  const kullanilan = new Set<number>();
  const sutun: Partial<Record<A, number>> = {};
  for (const a of alanlar) {
    const ad = elle[a];
    if (ad === undefined) continue;
    const i = sade.indexOf(sadelestir(ad));
    if (i < 0) throw new DefterHatasi('GECIS', `"${ad}" sütunu dosyada yok`);
    sutun[a] = i; kullanilan.add(i);
  }
  for (const a of alanlar) {
    if (sutun[a] !== undefined) continue;
    for (const aday of SUTUN_ADLARI[a]) {
      const i = sade.findIndex((s, k) => s === aday && !kullanilan.has(k));
      if (i >= 0) { sutun[a] = i; kullanilan.add(i); break; }
    }
  }
  return { sutun, taninmayan: baslik.filter((b, i) => b.trim() && !kullanilan.has(i)) };
}

/**
 * Başlık satırını bulur: dosyanın başındaki firma adı, rapor başlığı gibi satırlar atlanır. İlk 15 satırdan, istenen
 * alanlardan en çoğunu tanıyan satır başlıktır.
 */
export function baslikBul<A extends TabloAlani>(tablo: readonly string[][], alanlar: readonly A[], elle: Partial<Record<A, string>> = {}): { satir: number; eslesme: SutunEslesmesi<A> } {
  let en = { satir: -1, sayi: 0, eslesme: { sutun: {}, taninmayan: [] } as SutunEslesmesi<A> };
  for (let i = 0; i < Math.min(tablo.length, 15); i++) {
    let e: SutunEslesmesi<A>;
    try { e = sutunlariBul(tablo[i]!, alanlar, elle); } catch { continue; }
    const sayi = Object.keys(e.sutun).length;
    if (sayi > en.sayi) en = { satir: i, sayi, eslesme: e };
  }
  if (en.satir < 0) throw new DefterHatasi('GECIS', 'Başlık satırı bulunamadı; sütunları elle eşleyin');
  return { satir: en.satir, eslesme: en.eslesme };
}

/**
 * Tutar okur; programların farklı yazımlarını kabul eder: "1.234,56" (Türkçe), "1234,56", "1234.56" (Excel sayı hücresi),
 * "1,234.56" (İngilizce), "(1.234,56)" ve "1.234,56-" (eksi), "₺"/"TL". Hem nokta hem virgül varsa sondaki ondalıktır.
 * Tek ayraç noktaysa ve ardından tam 3 rakam geliyorsa binlik sayılır ("1.234" = bin iki yüz otuz dört TL).
 * Üçüncü ondalık hane yarım kuruş kuralıyla (sıfırdan uzağa) yuvarlanır.
 */
export function esnekTutar(metin: string): Kurus {
  let s = metin.trim().replace(/\s|₺|TL$|TRY$/gi, '');
  if (!s || s === '-') return 0n;
  let eksi = false;
  if (/^\(.*\)$/.test(s)) { eksi = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { eksi = !eksi; s = s.slice(0, -1); }
  if (s.startsWith('-')) { eksi = !eksi; s = s.slice(1); }
  if (s.startsWith('+')) s = s.slice(1);
  let tam: string, kesir = '';
  const sonNokta = s.lastIndexOf('.'), sonVirgul = s.lastIndexOf(',');
  if (sonNokta >= 0 && sonVirgul >= 0) {
    const ondalik = sonNokta > sonVirgul ? '.' : ',', binlik = ondalik === '.' ? ',' : '.';
    [tam, kesir = ''] = s.replaceAll(binlik, '').split(ondalik) as [string, string?];
  } else if (sonVirgul >= 0) {
    if (s.indexOf(',') !== sonVirgul) tam = s.replaceAll(',', ''); // 1,234,567 (İngilizce binlik)
    else [tam, kesir = ''] = s.split(',') as [string, string?];
  } else if (sonNokta >= 0) {
    if (s.indexOf('.') !== sonNokta || /^\d{1,3}\.\d{3}$/.test(s)) tam = s.replaceAll('.', '');
    else [tam, kesir = ''] = s.split('.') as [string, string?];
  } else tam = s;
  if (!/^\d+$/.test(tam) || !/^\d*$/.test(kesir)) throw new DefterHatasi('GECIS', `Tutar okunamadı: "${metin}"`);
  const k = BigInt(tam) * 100n + BigInt((kesir + '00').slice(0, 2)) + (Number(kesir[2] ?? '0') >= 5 ? 1n : 0n);
  return eksi ? -k : k;
}

/** Tarih okur: GG.AA.YYYY, GG/AA/YYYY, GG-AA-YYYY, YYYY-AA-GG (saat kısmı atılır). ISO YYYY-AA-GG döner. */
export function esnekTarih(metin: string): string {
  const s = metin.trim().split(/[ T]/)[0]!;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const iso = m ? `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}` : (m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s)) ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : '';
  if (!iso || Number.isNaN(Date.parse(iso)) || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) throw new DefterHatasi('GECIS', `Tarih okunamadı: "${metin}"`);
  return iso;
}

/**
 * Başka programın hesap kodunu Denk biçimine (120, 120.01, 120.01.001) çevirir. Programlar alt hesapları nokta, tire,
 * boşluk, alt çizgi ya da eğik çizgiyle ayırır; hepsi noktaya çevrilir. Ayraçsız uzun kodlar ("12001001") hangi hanenin
 * hangi düzey olduğu bilinmediği için tahmin edilmez: eşleme tablosuyla verilmelidir. Bölüm en çok 4 hane olabilir
 * (Denk sınırı); daha uzun bölüm de eşleme ister.
 */
export function hesapKoduCevir(kod: string, esleme?: ReadonlyMap<string, string>): { kod: string } | { hata: string } {
  const ham = kod.trim();
  const eslenen = esleme?.get(ham);
  if (eslenen !== undefined) return anaHesap(eslenen) ? { kod: eslenen } : { hata: `Eşleme tablosundaki kod geçersiz: ${ham} → ${eslenen}` };
  const k = ham.replace(/[\s\-_/]+/g, '.').replace(/\.+/g, '.').replace(/\.$/, '');
  if (/^\d{4,}$/.test(k)) return { hata: `Ayraçsız hesap kodu (${ham}): alt hesap düzeyleri bilinmiyor, eşleme tablosuyla verin` };
  if (!anaHesap(k)) return { hata: `Tekdüzen hesap planına uymayan kod: ${ham}` };
  return { kod: k };
}
