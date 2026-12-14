import { createHash } from 'node:crypto';
import { Defter, DefterHatasi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { tlYaz } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { belgeTuru, maddeNumaralari, HESAP_ADI_KARTI, xbrlGlUret, edefterKaydi, type YazilimKimligi } from '../edefter/edefter.ts';
import { csvYaz } from '../genel/excel.ts';
import { zipYaz, type ZipDosyasi } from '../genel/zip.ts';
import { cariler, cariBakiyesi } from '../kartlar/cari.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { nakitHesaplar } from '../kartlar/nakit.ts';
import { faturalar } from '../belge/fatura.ts';
import { ebelgeler } from '../ebelge/entegrator.ts';
import { stoklar, stokDurumu, stokHareketleri, miktarYaz } from '../stok/stok.ts';
import { URUN } from '../urun.ts';
import { aktarilanFaturalar } from './gecis.ts';

/**
 * Denk'ten çıkış: tam dışa aktarım paketi (hizmet: genel.cikis). Kullanıcı verisinin sahibidir; başka programa geçmek
 * ya da yalnız elinde tutmak istediğinde bütün kayıtları tek ZIP'te, her programın okuyabildiği biçimlerde alır:
 *
 * - CSV (Excel'in doğrudan açtığı UTF-8, noktalı virgül): hesap planı, yıllık hesap bakiyeleri, yevmiye (yasal madde
 *   numarasıyla), cariler (muhasebe kodlarıyla), stoklar ve hareketleri, faturalar. Sütun adları Denk'in kendi geçiş
 *   aracının (src/gecis/tablo.ts) ve yaygın programların içe aktarım ekranlarının tanıdığı adlardır.
 * - Standart XML: e-Fatura / e-Arşiv UBL-TR dosyaları (gönderilen, gelen ve önceki programdan aktarılan), XBRL GL
 *   yevmiye (GİB e-Defter şeması; gönderilmiş defterin imzalı asıl dosyaları ve beratlar `ekDosyalar` ile eklenir).
 * - denk-yedek.json: kayıpsız tam döküm (fiş özet zinciri dahil). Gizli bilgiler (şifre özetleri, API anahtarları,
 *   mali mühür ve bulut bağlantı sırları) pakete girmez.
 *
 * Yasal dayanak: defter ve belgeler 5 yıl (VUK 253) ve 10 yıl (TTK 82) saklanır, inceleme sırasında elektronik ortamda
 * okunabilir biçimde sunulur (VUK mük. 257). Program değişse de bu yükümlülük mükellefte kalır; paket bunu sağlar.
 * Paket kişisel veri içerir (KVKK): yalnız işletme sahibi ya da mali müşavir indirir, her indirme denetim izine yazılır.
 */

/** Pakete girmeyen kart türleri: kimlik doğrulama ve bağlantı sırları. */
const GIZLI_TURLER = new Set(['kullanici', 'guvenlik', 'kurtarma', 'api-anahtar', 'bulut-cihaz', 'bulut-calisan-baglanti', 'mcp-erisim', 'destek-izin']);
/** Herhangi bir kartta bu adlı alanların değeri yazılmaz. */
const GIZLI_ALAN = /^(gizliAnahtar|anahtar|apiAnahtari|apiKey|sifre|sifreOzeti|parola|jeton|token|sir|secret|pin|totp|ikiAdimGizli|gizli)$/i;

function sirlariAt(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sirlariAt);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, GIZLI_ALAN.test(k) && x !== undefined && x !== '' ? '***' : sirlariAt(x)]));
  return v;
}
const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x), 1);
const dosyaAdiTemizle = (s: string) => s.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 80);

/** Alt hesap adları: cari unvanı, kasa/banka adı, stok adı, önceki programdan aktarılan ad; yoksa ana hesap adı. */
function hesapAdlari(depo: TamDepo): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of cariler(depo, true)) { if (c.alacakHesabi) m.set(c.alacakHesabi, c.unvan); if (c.borcHesabi) m.set(c.borcHesabi, c.unvan); }
  for (const n of nakitHesaplar(depo, true)) m.set(n.hesap, n.ad);
  for (const h of depo.kartlar<{ kod: string; ad: string }>(HESAP_ADI_KARTI)) if (!m.has(h.kod)) m.set(h.kod, h.ad);
  return m;
}

