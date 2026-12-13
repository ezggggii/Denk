import { createHash } from 'node:crypto';
import { DefterHatasi, dovizTL, type Defter, type DovizBilgisi, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { tlOku, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariBakiyesi, cariler, type Cari } from '../kartlar/cari.ts';
import { alisAnahtari, faturaIptali, faturalar } from '../belge/fatura.ts';
import { nakitBakiyesi, nakitHareketiKaydet, nakitHesapOku } from '../kartlar/nakit.ts';

/**
 * Banka hareketleri ve eşleştirme (hizmetler: banka.hareket, banka.kural).
 *
 * Akış: ekstre dosyası okunur → her hareket "bekliyor" olarak saklanır (aynı ekstre ikinci kez yüklenirse
 * tekrar eden hareket eklenmez) → program her hareket için karşı hesap önerir → kişi onaylar → fiş yazılır.
 * Öneri sırası: kullanıcının kuralı > carinin vergi numarası ya da unvanı > (ileride) yapay zekâ.
 * Onay olmadan fiş yazılmaz. Onaylanmış hareket değiştirilemez ve silinemez; geri almak için fişi ters kayıtla iptal edilir.
 */
export type HareketDurumu = 'bekliyor' | 'eslesti' | 'yok-sayildi';

export interface BankaHareketi {
  id: string;
  hesapKodu: string;
  tarih: string;
  aciklama: string;
  /** Artı: hesaba giriş, eksi: çıkış. Hesabın para biriminin kuruşu. */
  tutar: bigint;
  /** Ekstredeki bakiye (varsa) */
  bakiye?: bigint;
  durum: HareketDurumu;
  yevmiyeNo?: number;
  yokSaymaGerekcesi?: string;
  yuklenme: string;
  /**
   * Bu hesapta aynı gün aynı tutarlı ama açıklaması farklı bir hareket zaten vardı (başka biçimde indirilmiş ekstre
   * olabilir: PDF ve Excel açıklamaları farklı yazar). Toplu onayda atlanır, kullanıcı kontrol eder.
   */
  olasiTekrar?: string;
  /** Yanlış eşleşip geri alınan fişler: asıl fiş ve onu iptal eden ters kayıt */
  geriAlinan?: { yevmiyeNo: number; tersNo: number; gerekce: string }[];
}

export interface EkstreSutunlari {
  tarih: number;
  aciklama: number;
  /** Tek sütunda işaretli tutar ya da ayrı borç/alacak sütunları */
  tutar?: number;
  giris?: number;
  cikis?: number;
  bakiye?: number;
}

const KART = 'banka-hareket', KURAL = 'banka-kural';
const ISLEYEBILIR = new Set(['sahip', 'calisan', 'mali-musavir', 'sistem']);

/** Türkçe harfleri sadeleştirip küçültür: banka açıklamaları çoğu zaman Türkçe harfsizdir. */
export const sadelestir = (s: string) => s.toLocaleLowerCase('tr').replace(/[çğıöşüâî]/g, h => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i' })[h]!).replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Ayırıcısı ; ya da , olan, tırnak destekli CSV okur. Tırnaklı alan satır sonu içerebilir (metin tek geçişte okunur).
 * Ayırıcı ilk satıra göre değil, ilk 20 satırda en tutarlı sütun sayısını verene göre seçilir: bankalar çoğu zaman
 * başa ayırıcısı farklı bir başlık satırı koyar.
 */
export function csvOku(metin: string): string[][] {
  const temiz = metin.replace(/^\uFEFF/, '');
  const ayirici = csvAyirici(temiz);
  const kayitlar: string[][] = [];
  let alanlar: string[] = [], alan = '', tirnak = false, bos = true;
  const kayitBitir = () => {
    alanlar.push(alan.trim());
    // Yalnız boşluktan oluşan satırlar eskisi gibi atlanır
    if (!bos || alanlar.length > 1 || alanlar[0]) kayitlar.push(alanlar);
    alanlar = []; alan = ''; bos = true;
  };
  for (let i = 0; i < temiz.length; i++) {
    const c = temiz[i]!;
    if (tirnak) {
      if (c === '"' && temiz[i + 1] === '"') { alan += '"'; i++; }
      else if (c === '"') tirnak = false;
      else alan += c;
    } else if (c === '"') { tirnak = true; bos = false; }
    else if (c === ayirici) { alanlar.push(alan.trim()); alan = ''; bos = false; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && temiz[i + 1] === '\n') i++; kayitBitir(); }
    else alan += c;
  }
  if (alan || alanlar.length || !bos) kayitBitir();
  return kayitlar;
}

/** İlk 20 dolu satırda (tırnak dışında) her adayın sayısı; en çok satırda aynı (sıfır olmayan) sayıyı veren seçilir. Eşitlikte ';'. */
function csvAyirici(metin: string): ';' | ',' {
  const satirlar = metin.split(/\r?\n/).filter(s => s.trim()).slice(0, 20);
  const puan = (a: string) => {
    const sayilar = new Map<number, number>();
    for (const satir of satirlar) {
      let n = 0, tirnak = false;
      for (const c of satir) { if (c === '"') tirnak = !tirnak; else if (c === a && !tirnak) n++; }
      if (n) sayilar.set(n, (sayilar.get(n) ?? 0) + 1);
    }
    return Math.max(0, ...sayilar.values());
  };
  return puan(',') > puan(';') ? ',' : ';';
}

/** 31.12.2026, 31/12/2026 ya da 2026-12-31 → 2026-12-31 */
export function tarihOku(s: string): string {
  let m = /^(\d{2})[./](\d{2})[./](\d{4})/.exec(s.trim());
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : (m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim())) ? `${m[1]}-${m[2]}-${m[3]}` : '';
  if (!iso || Number.isNaN(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) throw new DefterHatasi('EKSTRE', `Tarih okunamadı: ${s}`);
  return iso;
}

const tutarOku = (s: string) => { try { return tlOku(s); } catch { throw new DefterHatasi('EKSTRE', `Tutar okunamadı: ${s}`); } };

export interface YuklemeSonucu { eklenen: BankaHareketi[]; tekrar: number; hatalar: string[]; /** Olası tekrar uyarıları (eklendi ama kontrol edilmeli) */ uyarilar: string[] }

/**
 * Ekstre satırlarını yükler. Başlık satırı ve okunamayan satırlar atlanır ve listelenir; hiçbir satır sessizce kaybolmaz.
 * Aynı dosya ikinci kez yüklenirse hareketler tekrar eklenmez.
 */
export function ekstreYukle(depo: TamDepo, hesapKodu: string, satirlar: string[][], s: EkstreSutunlari, kim: Kullanici, baslikVar = true, zaman = new Date()): YuklemeSonucu {
  if (!ISLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü ekstre yükleyemez`);
  const h = nakitHesapOku(depo, hesapKodu);
  if (!h || h.tur !== 'banka') throw new DefterHatasi('BULUNAMADI', `Banka hesabı yok: ${hesapKodu}`);
  if (s.tutar === undefined && (s.giris === undefined || s.cikis === undefined)) throw new DefterHatasi('EKSTRE', 'Tutar sütunu ya da giriş ve çıkış sütunları belirtilmeli');
  const sonuc: YuklemeSonucu = { eklenen: [], tekrar: 0, hatalar: [], uyarilar: [] };
  const gorulen = new Map<string, number>();
  // Bakiye sütunu yoksa birebir tekrar ancak açıklama aynıysa yakalanır. Aynı gün + aynı tutar eşleşen eski hareketler,
  // bu yüklemede birebir eşleşmeyenlerden birer birer "olası tekrar" diye işaretlenir.
  const eskiler = new Map<string, string[]>();
  for (const x of hareketler(depo, hesapKodu)) { const k = `${x.tarih}|${x.tutar}`; eskiler.set(k, [...(eskiler.get(k) ?? []), x.id]); }
  const sahiplen = (k: string, id: string) => { const l = eskiler.get(k); const i = l?.indexOf(id) ?? -1; if (i >= 0) l!.splice(i, 1); return i >= 0; };
  const yeniler: BankaHareketi[] = [];
  return depo.islemde(() => {
    satirlar.forEach((r, i) => {
      if (baslikVar && i === 0) return;
      try {
        const tarih = tarihOku(r[s.tarih] ?? '');
        const aciklama = (r[s.aciklama] ?? '').trim();
        let tutar: bigint;
        if (s.tutar !== undefined) tutar = tutarOku(r[s.tutar] ?? '');
        else {
          const g = r[s.giris!] ? tutarOku(r[s.giris!]!) : 0n, c = r[s.cikis!] ? tutarOku(r[s.cikis!]!) : 0n;
          if (g < 0n || c < 0n || (g !== 0n && c !== 0n)) throw new DefterHatasi('EKSTRE', 'Giriş ve çıkış aynı satırda dolu ya da eksi');
          tutar = g - c;
        }
        if (tutar === 0n) throw new DefterHatasi('EKSTRE', 'Tutar sıfır');
        const bakiye = s.bakiye !== undefined && r[s.bakiye] ? tutarOku(r[s.bakiye]!) : undefined;
        const temel = [hesapKodu, tarih, tutar, aciklama, bakiye ?? ''].join('|');
        const tekrarNo = (gorulen.get(temel) ?? 0) + 1;
        gorulen.set(temel, tekrarNo);
        const id = createHash('sha256').update(`${temel}|${tekrarNo}`).digest('hex').slice(0, 20);
        if (depo.kart(KART, id)) { sahiplen(`${tarih}|${tutar}`, id); sonuc.tekrar++; return; }
        yeniler.push({ id, hesapKodu, tarih, aciklama, tutar, ...(bakiye !== undefined ? { bakiye } : {}), durum: 'bekliyor', yuklenme: zaman.toISOString() });
      } catch (e) {
        sonuc.hatalar.push(`Satır ${i + 1}: ${(e as Error).message}`);
      }
    });
    for (const h of yeniler) {
      const k = `${h.tarih}|${h.tutar}`, aday = eskiler.get(k)?.[0];
      const hareket: BankaHareketi = aday ? { ...h, olasiTekrar: aday } : h;
      if (aday) {
        sahiplen(k, aday);
        const eski = hareketOku(depo, aday)!;
        sonuc.uyarilar.push(`${h.tarih} ${h.aciklama || '(açıklamasız)'}: aynı gün aynı tutarda "${eski.aciklama}" zaten var; tekrar olabilir, kontrol edin`);
      }
      depo.kartYaz(KART, h.id, hareket);
      sonuc.eklenen.push(hareket);
    }
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'ekstre yükleme', ayrinti: `${hesapKodu} · ${sonuc.eklenen.length} yeni, ${sonuc.tekrar} tekrar, ${sonuc.uyarilar.length} olası tekrar, ${sonuc.hatalar.length} okunamadı` });
    return sonuc;
  });
}

export const hareketOku = (depo: TamDepo, id: string) => depo.kart<BankaHareketi>(KART, id);
export const hareketler = (depo: TamDepo, hesapKodu?: string, durum?: HareketDurumu) =>
  depo.kartlar<BankaHareketi>(KART).filter(h => (!hesapKodu || h.hesapKodu === hesapKodu) && (!durum || h.durum === durum))
    .sort((a, b) => a.tarih.localeCompare(b.tarih) || a.id.localeCompare(b.id));

// ───────────────────────── Kurallar ve öneri ─────────────────────────

export interface EslestirmeKurali {
  id: string;
  /** Açıklamada geçmesi gereken metin (büyük/küçük harf ve Türkçe harf farkı gözetilmez) */
  icerir: string;
  yon?: 'giris' | 'cikis';
  hesap: string;
  aciklama?: string;
}

export function kuralEkle(depo: TamDepo, k: Omit<EslestirmeKurali, 'id'>, kim: Kullanici): EslestirmeKurali {
  if (!ISLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü kural ekleyemez`);
  if (sadelestir(k.icerir).length < 3) throw new DefterHatasi('KURAL', 'Kural metni en az 3 harf olmalı');
  if (!anaHesap(k.hesap)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${k.hesap}`);
  const kural = { ...k, id: `K${String(depo.seriSonraki('banka-kural')).padStart(4, '0')}` };
  depo.kartYaz(KURAL, kural.id, kural);
  return kural;
}
export const kurallar = (depo: TamDepo) => depo.kartlar<EslestirmeKurali>(KURAL);

export interface Oneri {
  hesap: string;
  kaynak: 'kural' | 'cari';
  /** 0-100 */
  guven: number;
  gerekce: string;
  cariKodu?: string;
}

/** Bekleyen hareket için karşı hesap önerileri, en güçlüsü başta. */
export function oneriler(depo: TamDepo, h: BankaHareketi): Oneri[] {
  const metin = sadelestir(h.aciklama);
  const yon = h.tutar > 0n ? 'giris' : 'cikis';
  const sonuc: Oneri[] = [];
  for (const k of kurallar(depo)) {
    if ((k.yon && k.yon !== yon) || !metin.includes(sadelestir(k.icerir))) continue;
    sonuc.push({ hesap: k.hesap, kaynak: 'kural', guven: 95, gerekce: `Kural ${k.id}: "${k.icerir}"` });
  }
  const fisler = depo.fisler();
  const tutar = h.tutar < 0n ? -h.tutar : h.tutar;
  for (const c of cariler(depo)) {
    const hesap = yon === 'giris' ? c.alacakHesabi : c.borcHesabi;
    if (!hesap) continue;
    const vknVar = !!c.vergiNo && metin.replace(/ /g, '').includes(c.vergiNo);
    const unvanVar = unvanGeciyor(metin, c);
    if (!vknVar && !unvanVar) continue;
    const b = cariBakiyesi(fisler, c);
    const acik = yon === 'giris' ? b.alacak : b.borc;
    const tutarTutuyor = acik === tutar;
    // Tutar açık bakiyeye eşit değilse tek bir faturanın ödenecek tutarına eşit mi (kısmi tahsilat/ödemede en sık durum)?
    const fatura = tutarTutuyor ? undefined : faturalar(depo, yon === 'giris' ? 'satis' : 'alis')
      .find(f => f.cariKodu === c.kod && f.toplam.odenecekTL === tutar && !faturaIptali(depo, f.tur === 'alis' ? alisAnahtari(f) : f.no));
    sonuc.push({
      hesap, kaynak: 'cari', cariKodu: c.kod,
      guven: (vknVar ? 70 : 55) + (tutarTutuyor ? 20 : fatura ? 15 : 0),
      gerekce: `${vknVar ? 'Vergi numarası' : 'Unvan'} açıklamada geçiyor${tutarTutuyor ? ', tutar açık bakiyeye eşit' : fatura ? `, tutar ${fatura.no} faturasına eşit` : ''}: ${c.unvan}`,
    });
  }
  return sonuc.sort((a, b) => b.guven - a.guven);
}

const SIRKET_EKLERI = new Set(['ltd', 'sti', 'as', 'a', 's', 'san', 'tic', 've', 'limited', 'sirketi', 'anonim']);
function unvanGeciyor(metin: string, c: Cari): boolean {
  const kelimeler = sadelestir(c.unvan).split(' ').filter(k => k.length > 2 && !SIRKET_EKLERI.has(k));
  if (!kelimeler.length) return false;
  const anlamli = kelimeler.slice(0, 2);
  const m = ` ${metin} `;
  return anlamli.every(k => m.includes(` ${k} `));
}

// ───────────────────────── Onay ─────────────────────────

export interface OnayGirdisi {
  karsiHesap?: string;
  /** Masrafı ana tutardan ayırmak için: [{ hesap: '320.0001', tutar }, { hesap: '780', tutar: masraf }] */
  karsiSatirlar?: { hesap: string; tutar: Kurus; aciklama?: string }[];
  /** Döviz hesabında zorunlu: kur ve kaynağı (KurServisi) */
  kur?: { kur: string; kaynak?: string };
  /** Dövizde TL karşılığı; verilmezse döviz × kur */
  tutarTL?: Kurus;
}

/** Hareketi onaylar: fişini yazar, hareketi "eşleşti" yapar. İkisi tek işlemde. */
export function hareketOnayla(depo: TamDepo, defter: Defter, id: string, g: OnayGirdisi, kim: Kullanici): Fis {
  const h = hareketOku(depo, id);
  if (!h) throw new DefterHatasi('BULUNAMADI', `Hareket yok: ${id}`);
  if (h.durum !== 'bekliyor') throw new DefterHatasi('DURUM', `Hareket ${h.durum === 'eslesti' ? 'zaten eşleşti' : 'yok sayılmış'}`);
  const hesap = nakitHesapOku(depo, h.hesapKodu)!;
  const tutar = h.tutar < 0n ? -h.tutar : h.tutar;
  let doviz: DovizBilgisi | undefined;
  let tl = tutar;
  if (hesap.paraBirimi !== 'TRY') {
    if (!g.kur) throw new DefterHatasi('DOVIZ', `${hesap.kod} ${hesap.paraBirimi} hesabı; onay için kur gerekli`);
    doviz = { birim: hesap.paraBirimi, tutar, kur: g.kur.kur, ...(g.kur.kaynak ? { kaynak: g.kur.kaynak } : {}) };
    tl = g.tutarTL ?? dovizTL(doviz);
  }
  if (!g.karsiHesap && !g.karsiSatirlar) throw new DefterHatasi('KARSI', 'Karşı hesap seçilmeli');
  return depo.islemde(() => {
    const fis = nakitHareketiKaydet(depo, defter, {
      hesapKodu: h.hesapKodu, tarih: h.tarih, yon: h.tutar > 0n ? 'giris' : 'cikis', tutar: tl, ...(doviz ? { doviz } : {}),
      karsiHesap: g.karsiHesap ?? '', ...(g.karsiSatirlar ? { karsiSatirlar: g.karsiSatirlar } : {}), aciklama: h.aciklama || 'Banka hareketi',
    }, kim);
    depo.kartYaz(KART, id, { ...h, durum: 'eslesti', yevmiyeNo: fis.yevmiyeNo });
    return fis;
  });
}

export interface TopluSonuc { onaylanan: number; hatalar: { id: string; hata: string }[] }

/** Seçilen hareketleri en güçlü önerileriyle onaylar. Her hareket kendi işleminde; biri hata verirse ötekiler etkilenmez. */
export function topluOnayla(depo: TamDepo, defter: Defter, idler: string[], kim: Kullanici, enAzGuven = 90): TopluSonuc {
  const s: TopluSonuc = { onaylanan: 0, hatalar: [] };
  for (const id of idler) {
    try {
      const h = hareketOku(depo, id);
      if (!h) throw new Error('hareket yok');
      if (h.olasiTekrar) throw new Error('olası tekrar: önce elle kontrol edin');
      const o = oneriler(depo, h)[0];
      if (!o || o.guven < enAzGuven) throw new Error(`güvenilir öneri yok (en az %${enAzGuven} gerekir)`);
      hareketOnayla(depo, defter, id, { karsiHesap: o.hesap }, kim);
      s.onaylanan++;
    } catch (e) { s.hatalar.push({ id, hata: (e as Error).message }); }
  }
  return s;
}

/** Kayıt gerektirmeyen hareketi (örneğin kendi hesaplar arası, zaten kayıtlı) gerekçeyle yok sayar; geri alınabilir. */
export function hareketYokSay(depo: TamDepo, id: string, gerekce: string, kim: Kullanici, zaman = new Date()) {
  if (!ISLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü hareket yok sayamaz`);
  const h = hareketOku(depo, id);
  if (!h) throw new DefterHatasi('BULUNAMADI', `Hareket yok: ${id}`);
  if (h.durum !== 'bekliyor') throw new DefterHatasi('DURUM', 'Yalnız bekleyen hareket yok sayılır');
  if (!gerekce.trim()) throw new DefterHatasi('GEREKCE', 'Yok saymak için gerekçe zorunlu');
  depo.islemde(() => {
    depo.kartYaz(KART, id, { ...h, durum: 'yok-sayildi', yokSaymaGerekcesi: gerekce });
    depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'banka hareketi yok sayıldı', ayrinti: `${h.tarih} ${h.aciklama} · ${gerekce}` });
  });
}