export interface PaketSecenekleri {
  /** Diskte duran dosyalar (imzalı e-Defter, GİB beratları, belge görüntüleri): masaüstü katmanı ekler. */
  ekDosyalar?: readonly ZipDosyasi[];
  /** XBRL GL yevmiye üretiminde kaynak uygulama kimliği; yoksa aktarım kimliği yazılır (GİB'e gönderilmez). */
  yazilim?: YazilimKimligi;
}
export interface DisaAktarimPaketi { zip: Uint8Array; dosyaAdi: string; dosyalar: { ad: string; bayt: number; sha256: string }[]; uyarilar: string[]; ozet: string }

export function tamPaket(depo: TamDepo, kim: Kullanici, o: PaketSecenekleri = {}, zaman = new Date()): DisaAktarimPaketi {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Tam dışa aktarımı işletme sahibi ya da mali müşavir alır');
  const firma = firmaOku(depo);
  const fisler = [...depo.fisler()].sort((a, b) => a.tarih.localeCompare(b.tarih) || a.yevmiyeNo - b.yevmiyeNo);
  const adlar = hesapAdlari(depo);
  const ad = (h: string) => adlar.get(h) ?? anaHesap(h)?.ad ?? h;
  const uyarilar: string[] = [];
  const dosyalar: ZipDosyasi[] = [];
  const aciklama = new Map<string, string>();
  const ekle = (yol: string, bayt: string | Uint8Array, ne: string) => { dosyalar.push({ ad: yol, bayt }); aciklama.set(yol, ne); };

  // Hesap planı: kullanılan ve tanımlı bütün hesaplar
  const kullanilan = new Set([...fisler.flatMap(f => f.satirlar.map(s => s.hesap)), ...adlar.keys()]);
  const kodlar = [...new Set([...kullanilan, ...[...kullanilan].map(k => k.slice(0, 3))])].sort();
  ekle('hesap-plani.csv', csvYaz([['Hesap Kodu', 'Hesap Adı', 'Ana Hesap', 'Ana Hesap Adı', 'Tür', 'Normal Bakiye'],
    ...kodlar.map(k => { const a = anaHesap(k); return [k, ad(k), k.slice(0, 3), a?.ad ?? '', a?.tur ?? '', a?.normal ?? '']; })]), 'Kullanılan hesaplar ve alt hesap adları (Tekdüzen Hesap Planı)');

  // Yıllara göre hesap bakiyeleri (en alt hesap düzeyinde)
  const yillar = [...new Set(fisler.map(f => f.tarih.slice(0, 4)))];
  for (const yil of yillar) {
    const m = new Map<string, { b: bigint; a: bigint }>();
    for (const f of fisler) if (f.tarih.startsWith(yil)) for (const s of f.satirlar) { const x = m.get(s.hesap) ?? { b: 0n, a: 0n }; x.b += s.borc; x.a += s.alacak; m.set(s.hesap, x); }
    const satirlar = [...m].sort(([a], [b]) => a.localeCompare(b)).map(([h, x]) => [h, ad(h), tlYaz(x.b), tlYaz(x.a), tlYaz(x.b > x.a ? x.b - x.a : 0n), tlYaz(x.a > x.b ? x.a - x.b : 0n)]);
    ekle(`hesap-bakiyeleri-${yil}.csv`, csvYaz([['Hesap Kodu', 'Hesap Adı', 'Borç', 'Alacak', 'Borç Bakiye', 'Alacak Bakiye'], ...satirlar]), `${yil} yılı hesap bakiyeleri (alt hesap düzeyinde)`);
  }

  // Yevmiye: yasal madde numarası (yıl boyunca müteselsil, tarih sırası)
  const madde = new Map<number, number>();
  for (const yil of yillar) for (const [no, m] of maddeNumaralari(depo, Number(yil))) madde.set(no, m);
  const yev: unknown[][] = [['Yıl', 'Madde No', 'Fiş No', 'Tarih', 'Açıklama', 'Belge Türü', 'Belge No', 'Belge Tarihi', 'Hesap Kodu', 'Hesap Adı', 'Borç', 'Alacak', 'Satır Açıklaması', 'Döviz', 'Döviz Tutarı', 'Kur', 'İptal Eden Fiş', 'İptal Ettiği Fiş']];
  for (const f of fisler) {
    const b = belgeTuru(depo, f);
    for (const s of f.satirlar) yev.push([f.tarih.slice(0, 4), madde.get(f.yevmiyeNo), f.yevmiyeNo, f.tarih, f.aciklama, b.tur, b.no, b.tarih, s.hesap, ad(s.hesap), tlYaz(s.borc), tlYaz(s.alacak), s.aciklama ?? '',
      s.doviz?.birim ?? '', s.doviz ? tlYaz(s.doviz.tutar) : '', s.doviz?.kur ?? '', f.iptalEdenFis ?? '', f.tersKayitOlduguFis ?? '']);
  }
  ekle('yevmiye.csv', csvYaz(yev), 'Bütün yevmiye kayıtları; Madde No yasal yevmiye madde numarasıdır');

  // Cariler
  ekle('cariler.csv', csvYaz([['Cari Kodu', 'Tür', 'Unvan', 'Vergi No', 'Vergi Dairesi', 'Adres', 'İlçe', 'İl', 'Ülke', 'E-posta', 'Telefon', 'IBAN', 'Muhasebe Kodu', 'Tedarikçi Muhasebe Kodu', 'Vade Gün', 'e-Fatura', 'Pasif', 'Borç Bakiye', 'Alacak Bakiye'],
    ...cariler(depo, true).map(c => { const b = cariBakiyesi(depo.fisler(), c); return [c.kod, c.tur, c.unvan, c.vergiNo, c.vergiDairesi, c.adres, c.ilce, c.il, c.ulke, c.eposta, c.telefon, c.iban, c.alacakHesabi ?? c.borcHesabi, c.alacakHesabi ? c.borcHesabi : '', c.vadeGun, c.eFatura ? 'evet' : 'hayır', c.pasif ? 'evet' : 'hayır', tlYaz(b.borc), tlYaz(b.alacak)]; })]),
  'Cari kartlar (kişisel veri içerir) ve bakiyeleri');

  // Stoklar
  ekle('stoklar.csv', csvYaz([['Stok Kodu', 'Stok Adı', 'Birim', 'KDV Oranı', 'Barkod', 'Satış Fiyatı', 'Stok Hesabı', 'Miktar', 'Birim Maliyet', 'Tutar'],
    ...stoklar(depo).map(s => { const d = stokDurumu(depo, s.kod); return [s.kod, s.ad, s.birim, s.kdvOrani, s.barkod, s.satisFiyati !== undefined ? tlYaz(s.satisFiyati) : '', s.stokHesabi, miktarYaz(d.miktar), tlYaz(d.ortalamaMaliyet), tlYaz(d.tutar)]; })]),
  'Stok kartları, eldeki miktar ve ortalama maliyet');
  ekle('stok-hareketleri.csv', csvYaz([['No', 'Stok Kodu', 'Tarih', 'Tür', 'Miktar', 'Tutar', 'Belge', 'Açıklama', 'Depo', 'Fiş No'],
    ...stokHareketleri(depo).map(h => [h.no, h.stokKodu, h.tarih, h.tur === 'giris' ? 'Giriş' : 'Çıkış', miktarYaz(h.miktar), tlYaz(h.tutar), h.belge, h.aciklama, h.depoKodu ?? 'MERKEZ', h.yevmiyeNo ?? ''])]),
  'Bütün stok giriş ve çıkışları');

  // Faturalar: liste ve UBL-TR XML'leri
  const fl: unknown[][] = [['Kaynak', 'Yön', 'Fatura No', 'Tarih', 'ETTN', 'Cari / Karşı Taraf', 'Vergi No', 'Para Birimi', 'Matrah', 'KDV', 'Tevkifat', 'Ödenecek', 'Fiş No', 'XML']];
  const ebMap = new Map(ebelgeler(depo).map(e => [e.faturaNo, e]));
  for (const f of faturalar(depo)) {
    const e = ebMap.get(f.no);
    const xmlYol = e?.xml ? `faturalar/${f.tur === 'satis' ? 'giden' : 'gelen'}/${dosyaAdiTemizle(f.no)}.xml` : '';
    if (e?.xml) ekle(xmlYol, e.xml, 'UBL-TR e-Fatura/e-Arşiv');
    fl.push(['Denk', f.tur, f.no, f.tarih, e?.ettn ?? '', f.cariUnvan, f.cariVergiNo ?? '', f.paraBirimi, tlYaz(f.toplam.matrahTL), tlYaz(f.toplam.kdvTL), tlYaz(f.toplam.tevkifatTL), tlYaz(f.toplam.odenecekTL), f.yevmiyeNo, xmlYol]);
  }
  for (const g of depo.kartlar<{ ettn: string; xml: string; okunan?: { no: string; tarih: string; satici: { vkn: string; unvan: string } } }>('ebelge-gelen')) {
    if (!g.xml) continue;
    const yol = `faturalar/gelen-kutusu/${dosyaAdiTemizle(g.okunan?.no ?? g.ettn)}.xml`;
    if (aciklama.has(yol)) continue;
    ekle(yol, g.xml, 'Entegratörden gelen e-Fatura');
    fl.push(['Gelen kutusu', 'alis', g.okunan?.no ?? '', g.okunan?.tarih ?? '', g.ettn, g.okunan?.satici.unvan ?? '', g.okunan?.satici.vkn ?? '', '', '', '', '', '', '', yol]);
  }
  for (const a of aktarilanFaturalar(depo)) {
    // Kâğıt faturanın (ör. Paraşüt'ten e-belgesiz gelen) XML'i yoktur; yalnız listede yer alır.
    const yol = a.xml ? `faturalar/onceki-program/${a.yon}/${dosyaAdiTemizle(a.no)}.xml` : '';
    if (yol && aciklama.has(yol)) continue;
    if (yol) ekle(yol, a.xml, 'Önceki programdan aktarılan fatura');
    fl.push(['Önceki program', a.yon, a.no, a.tarih, a.ettn, a.yon === 'satis' ? a.aliciUnvan : a.saticiUnvan, a.yon === 'satis' ? a.aliciVkn : a.saticiVkn, a.paraBirimi, tlYaz(a.matrah), tlYaz(a.kdv), tlYaz(a.tevkifat), tlYaz(a.odenecek), '', yol]);
  }
  ekle('faturalar.csv', csvYaz(fl), 'Bütün faturaların listesi ve XML dosyalarının yeri');

  // XBRL GL yevmiye: kilitli her ay için (açık ay e-Defter'e hazır değildir)
  if (firma) {
    const yazilim = o.yazilim ?? { ureticiNo: firma.vergiNo, uretici: URUN.ad, uygulama: `${URUN.ad} dışa aktarım`, surum: '1' };
    for (const donem of [...depo.kilitliDonemler()].sort()) {
      if (edefterKaydi(depo, donem)?.disProgram) continue; // asıl dosya önceki programda; ekDosyalar'da gelir
      try {
        const y = xbrlGlUret(depo, donem, 'Y', zaman, yazilim);
        ekle(`xbrl-gl-yevmiye/${y.dosyaAdi}`, y.xml, 'XBRL GL yevmiye (GİB e-Defter şeması, imzasız; aktarım içindir, GİB\'e gönderilmez)');
      } catch (e) { uyarilar.push(`${donem} XBRL GL yevmiyesi üretilemedi: ${(e as Error).message}`); }
    }
  }
  for (const d of o.ekDosyalar ?? []) ekle(`ekler/${d.ad}`, d.bayt, 'Diskteki asıl dosya (imzalı e-Defter, berat ya da belge)');

  // Kayıpsız döküm
  const turler = depo.kartTurleri?.() ?? [];
  if (!depo.kartTurleri) uyarilar.push('Bu depo kart türlerini listelemiyor; denk-yedek.json yalnız fişleri içerir');
  const kartlar = Object.fromEntries(turler.filter(t => !GIZLI_TURLER.has(t)).map(t => [t, sirlariAt(depo.kartlar(t))]));
  const zincir = new Defter(depo).dogrula();
  if (zincir !== null) uyarilar.push(`Fiş özet zinciri #${zincir} numaralı fişte bozuk; döküm yine alındı`);
  ekle('denk-yedek.json', json({ urun: URUN.ad, bicim: 1, olusturma: zaman.toISOString(), zincirSaglam: zincir === null, kilitliDonemler: [...depo.kilitliDonemler()].sort(), fisler: fisler as Fis[], denetim: depo.denetimKayitlari(), kartlar }),
    'Kayıpsız tam döküm (Denk\'e geri yükleme ve inceleme için); şifre ve anahtarlar içermez');

  // Açıklama ve içindekiler
  const icindekiler = dosyalar.map(d => ({ ad: d.ad, bayt: typeof d.bayt === 'string' ? Buffer.byteLength(d.bayt) : d.bayt.byteLength, sha256: createHash('sha256').update(d.bayt).digest('hex') }));
  const benioku = [
    `${URUN.ad} tam dışa aktarım paketi`,
    `Firma: ${firma?.unvan ?? '-'} (${firma?.vergiNo ?? '-'})`, `Oluşturma: ${zaman.toISOString()}`, `Fiş sayısı: ${fisler.length}, yıllar: ${yillar.join(', ') || '-'}`, '',
    'Bu paket işletmenin bütün muhasebe kayıtlarını içerir. Başka bir muhasebe programına geçerken:',
    '1. Hesap planı: hesap-plani.csv',
    '2. Açılış: geçiş tarihindeki hesap-bakiyeleri-YYYY.csv dosyasından açılış fişi',
    '3. Geçmiş kayıtlar: e-Defter tutuluyorsa ekler/ içindeki imzalı yevmiye dosyaları (GİB şeması, her program okur); yoksa yevmiye.csv',
    '4. Cariler ve stoklar: cariler.csv, stoklar.csv',
    '5. Faturalar: faturalar/ klasöründeki UBL-TR XML dosyaları, liste faturalar.csv',
    '', 'CSV dosyaları UTF-8, noktalı virgülle ayrılmıştır; tutarlar Türkçe yazımdadır (1.234,56). Excel çift tıkla açar.',
    'Defter ve belgeler VUK 253 gereği 5 yıl, TTK 82 gereği 10 yıl saklanmalıdır; bu paketi güvenli bir yerde tutun.',
    'Paket kişisel veri içerir (KVKK). Şifreler, API anahtarları ve bağlantı sırları pakete konmadı.', '',
    'Dosyalar:', ...icindekiler.map(i => `- ${i.ad}: ${aciklama.get(i.ad)} (${i.bayt} bayt, SHA-256 ${i.sha256})`),
    ...(uyarilar.length ? ['', 'Uyarılar:', ...uyarilar.map(u => `- ${u}`)] : []),
  ].join('\r\n');
  const manifest = json({ urun: URUN.ad, bicim: 1, olusturma: zaman.toISOString(), firma: firma ? { unvan: firma.unvan, vergiNo: firma.vergiNo } : null, fisSayisi: fisler.length, zincirSaglam: zincir === null, dosyalar: icindekiler.map(i => ({ ...i, aciklama: aciklama.get(i.ad) })), uyarilar });
  const zip = zipYaz([{ ad: 'BENIOKU.txt', bayt: '﻿' + benioku }, { ad: 'icindekiler.json', bayt: manifest }, ...dosyalar], zaman);
  const oz = createHash('sha256').update(zip).digest('hex');
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'tam dışa aktarım', ayrinti: `${dosyalar.length} dosya, ${fisler.length} fiş, SHA-256 ${oz.slice(0, 16)}` });
  return { zip, dosyaAdi: `${URUN.kisaAd}-disa-aktarim-${firma?.vergiNo ?? 'firma'}-${zaman.toISOString().slice(0, 10)}.zip`, dosyalar: icindekiler, uyarilar, ozet: oz };
}