export function yokSaymayiGeriAl(depo: TamDepo, id: string, kim: Kullanici) {
  if (!ISLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü bu işlemi yapamaz`);
  const h = hareketOku(depo, id);
  if (h?.durum !== 'yok-sayildi') throw new DefterHatasi('DURUM', 'Hareket yok sayılmış değil');
  const { yokSaymaGerekcesi: _, ...geri } = h;
  depo.kartYaz(KART, id, { ...geri, durum: 'bekliyor' });
}

/**
 * Yanlış hesapla onaylanmış hareketi geri alır: fişi ters kayıtla iptal eder (silmez) ve hareketi yeniden "bekliyor"
 * yapar; doğru hesapla tekrar onaylanabilir. Ters kayıt ve hareket tek işlemde. Fiş başka yoldan iptal edilmişse
 * yalnız hareket bekleyene döner.
 */
export function hareketGeriAl(depo: TamDepo, defter: Defter, id: string, tarih: string, gerekce: string, kim: Kullanici): Fis | undefined {
  if (!ISLEYEBILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} rolü bu işlemi yapamaz`);
  const h = hareketOku(depo, id);
  if (!h) throw new DefterHatasi('BULUNAMADI', `Hareket yok: ${id}`);
  if (h.durum !== 'eslesti' || h.yevmiyeNo === undefined) throw new DefterHatasi('DURUM', 'Yalnız onaylanmış (eşleşmiş) hareket geri alınır');
  if (!gerekce.trim()) throw new DefterHatasi('GEREKCE', 'Geri almak için gerekçe zorunlu');
  const no = h.yevmiyeNo;
  return depo.islemde(() => {
    const asil = depo.fisler().find(f => f.yevmiyeNo === no);
    const ters = asil?.iptalEdenFis ? undefined : defter.tersKayit(no, tarih, `banka hareketi geri alındı: ${gerekce}`, kim);
    const { yevmiyeNo: _, ...geri } = h;
    depo.kartYaz(KART, id, { ...geri, durum: 'bekliyor', geriAlinan: [...(h.geriAlinan ?? []), { yevmiyeNo: no, tersNo: ters?.yevmiyeNo ?? asil?.iptalEdenFis ?? 0, gerekce }] });
    return ters;
  });
}

// ───────────────────────── Mutabakat ─────────────────────────

export interface Mutabakat { defterBakiyesi: Kurus; ekstreBakiyesi: Kurus; fark: Kurus; bekleyen: number; tamam: boolean }

/** Ekstredeki bakiye ile defterdeki banka bakiyesini karşılaştırır (döviz hesabında döviz bakiyesi). */
export function bankaMutabakati(depo: TamDepo, hesapKodu: string, tarih: string, ekstreBakiyesi: Kurus): Mutabakat {
  const h = nakitHesapOku(depo, hesapKodu);
  if (!h) throw new DefterHatasi('BULUNAMADI', `Hesap yok: ${hesapKodu}`);
  const b = nakitBakiyesi(depo.fisler(), h, tarih);
  const defterBakiyesi = h.paraBirimi === 'TRY' ? b.tl : b.doviz!;
  const bekleyen = hareketler(depo, hesapKodu, 'bekliyor').filter(x => x.tarih <= tarih).length;
  const fark = ekstreBakiyesi - defterBakiyesi;
  return { defterBakiyesi, ekstreBakiyesi, fark, bekleyen, tamam: fark === 0n && bekleyen === 0 };
}
