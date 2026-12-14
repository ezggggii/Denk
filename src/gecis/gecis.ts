import { createHash } from 'node:crypto';
import { DefterHatasi, type Defter, type Fis, type FisGirdisi, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { DEVIR_KARTI, GECIS_BELGE_KARTI, HESAP_ADI_KARTI, edefterKaydi, type BelgeTuru, type EDefterKaydi, type MaddeDeviri } from '../edefter/edefter.ts';
import { ublCoz } from '../ebelge/ubl.ts';
import { zipAc } from '../genel/xlsx.ts';
import { cariAc, cariBul, type CariGirdisi, type CariTuru } from '../kartlar/cari.ts';
import { vergiKimligi } from '../kartlar/kimlik.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { faturaOku } from '../belge/fatura.ts';
import { MIKTAR_OLCEGI, stokHareketiYaz, stokKartiAc, stokOku } from '../stok/stok.ts';
import { sadelestir } from '../banka/hareket.ts';
import { beratOku, yevmiyeAkisOku, yevmiyeOku, type BaytAkisi, type OkunanYevmiye } from './edefterOku.ts';
import { baslikBul, esnekTarih, esnekTutar, hesapKoduCevir, type TabloAlani } from './tablo.ts';

/**
 * Başka muhasebe programından Denk'e geçiş (hizmet: genel.gecis). Kullanıcı eski programındaki (Logo, Mikro, Zirve,
 * Luca, ETA, Paraşüt, Mihsap...) her şeyi getirip kaldığı yerden devam eder:
 *
 * 1. Hesap planı: alt hesap kodları ve adları (e-Defter'de alt hesap adı geçişte değişmesin diye saklanır).
 * 2. Açılış (devir) fişi: geçiş tarihindeki hesap bakiyelerinden tek fiş. Borç ve alacak tutmazsa yazılmaz.
 * 3. Geçmiş fişler: GİB e-Defter yevmiye dosyalarından (en sağlam yol, her program aynı şemayı üretir) ya da yevmiye
 *    Excel'inden. e-Defter'den gelen aylar kilitlenir; beratı eski programda alınmışsa Denk o ayı bir daha göndermez.
 * 4. Yevmiye madde numarası: hesap dönemi boyunca müteselsildir (VUK 215, 219; e-Defter şeması). Yıl ortasında geçişte
 *    eski programın son madde numarası kaydedilir, Denk oradan sürer (src/edefter/edefter.ts maddeNumaralari).
 * 5. Cari ve stok kartları: Excel'den; eski programın cari muhasebe hesabı (120.01.001 gibi) korunur, stokta açılış
 *    miktarı ve maliyeti girilir.
 * 6. Faturalar: GİB portalından ya da entegratörden toplu indirilen UBL-TR XML'leri (ZIP içinde de). Deftere ikinci kez
 *    yazılmaz (kayıtları zaten defterden gelir); saklanır, eksik cari kartı açılır, gelen e-Fatura tekrar onaya düşmez.
 * 7. Kontrol (mutabakat): aktarımdan sonra her hesabın bakiyesi eski programın bakiye listesiyle karşılaştırılır.
 *
 * Kural: geçiş hiçbir zaman yarım kalmaz. Her adım önce bütün dosyayı denetler; tek satır hatalıysa hiçbir şey yazılmaz
 * ve hatalar satır numarasıyla gösterilir. Geçişi yalnız işletme sahibi ya da mali müşavir yapar; her adım denetim izine
 * yazılır. Excel sütun adları gerçek program çıktılarıyla doğrulanmadı (yol haritası R13); tanınmayan sütun elle eşlenir.
 */

export const GECIS_FATURA = 'gecis-fatura';
const GECIS_EDEFTER = 'gecis-edefter';
const SISTEM: Kullanici = { id: 'gecis', ad: 'Denk geçiş', rol: 'sistem' };
const ozet = (x: string | Uint8Array) => createHash('sha256').update(x).digest('hex');
const fisAnahtari = (no: number) => String(no).padStart(10, '0');

export interface SatirHatasi { satir: number; hata: string }
export interface TabloSecenekleri<A extends TabloAlani = TabloAlani> {
  /** Kullanıcının elle eşlediği sütunlar: alan → dosyadaki sütun adı */
  elle?: Partial<Record<A, string>>;
  /** Eski programın hesap kodu → Denk kodu (ayraçsız ya da plana uymayan kodlar için) */
  esleme?: ReadonlyMap<string, string>;
}

export function yetki(kim: Kullanici) {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Başka programdan geçişi işletme sahibi ya da mali müşavir yapar');
}
export function denetim(depo: TamDepo, kim: Kullanici, islem: string, ayrinti: string, zaman: Date) {
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem, ayrinti });
}
const yilFisleri = (depo: TamDepo, yil: string) => depo.fisler().filter(f => f.tarih.startsWith(`${yil}-`));

// ───────────────────────── Hesap planı ─────────────────────────

export interface HesapAdi { kod: string; ad: string; kaynak: string }
export const aktarilanHesapAdi = (depo: TamDepo, kod: string) => depo.kart<HesapAdi>(HESAP_ADI_KARTI, kod);

/**
 * Hesap planı listesi (Hesap Kodu; Hesap Adı). Yalnız alt hesapların adı saklanır; ana hesap adları Tekdüzen
 * Hesap Planı'ndan gelir ve değişmez. 1-2 haneli grup satırları (1 Dönen Varlıklar, 10 Hazır Değerler) atlanır.
 */
export function hesapPlaniIceAl(depo: TamDepo, tablo: readonly string[][], kim: Kullanici, o: TabloSecenekleri<'hesapKodu' | 'hesapAdi'> & { kaynak?: string } = {}, zaman = new Date()): { eklenen: number; hatalar: SatirHatasi[] } {
  yetki(kim);
  const { satir: bs, eslesme } = baslikBul(tablo, ['hesapKodu', 'hesapAdi'], o.elle);
  const { hesapKodu: kk, hesapAdi: ka } = eslesme.sutun;
  if (kk === undefined || ka === undefined) throw new DefterHatasi('GECIS', 'Hesap kodu ve hesap adı sütunları bulunamadı; elle eşleyin');
  const hatalar: SatirHatasi[] = [], yazilacak: HesapAdi[] = [];
  tablo.slice(bs + 1).forEach((r, i) => {
    const ham = r[kk]?.trim() ?? '', ad = r[ka]?.trim() ?? '';
    if (!ham || /^\d{1,2}$/.test(ham)) return;
    const c = hesapKoduCevir(ham, o.esleme);
    if ('hata' in c) { hatalar.push({ satir: bs + i + 2, hata: c.hata }); return; }
    if (c.kod.length > 3 && ad) yazilacak.push({ kod: c.kod, ad, kaynak: o.kaynak ?? 'önceki program' });
  });
  if (hatalar.length) return { eklenen: 0, hatalar };
  depo.islemde(() => {
    for (const h of yazilacak) depo.kartYaz(HESAP_ADI_KARTI, h.kod, h);
    denetim(depo, kim, 'geçiş: hesap planı', `${yazilacak.length} alt hesap adı`, zaman);
  });
  return { eklenen: yazilacak.length, hatalar };
}

// ───────────────────────── Bakiye listesi (açılış ve kontrol) ─────────────────────────

export interface BakiyeSatiri { satir: number; hesap: string; ad?: string; /** borç - alacak */ net: Kurus }

/**
 * Hesap bakiyeleri listesini okur. Tutar şu sütunlardan biriyle verilir: "Borç Bakiye" ve "Alacak Bakiye"; "Bakiye" ve
 * yön (B/A; yön yoksa eksi tutar alacak sayılır); ya da "Borç" ve "Alacak" toplamları (fark alınır).
 * Raporlarda ana hesap satırı alt hesaplarının toplamıdır: alt hesabı listede olan satır iki kez sayılmasın diye atlanır.
 */
export function bakiyeListesiOku(tablo: readonly string[][], o: TabloSecenekleri = {}): { satirlar: BakiyeSatiri[]; hatalar: SatirHatasi[] } {
  const alanlar = ['hesapKodu', 'hesapAdi', 'borcBakiye', 'alacakBakiye', 'bakiye', 'bakiyeYonu', 'borc', 'alacak'] as const;
  const { satir: bs, eslesme } = baslikBul(tablo, alanlar, o.elle as Partial<Record<(typeof alanlar)[number], string>>);
  const s = eslesme.sutun;
  if (s.hesapKodu === undefined) throw new DefterHatasi('GECIS', 'Hesap kodu sütunu bulunamadı; elle eşleyin');
  const bicim = s.borcBakiye !== undefined || s.alacakBakiye !== undefined ? 'bb' : s.bakiye !== undefined ? 'b' : s.borc !== undefined && s.alacak !== undefined ? 'ba' : '';
  if (!bicim) throw new DefterHatasi('GECIS', 'Bakiye sütunları bulunamadı (Borç Bakiye / Alacak Bakiye, Bakiye ya da Borç ve Alacak); elle eşleyin');
  const hatalar: SatirHatasi[] = [], tum: BakiyeSatiri[] = [];
  tablo.slice(bs + 1).forEach((r, i) => {
    const no = bs + i + 2;
    const ham = r[s.hesapKodu!]?.trim() ?? '';
    if (!ham || /^\d{1,2}$/.test(ham) || /toplam/i.test(sadelestir(ham))) return;
    const c = hesapKoduCevir(ham, o.esleme);
    if ('hata' in c) { hatalar.push({ satir: no, hata: c.hata }); return; }
    const al = (k?: number) => (k === undefined ? 0n : esnekTutar(r[k] ?? ''));
    try {
      let net: Kurus;
      if (bicim === 'bb') net = al(s.borcBakiye) - al(s.alacakBakiye);
      else if (bicim === 'ba') net = al(s.borc) - al(s.alacak);
      else {
        const t = al(s.bakiye), yon = sadelestir(r[s.bakiyeYonu ?? -1] ?? '');
        net = yon.startsWith('a') ? -(t < 0n ? -t : t) : yon.startsWith('b') ? (t < 0n ? -t : t) : t;
      }
      const ad = s.hesapAdi !== undefined ? r[s.hesapAdi]?.trim() : undefined;
      tum.push({ satir: no, hesap: c.kod, ...(ad ? { ad } : {}), net });
    } catch (e) { hatalar.push({ satir: no, hata: (e as Error).message }); }
  });
  const kodlar = tum.map(x => x.hesap);
  const tekrar = kodlar.filter((k, i) => kodlar.indexOf(k) !== i);
  for (const k of new Set(tekrar)) hatalar.push({ satir: tum.find(x => x.hesap === k)!.satir, hata: `${k} hesabı listede birden çok kez var` });
  const yaprak = tum.filter(x => !kodlar.some(k => k.startsWith(`${x.hesap}.`)));
  return { satirlar: yaprak, hatalar };
}

// ───────────────────────── Açılış (devir) fişi ─────────────────────────

export interface AcilisTaslagi { girdi: FisGirdisi; hatalar: SatirHatasi[]; uyarilar: string[]; toplam: { borc: Kurus; alacak: Kurus }; hesapAdlari: HesapAdi[] }

/**
 * Bakiye listesinden açılış fişi taslağı. Yıl başında (01-01) gelir tablosu ve maliyet hesapları (6, 7) bakiyesiz olmalıdır:
 * dönem sonunda kapanırlar, açılışa girmezler. Yıl ortası geçişte (devir) o hesaplar da devreder.
 */
export function acilisTaslagi(depo: TamDepo, tablo: readonly string[][], tarih: string, o: TabloSecenekleri = {}): AcilisTaslagi {
  const { satirlar, hatalar } = bakiyeListesiOku(tablo, o);
  const yilBasi = tarih.endsWith('-01-01');
  const uyarilar: string[] = [];
  const fisSatirlari: FisSatiri[] = [];
  for (const x of satirlar) {
    if (x.net === 0n) continue;
    if (yilBasi && /^[67]/.test(x.hesap)) { hatalar.push({ satir: x.satir, hata: `${x.hesap}: gelir tablosu ve maliyet hesapları yıl sonunda kapanır, yıl başı açılışında bakiye olamaz` }); continue; }
    const ana = anaHesap(x.hesap)!;
    if (ana.tur !== 'nazim' && (x.net > 0n) !== (ana.normal === 'borc') && !/^(5[89]|69)/.test(x.hesap)) uyarilar.push(`${x.hesap} ${ana.ad}: ters bakiye (${x.net > 0n ? 'borç' : 'alacak'} ${tlYaz(x.net < 0n ? -x.net : x.net)}); eski programdaki kaydı kontrol edin`);
    fisSatirlari.push({ hesap: x.hesap, borc: x.net > 0n ? x.net : 0n, alacak: x.net < 0n ? -x.net : 0n, aciklama: x.ad ?? ana.ad });
  }
  const toplam = { borc: fisSatirlari.reduce((a, s) => a + s.borc, 0n), alacak: fisSatirlari.reduce((a, s) => a + s.alacak, 0n) };
  if (toplam.borc !== toplam.alacak) hatalar.push({ satir: 0, hata: `Borç bakiyeleri toplamı (${tlYaz(toplam.borc)}) alacak bakiyeleri toplamına (${tlYaz(toplam.alacak)}) eşit değil; fark ${tlYaz(toplam.borc - toplam.alacak)}` });
  if (fisSatirlari.length < 2) hatalar.push({ satir: 0, hata: 'Açılış fişi için en az iki bakiyeli hesap gerekir' });
  // Yalnız hesap planından gelen ad saklanır; bakiye listesinde ana hesabın kendi adı tekrar yazılmaz.
  const hesapAdlari = satirlar.filter(x => x.hesap.length > 3 && x.ad).map(x => ({ kod: x.hesap, ad: x.ad!, kaynak: 'açılış bakiye listesi' }));
  void depo;
  return { girdi: { tarih, aciklama: yilBasi ? `${tarih.slice(0, 4)} yılı açılış fişi` : `Önceki programdan devir (${tarih})`, kaynakBelge: 'ACILIS', satirlar: fisSatirlari }, hatalar, uyarilar, toplam, hesapAdlari };
}

/**
 * Açılış fişini yazar. Açılış o yılın Denk'teki ilk kaydı olmalıdır (yevmiyenin ilk maddesi açılıştır). Yıl ortasındaysa
 * `oncekiSonMaddeNo` zorunludur: eski programın o yıl verdiği son yevmiye madde numarası (ilk yıl faaliyete başlayan için 0).
 */
export function acilisKaydet(depo: TamDepo, defter: Defter, t: AcilisTaslagi, kim: Kullanici, o: { oncekiSonMaddeNo?: number; kaynak?: string } = {}, zaman = new Date()): Fis {
  yetki(kim);
  if (t.hatalar.length) throw new DefterHatasi('GECIS', `Açılış listesinde ${t.hatalar.length} hata var: ${t.hatalar.slice(0, 3).map(h => h.hata).join('; ')}`);
  const yil = t.girdi.tarih.slice(0, 4);
  const onceki = yilFisleri(depo, yil).filter(f => f.tarih <= t.girdi.tarih);
  if (onceki.length) throw new DefterHatasi('GECIS', `${yil} yılında açılıştan önce ya da aynı gün ${onceki.length} fiş var (ilk #${onceki[0]!.yevmiyeNo}); açılış yılın ilk kaydı olmalı`);
  if (!t.girdi.tarih.endsWith('-01-01') && o.oncekiSonMaddeNo === undefined && !depo.kart<MaddeDeviri>(DEVIR_KARTI, yil))
    throw new DefterHatasi('DEVIR', 'Yıl ortası geçişte eski programın bu yıl verdiği son yevmiye madde numarası girilmeli (madde numarası yıl boyunca kesintisiz sürer)');
  return depo.islemde(() => {
    if (o.oncekiSonMaddeNo !== undefined) devirMaddeNoYaz(depo, Number(yil), o.oncekiSonMaddeNo, t.girdi.tarih, kim, o.kaynak ?? 'açılış fişi', zaman);
    for (const h of t.hesapAdlari) if (!aktarilanHesapAdi(depo, h.kod)) depo.kartYaz(HESAP_ADI_KARTI, h.kod, h);
    const f = defter.kaydet(t.girdi, kim);
    denetim(depo, kim, 'geçiş: açılış fişi', `#${f.yevmiyeNo} ${t.girdi.tarih} · ${t.girdi.satirlar.length} hesap · ${tlYaz(t.toplam.borc)}`, zaman);
    return f;
  });
}

/**
 * Yıl ortası geçişte eski programın son madde numarası. O yılın Denk'te hiç fişi yokken yazılır; sonradan değişirse
 * yazılmış maddelerin numarası kayar (beratı alınmış defterle tutmaz).
 */
export function devirMaddeNoYaz(depo: TamDepo, yil: number, sonMaddeNo: number, gecisTarihi: string, kim: Kullanici, kaynak: string, zaman = new Date()): MaddeDeviri {
  yetki(kim);
  if (!Number.isInteger(sonMaddeNo) || sonMaddeNo < 0) throw new DefterHatasi('DEVIR', 'Son madde numarası 0 ya da pozitif tam sayı olmalı');
  if (!gecisTarihi.startsWith(`${yil}-`)) throw new DefterHatasi('DEVIR', 'Geçiş tarihi aynı yıl içinde olmalı');
  const fisler = yilFisleri(depo, String(yil));
  if (fisler.length) throw new DefterHatasi('DEVIR', `${yil} yılında Denk'te ${fisler.length} fiş var; devir numarası ancak ilk kayıttan önce girilir`);
  const d: MaddeDeviri = { yil, sonMaddeNo, gecisTarihi, kaynak, yazan: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString() };
  depo.islemde(() => { depo.kartYaz(DEVIR_KARTI, String(yil), d); denetim(depo, kim, 'geçiş: yevmiye madde devri', `${yil}: önceki programın son maddesi ${sonMaddeNo}, Denk ${sonMaddeNo + 1}'den sürer`, zaman); });
  return d;
}

// ───────────────────────── Yevmiye Excel'i ─────────────────────────

/**
 * Yevmiye dökümü (Fiş No; Tarih; Açıklama; Hesap Kodu; Borç; Alacak; Belge No). e-Defter'e tabi olmayan ya da e-Defter
 * dosyasına ulaşamayan kullanıcı için. Satırlar fiş numarası ve tarihe göre gruplanır; her fiş dengeli olmalıdır.
 * Aynı ayda Denk'te kayıt varsa aktarılmaz (çift kayıt olmasın).
 */
export function yevmiyeTablosuIceAl(depo: TamDepo, defter: Defter, tablo: readonly string[][], kim: Kullanici, o: TabloSecenekleri = {}, zaman = new Date()): { fisler: number[]; hatalar: SatirHatasi[]; uyarilar: string[] } {
  yetki(kim);
  const alanlar = ['fisNo', 'tarih', 'aciklama', 'hesapKodu', 'borc', 'alacak', 'belgeNo'] as const;
  const { satir: bs, eslesme } = baslikBul(tablo, alanlar, o.elle as Partial<Record<(typeof alanlar)[number], string>>);
  const s = eslesme.sutun;
  for (const a of ['fisNo', 'tarih', 'hesapKodu', 'borc', 'alacak'] as const) if (s[a] === undefined) throw new DefterHatasi('GECIS', `Yevmiye dosyasında ${a} sütunu bulunamadı; elle eşleyin`);
  const hatalar: SatirHatasi[] = [], uyarilar: string[] = [];
  const gruplar = new Map<string, { tarih: string; aciklama: string; belge?: string; satirlar: FisSatiri[]; ilkSatir: number }>();
  tablo.slice(bs + 1).forEach((r, i) => {
    const no = bs + i + 2;
    if (r.every(x => !x?.trim())) return;
    try {
      const fisNo = r[s.fisNo!]?.trim() ?? '';
      if (!fisNo) throw new Error('Fiş numarası boş');
      const tarih = esnekTarih(r[s.tarih!] ?? '');
      const c = hesapKoduCevir(r[s.hesapKodu!] ?? '', o.esleme);
      if ('hata' in c) throw new Error(c.hata);
      const borc = esnekTutar(r[s.borc!] ?? ''), alacak = esnekTutar(r[s.alacak!] ?? '');
      if (borc < 0n || alacak < 0n) throw new Error('Eksi tutar');
      if ((borc === 0n) === (alacak === 0n)) throw new Error('Satır ya borç ya alacak olmalı');
      const aciklama = s.aciklama !== undefined ? r[s.aciklama]?.trim() ?? '' : '';
      const anahtar = `${fisNo}\u0000${tarih}`;
      const g = gruplar.get(anahtar) ?? { tarih, aciklama: aciklama || `Fiş ${fisNo}`, ...(s.belgeNo !== undefined && r[s.belgeNo]?.trim() ? { belge: r[s.belgeNo]!.trim() } : {}), satirlar: [], ilkSatir: no };
      g.satirlar.push({ hesap: c.kod, borc, alacak, ...(aciklama ? { aciklama } : {}) });
      gruplar.set(anahtar, g);
    } catch (e) { hatalar.push({ satir: no, hata: (e as Error).message }); }
  });
  const girdiler = [...gruplar.values()].sort((a, b) => a.tarih.localeCompare(b.tarih) || a.ilkSatir - b.ilkSatir);
  for (const g of girdiler) {
    const b = g.satirlar.reduce((x, y) => x + y.borc, 0n), a = g.satirlar.reduce((x, y) => x + y.alacak, 0n);
    if (b !== a) hatalar.push({ satir: g.ilkSatir, hata: `Fiş dengeli değil: borç ${tlYaz(b)}, alacak ${tlYaz(a)}` });
    if (g.satirlar.length < 2) hatalar.push({ satir: g.ilkSatir, hata: 'Fişte en az iki satır olmalı' });
  }
  const aylar = [...new Set(girdiler.map(g => g.tarih.slice(0, 7)))];
  for (const ay of aylar) {
    const var_ = depo.fisler().filter(f => f.tarih.startsWith(ay)).length;
    if (var_) hatalar.push({ satir: 0, hata: `${ay} ayında Denk'te zaten ${var_} fiş var; aynı ay ikinci kez aktarılmaz` });
    if (depo.kilitliDonemler().has(ay)) hatalar.push({ satir: 0, hata: `${ay} dönemi kilitli` });
  }
  if (hatalar.length) return { fisler: [], hatalar, uyarilar };
  for (const yil of new Set(girdiler.map(g => g.tarih.slice(0, 4))))
    if (!girdiler.some(g => g.tarih === `${yil}-01-01`) && !depo.kart<MaddeDeviri>(DEVIR_KARTI, yil) && !yilFisleri(depo, yil).length)
      uyarilar.push(`${yil} yılı 1 Ocak'tan başlamıyor: e-Defter tutuluyorsa eski programın son madde numarasını girin, yoksa madde numaraları kayar`);
  const fisler = depo.islemde(() => {
    const yazilan = girdiler.map(g => defter.kaydet({ tarih: g.tarih, aciklama: g.aciklama, ...(g.belge ? { kaynakBelge: g.belge } : {}), satirlar: g.satirlar }, kim).yevmiyeNo);
    denetim(depo, kim, 'geçiş: yevmiye', `${yazilan.length} fiş (${aylar.join(', ')})`, zaman);
    return yazilan;
  });
  return { fisler, hatalar, uyarilar };
}

// ───────────────────────── e-Defter dosyaları ─────────────────────────

export interface EDefterGecisDonemi { donem: string; ilkMadde: number; sonMadde: number; fis: number; borc: Kurus; beratli: boolean; uygulama?: string }
export interface EDefterGecisSonucu { donemler: EDefterGecisDonemi[]; fisler: number[]; hesapAdi: number; uyarilar: string[] }
export interface GecisDosyasi { ad: string; icerik: string | Uint8Array }

const metne = (x: string | Uint8Array) => (typeof x === 'string' ? x : new TextDecoder('utf-8').decode(x));

/**
 * e-Defter dosyalarını aktarır: yevmiye (Y) dosyaları, varsa yevmiye beratları (YB ya da GİB onaylı GIB-...-YB).
 * Kebir (K) ve berat dışı dosyalar okunmaz, uyarıyla atlanır: büyük defter yevmiyeden yeniden üretilir.
 *
 * Denetimler (biri tutmazsa hiçbir şey yazılmaz): dosya bu firmanın VKN'sine ait; her madde dengeli ve başlık toplamıyla
 * tutuyor; madde numaraları yıl içinde aktarılan aylar boyunca boşluksuz (bir ay eksikse yakalanır); aktarılan ayda
 * Denk'te kayıt yok ve dönem açık; aynı yılın sonraki bir ayında Denk'te beratı alınmış defter yok (numara kayar).
 * Yılın ilk aktarılan maddesi 1 değilse önceki maddeler başka yerdedir: son madde numarası devir olarak kaydedilir.
 * Yazılanlar: fişler (özgün belge türü ve numarasıyla), alt hesap adları, dönem kilidi; berat dosyası verilen ya da
 * `beratliDonemler`de bildirilen ay "beratı önceki programda alındı" olarak işaretlenir ve Denk bir daha göndermez.
 */
export function edefterIceAl(depo: TamDepo, defter: Defter, dosyalar: readonly GecisDosyasi[], kim: Kullanici, o: EDefterGecisSecenekleri = {}, zaman = new Date()): EDefterGecisSonucu {
  yetki(kim);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Önce firma kartı doldurulmalı');
  const ok = yeniOkunan();
  for (const d of dosyalar) {
    const xml = metne(d.icerik);
    if (/<(\w+:)?berat[\s>]/.test(xml.slice(0, 2000))) {
      try { beratEkle(ok, firma.vergiNo, d.ad, beratOku(xml), ozet(d.icerik)); } catch (e) { ok.hatalar.push(`${d.ad}: ${(e as Error).message}`); }
      continue;
    }
    try { yevmiyeEkle(ok, firma.vergiNo, d.ad, yevmiyeOku(xml), ozet(d.icerik)); } catch (e) { okumaHatasi(ok, d.ad, e); }
  }
  return edefterYerlestir(depo, defter, ok, kim, o, zaman);
}

/** Akışla aktarılacak dosya: her çağrıda baştan okunabilen bir kaynak (ör. () => createReadStream(yol)). */
export interface AkisGecisDosyasi { ad: string; akis: () => BaytAkisi }

/**
 * edefterIceAl'ın büyük dosyalar için akışlı biçimi: dosyalar belleğe alınmadan parça parça okunur (yevmiyeAkisOku),
 * denetimler ve yazılanlar birebir aynıdır. 200 MB'lık aylık yevmiye dosyası bu yolla aktarılır.
 */
export async function edefterAkisIceAl(depo: TamDepo, defter: Defter, dosyalar: readonly AkisGecisDosyasi[], kim: Kullanici, o: EDefterGecisSecenekleri = {}, zaman = new Date()): Promise<EDefterGecisSonucu> {
  yetki(kim);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Önce firma kartı doldurulmalı');
  const ok = yeniOkunan();
  for (const d of dosyalar) {
    try {
      const r = await yevmiyeAkisOku(d.akis());
      if (r.tur === 'berat') beratEkle(ok, firma.vergiNo, d.ad, r.berat, r.ozet);
      else yevmiyeEkle(ok, firma.vergiNo, d.ad, r.yevmiye, r.ozet);
    } catch (e) { okumaHatasi(ok, d.ad, e); }
  }
  return edefterYerlestir(depo, defter, ok, kim, o, zaman);
}

export interface EDefterGecisSecenekleri { esleme?: ReadonlyMap<string, string>; beratliDonemler?: readonly string[] }
interface OkunanDosyalar { uyarilar: string[]; hatalar: string[]; yevmiyeler: { ad: string; y: OkunanYevmiye; ozet: string }[]; beratlar: Map<string, { ad: string; ozet: string; kimlik: string }> }
const yeniOkunan = (): OkunanDosyalar => ({ uyarilar: [], hatalar: [], yevmiyeler: [], beratlar: new Map() });
function beratEkle(ok: OkunanDosyalar, vkn: string, ad: string, b: ReturnType<typeof beratOku>, oz: string): void {
  if (b.vergiNo !== vkn) { ok.hatalar.push(`${ad}: berat başka bir vergi numarasına ait (${b.vergiNo})`); return; }
  if (b.tur === 'Y') ok.beratlar.set(b.donem, { ad, ozet: oz, kimlik: b.kimlik });
}
function yevmiyeEkle(ok: OkunanDosyalar, vkn: string, ad: string, y: OkunanYevmiye, oz: string): void {
  if (y.vergiNo !== vkn) { ok.hatalar.push(`${ad}: dosya başka bir vergi numarasına ait (${y.vergiNo}, firma ${vkn})`); return; }
  ok.yevmiyeler.push({ ad, y, ozet: oz });
}
function okumaHatasi(ok: OkunanDosyalar, ad: string, e: unknown): void {
  if (/kebir/.test((e as Error).message)) ok.uyarilar.push(`${ad}: büyük defter atlandı (Denk yevmiyeden yeniden üretir)`);
  else ok.hatalar.push(`${ad}: ${(e as Error).message}`);
}

function edefterYerlestir(depo: TamDepo, defter: Defter, ok: OkunanDosyalar, kim: Kullanici, o: EDefterGecisSecenekleri, zaman: Date): EDefterGecisSonucu {
  const { uyarilar, hatalar, yevmiyeler, beratlar } = ok;
  if (!yevmiyeler.length && !hatalar.length) hatalar.push('Yevmiye (Y) dosyası yok');
  // Dönemler; bölünmüş (parçalı) aylar birleşir.
  const donemler = new Map<string, { y: OkunanYevmiye[]; ozetler: string[]; adlar: string[] }>();
  for (const x of yevmiyeler) { const d = donemler.get(x.y.donem) ?? { y: [], ozetler: [], adlar: [] }; d.y.push(x.y); d.ozetler.push(x.ozet); d.adlar.push(x.ad); donemler.set(x.y.donem, d); }
  const maddeler = [...donemler.entries()].sort(([a], [b]) => a.localeCompare(b)).flatMap(([donem, d]) => d.y.flatMap(y => y.maddeler.map(m => ({ ...m, donem, uygulama: y.uygulama }))))
    .sort((a, b) => a.donem.localeCompare(b.donem) || a.madde - b.madde);
  // Madde numarası: aynı numara iki kez olmaz, yıl içinde boşluk olmaz.
  const yillar = new Map<string, typeof maddeler>();
  for (const m of maddeler) yillar.set(m.donem.slice(0, 4), [...(yillar.get(m.donem.slice(0, 4)) ?? []), m]);
  const devirler = new Map<string, number>();
  for (const [yil, ms] of yillar) {
    ms.forEach((m, i) => { if (i && m.madde !== ms[i - 1]!.madde + 1) hatalar.push(`${yil}: madde numarası ${ms[i - 1]!.madde} → ${m.madde} (${m.donem}); arada eksik ay ya da dosya var`); });
    const ilk = ms[0]!;
    const denkte = yilFisleri(depo, yil);
    const oncesi = denkte.filter(f => f.tarih < `${ilk.donem}-01`);
    if (oncesi.length) hatalar.push(`${yil}: Denk'te aktarılan aylardan önce ${oncesi.length} fiş var; madde numaraları tutmaz`);
    const beratliSonra = [...new Set(denkte.map(f => f.tarih.slice(0, 7)))].filter(ay => ay > ilk.donem && edefterKaydi(depo, ay)?.durum === 'berat-alindi');
    if (beratliSonra.length) hatalar.push(`${yil}: ${beratliSonra.join(', ')} beratı Denk'te alınmış; öncesine kayıt eklenirse madde numaraları kayar`);
    const mevcutDevir = depo.kart<MaddeDeviri>(DEVIR_KARTI, yil);
    if (ilk.madde > 1 || mevcutDevir) {
      if (mevcutDevir && mevcutDevir.sonMaddeNo !== ilk.madde - 1) hatalar.push(`${yil}: kayıtlı devir madde numarası (${mevcutDevir.sonMaddeNo}) dosyadaki ilk maddeyle (${ilk.madde}) tutmuyor`);
      else if (!mevcutDevir) { devirler.set(yil, ilk.madde - 1); uyarilar.push(`${yil}: ilk aktarılan madde ${ilk.madde}; önceki ${ilk.madde - 1} madde eski programda kalıyor, Denk numarayı oradan sürdürür`); }
    }
  }
  for (const donem of donemler.keys()) {
    const var_ = depo.fisler().filter(f => f.tarih.startsWith(donem)).length;
    if (var_) hatalar.push(`${donem}: Denk'te bu ayda zaten ${var_} fiş var; aynı ay ikinci kez aktarılmaz`);
    if (depo.kilitliDonemler().has(donem)) hatalar.push(`${donem}: dönem kilitli`);
    const b = beratlar.get(donem), d = donemler.get(donem)!;
    if (b?.kimlik && !d.y.some(y => y.kimlik === b.kimlik)) hatalar.push(`${donem}: berat (${b.ad}) bu yevmiye dosyasına ait değil (kimlik ${b.kimlik})`);
  }
  for (const b of beratlar.keys()) if (!donemler.has(b)) uyarilar.push(`${b} beratı var ama yevmiye dosyası yok; atlandı`);
  // Hesap kodları ve tarihler
  const kodlar = new Map<string, string>();
  for (const m of maddeler) {
    if (!m.tarih.startsWith(m.donem)) hatalar.push(`Madde ${m.madde}: tarihi (${m.tarih}) dosyanın dönemi (${m.donem}) dışında`);
    for (const s of m.satirlar) {
      if (kodlar.has(s.hesap)) continue;
      const c = hesapKoduCevir(s.hesap, o.esleme);
      if ('hata' in c) hatalar.push(`Madde ${m.madde}: ${c.hata}`); else kodlar.set(s.hesap, c.kod);
    }
  }
  if (hatalar.length) throw new DefterHatasi('GECIS', [...new Set(hatalar)].slice(0, 20).join('; '));

  const beratli = new Set([...beratlar.keys(), ...(o.beratliDonemler ?? [])]);
  return depo.islemde(() => {
    for (const [yil, son] of devirler) {
      const d: MaddeDeviri = { yil: Number(yil), sonMaddeNo: son, gecisTarihi: `${maddeler.find(m => m.donem.startsWith(yil))!.donem}-01`, kaynak: 'e-Defter dosyası', yazan: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString() };
      depo.kartYaz(DEVIR_KARTI, yil, d);
    }
    const fisler: number[] = [];
    let adSayisi = 0;
    for (const m of maddeler) {
      const f = defter.kaydet({
        tarih: m.tarih, aciklama: m.aciklama.trim() || `Madde ${m.madde}`, kaynakBelge: m.satirlar.find(s => s.belgeNo)?.belgeNo ?? `EDEFTER-${m.donem}-${m.fisNo}`,
        satirlar: m.satirlar.map(s => ({ hesap: kodlar.get(s.hesap)!, borc: s.borc, alacak: s.alacak, ...(s.aciklama && s.aciklama !== m.aciklama ? { aciklama: s.aciklama } : {}) })),
      }, kim);
      fisler.push(f.yevmiyeNo);
      const ilk = m.satirlar[0]!;
      const tur = (['invoice', 'check', 'voucher', 'receipt', 'other'] as const).find(t => t === ilk.belgeTuru) ?? 'other';
      depo.kartYaz(GECIS_BELGE_KARTI, fisAnahtari(f.yevmiyeNo), { tur: tur as BelgeTuru, no: ilk.belgeNo ?? m.fisNo, tarih: ilk.belgeTarihi ?? m.tarih, ...(tur === 'other' ? { aciklama: 'Diğer belge' } : {}), donem: m.donem, eskiMadde: m.madde, eskiFisNo: m.fisNo });
      for (const s of m.satirlar) {
        const kod = kodlar.get(s.hesap)!;
        if (kod.length > 3 && s.altHesapAdi && !aktarilanHesapAdi(depo, kod)) { depo.kartYaz(HESAP_ADI_KARTI, kod, { kod, ad: s.altHesapAdi, kaynak: 'e-Defter' } satisfies HesapAdi); adSayisi++; }
      }
    }
    const sonuc: EDefterGecisDonemi[] = [];
    for (const [donem, d] of [...donemler.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const ms = maddeler.filter(m => m.donem === donem);
      const uygulama = d.y[0]!.uygulama;
      const satir: EDefterGecisDonemi = { donem, ilkMadde: ms[0]!.madde, sonMadde: ms.at(-1)!.madde, fis: ms.length, borc: ms.reduce((a, m) => a + m.satirlar.reduce((x, s) => x + s.borc, 0n), 0n), beratli: beratli.has(donem), ...(uygulama ? { uygulama } : {}) };
      sonuc.push(satir);
      depo.kartYaz(GECIS_EDEFTER, donem, { ...satir, dosyalar: d.adlar, ozetler: d.ozetler, berat: beratlar.get(donem) ?? null, aktaran: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString() });
      defter.donemKilitle(donem, SISTEM, `Önceki programın e-Defter'inden aktarıldı (${kim.ad})`);
      if (satir.beratli) {
        const k: EDefterKaydi = { donem, durum: 'berat-alindi', yevmiyeOzet: d.ozetler[0]!, kebirOzet: '', olusturan: `Önceki program${uygulama ? ` (${uygulama})` : ''}`, zaman: zaman.toISOString(), sonGun: '', disProgram: uygulama ?? 'önceki program',
          berat: { zaman: zaman.toISOString(), yevmiyeOzet: beratlar.get(donem)?.ozet ?? '', kebirOzet: '' } };
        depo.kartYaz('edefter', donem, k);
      } else uyarilar.push(`${donem}: beratı bildirilmedi; eski programda yüklendiyse berat dosyasını da ekleyin, yüklenmediyse Denk'ten gönderilebilir`);
    }
    denetim(depo, kim, 'geçiş: e-Defter', `${fisler.length} madde, ${sonuc.map(s => `${s.donem}${s.beratli ? ' (beratlı)' : ''}`).join(', ')}`, zaman);
    return { donemler: sonuc, fisler, hesapAdi: adSayisi, uyarilar };
  });
}

// ───────────────────────── Cari ve stok kartları ─────────────────────────

export interface KartAktarimSonucu { eklenen: number; atlanan: { satir: number; neden: string }[]; hatalar: SatirHatasi[] }

/**
 * Cari listesi. Tür sütunu yoksa ya da tanınmazsa muhasebe hesabından anlaşılır (120 müşteri, 320 tedarikçi). Muhasebe
 * hesabı 120/320 altındaysa korunur, böylece aktarılan fişlerdeki bakiye cariye bağlanır. Aynı vergi numaralı cari varsa
 * satır atlanır. Hatalı satır varsa hiçbir cari açılmaz.
 */
export function carileriAktar(depo: TamDepo, tablo: readonly string[][], kim: Kullanici, o: TabloSecenekleri<'unvan' | 'vergiNo' | 'vergiDairesi' | 'cariTuru' | 'il' | 'ilce' | 'adres' | 'eposta' | 'telefon' | 'iban' | 'cariHesapKodu'> = {}, zaman = new Date()): KartAktarimSonucu {
  yetki(kim);
  const alanlar = ['unvan', 'vergiNo', 'vergiDairesi', 'cariTuru', 'il', 'ilce', 'adres', 'eposta', 'telefon', 'iban', 'cariHesapKodu'] as const;
  const { satir: bs, eslesme } = baslikBul(tablo, alanlar, o.elle);
  const s = eslesme.sutun;
  if (s.unvan === undefined) throw new DefterHatasi('GECIS', 'Unvan sütunu bulunamadı; elle eşleyin');
  const sonuc: KartAktarimSonucu = { eklenen: 0, atlanan: [], hatalar: [] };
  const hazir: { no: number; g: CariGirdisi; h: { alacakHesabi?: string; borcHesabi?: string } }[] = [];
  const gorulenVkn = new Set<string>();
  tablo.slice(bs + 1).forEach((r, i) => {
    const no = bs + i + 2;
    if (r.every(x => !x?.trim())) return;
    const al = (k?: number) => (k === undefined ? undefined : r[k]?.trim() || undefined);
    const unvan = al(s.unvan);
    if (!unvan) { sonuc.hatalar.push({ satir: no, hata: 'Unvan boş' }); return; }
    let hesap: string | undefined;
    const hk = al(s.cariHesapKodu);
    if (hk) { const c = hesapKoduCevir(hk, o.esleme); if ('kod' in c && /^(120|320)\./.test(c.kod)) hesap = c.kod; }
    const t = sadelestir(al(s.cariTuru) ?? '');
    const tur: CariTuru = t.includes('musteri') && (t.includes('tedarik') || t.includes('satici')) ? 'musteri-tedarikci'
      : t.includes('tedarik') || t.includes('satici') || t.includes('alici degil') ? 'tedarikci' : t.includes('musteri') || t.includes('alici') ? 'musteri'
        : hesap?.startsWith('320') ? 'tedarikci' : 'musteri';
    const vkn = al(s.vergiNo)?.replace(/\s/g, '');
    if (vkn && (cariBul(depo, vkn) || gorulenVkn.has(vkn))) { sonuc.atlanan.push({ satir: no, neden: `${vkn} vergi numaralı cari zaten var` }); return; }
    if (vkn) gorulenVkn.add(vkn);
    const g: CariGirdisi = { tur, unvan };
    const ekle = <K extends keyof CariGirdisi>(k: K, v: CariGirdisi[K] | undefined) => { if (v !== undefined) g[k] = v; };
    ekle('vergiNo', vkn); ekle('vergiDairesi', al(s.vergiDairesi)); ekle('il', al(s.il)); ekle('ilce', al(s.ilce)); ekle('adres', al(s.adres));
    ekle('eposta', al(s.eposta)); ekle('telefon', al(s.telefon)); ekle('iban', al(s.iban)?.replace(/\s/g, ''));
    const h = hesap ? (hesap.startsWith('120') && tur !== 'tedarikci' ? { alacakHesabi: hesap } : hesap.startsWith('320') && tur !== 'musteri' ? { borcHesabi: hesap } : {}) : {};
    hazir.push({ no, g, h });
  });
  // Önce hepsi denenir (geri alınır); hata varsa hiçbiri açılmaz.
  const dene = () => { for (const x of hazir) { try { cariAc(depo, x.g, kim, zaman, x.h); } catch (e) { sonuc.hatalar.push({ satir: x.no, hata: (e as Error).message }); } } };
  try {
    depo.islemde(() => {
      dene();
      if (sonuc.hatalar.length) throw new DefterHatasi('GECIS', 'geri al');
      sonuc.eklenen = hazir.length;
      denetim(depo, kim, 'geçiş: cariler', `${hazir.length} cari açıldı, ${sonuc.atlanan.length} atlandı`, zaman);
    });
  } catch (e) { if (!sonuc.hatalar.length) throw e; }
  return sonuc;
}

/** Birim adı → UN/ECE kodu (e-Fatura birim kodları). Tanınmayan 2-3 harfli büyük harfli kod olduğu gibi alınır. */
const BIRIMLER: Record<string, string> = {
  adet: 'C62', ad: 'C62', pcs: 'C62', kg: 'KGM', kilogram: 'KGM', gr: 'GRM', gram: 'GRM', ton: 'TNE', lt: 'LTR', litre: 'LTR', l: 'LTR',
  m: 'MTR', metre: 'MTR', mt: 'MTR', m2: 'MTK', metrekare: 'MTK', m3: 'MTQ', metrekup: 'MTQ', paket: 'PA', pk: 'PA', kutu: 'BX', koli: 'CT',
  set: 'SET', takim: 'SET', saat: 'HUR', gun: 'DAY', ay: 'MON', cift: 'PR', duzine: 'DZN', rulo: 'RO', torba: 'BG', sise: 'BO', km: 'KMT', cm: 'CMT', ml: 'MLT',
};
export function birimKodu(s: string): string | undefined {
  const t = s.trim();
  if (/^[A-Z0-9]{2,3}$/.test(t)) return t;
  return BIRIMLER[sadelestir(t).replace(/\s/g, '')];
}

/**
 * Ondalık miktar metnini ölçekli miktara çevirir (en çok 4 ondalık). Tutardaki ayraç kuralları geçerlidir: hem nokta hem
 * virgül varsa sondaki ondalıktır; tek nokta ve ardından tam 3 rakam binliktir ("1.500" = bin beş yüz).
 */
export function miktarCevir(s: string): bigint {
  const t = s.trim().replace(/\s/g, '');
  let tam: string, kesir = '';
  const n = t.lastIndexOf('.'), v = t.lastIndexOf(',');
  if (n >= 0 && v >= 0) { const o = n > v ? '.' : ','; [tam, kesir = ''] = t.replaceAll(o === '.' ? ',' : '.', '').split(o) as [string, string?]; }
  else if (v >= 0) [tam, kesir = ''] = t.split(',') as [string, string?];
  else if (n >= 0 && (t.indexOf('.') !== n || /^\d{1,3}\.\d{3}$/.test(t))) tam = t.replaceAll('.', '');
  else [tam, kesir = ''] = t.split('.') as [string, string?];
  if (!/^\d{1,9}$/.test(tam) || !/^\d{0,4}$/.test(kesir)) throw new DefterHatasi('GECIS', `Miktar okunamadı: "${s}"`);
  return BigInt(tam) * MIKTAR_OLCEGI + BigInt((kesir + '0000').slice(0, 4));
}

/**
 * Stok kartları ve (verilirse) `acilisTarihi`ndeki eldeki miktar ve birim maliyet. Açılış miktarı stok hareketi olarak
 * girilir, fiş yazılmaz: 153 bakiyesi açılış fişinden gelir. Stok tutarı toplamı açılış fişindeki 15x bakiyesiyle
 * karşılaştırılıp fark uyarı olarak döner. Hatalı satır varsa hiçbiri açılmaz.
 */
export function stoklariAktar(depo: TamDepo, tablo: readonly string[][], kim: Kullanici, o: TabloSecenekleri<'stokKodu' | 'stokAdi' | 'birim' | 'kdvOrani' | 'barkod' | 'satisFiyati' | 'miktar' | 'birimMaliyet'> & { acilisTarihi?: string } = {}, zaman = new Date()): KartAktarimSonucu & { stokTutari: Kurus; uyarilar: string[] } {
  yetki(kim);
  const alanlar = ['stokKodu', 'stokAdi', 'birim', 'kdvOrani', 'barkod', 'satisFiyati', 'miktar', 'birimMaliyet'] as const;
  const { satir: bs, eslesme } = baslikBul(tablo, alanlar, o.elle);
  const s = eslesme.sutun;
  if (s.stokAdi === undefined) throw new DefterHatasi('GECIS', 'Stok adı sütunu bulunamadı; elle eşleyin');
  const sonuc = { eklenen: 0, atlanan: [] as { satir: number; neden: string }[], hatalar: [] as SatirHatasi[], stokTutari: 0n, uyarilar: [] as string[] };
  const hazir: { no: number; kart: Parameters<typeof stokKartiAc>[1]; miktar: bigint; maliyet: Kurus }[] = [];
  tablo.slice(bs + 1).forEach((r, i) => {
    const no = bs + i + 2;
    if (r.every(x => !x?.trim())) return;
    const al = (k?: number) => (k === undefined ? undefined : r[k]?.trim() || undefined);
    try {
      const ad = al(s.stokAdi);
      if (!ad) throw new Error('Stok adı boş');
      const kod = al(s.stokKodu);
      if (kod && stokOku(depo, kod)) { sonuc.atlanan.push({ satir: no, neden: `${kod} kodlu stok zaten var` }); return; }
      const birim = birimKodu(al(s.birim) ?? 'adet');
      if (!birim) throw new Error(`Birim tanınmadı: ${al(s.birim)}`);
      const kdvHam = (al(s.kdvOrani) ?? '20').replace(/[%\s]/g, '');
      // Excel yüzde hücresini 0.2 diye verir.
      const kdvOrani = /^0[.,]\d+$/.test(kdvHam) ? BigInt(Math.round(Number(kdvHam.replace(',', '.')) * 100)) : BigInt(kdvHam.replace(/[.,]0+$/, ''));
      const miktar = al(s.miktar) ? miktarCevir(al(s.miktar)!) : 0n;
      const maliyet = al(s.birimMaliyet) ? esnekTutar(al(s.birimMaliyet)!) : 0n;
      if (miktar > 0n && !o.acilisTarihi) throw new Error('Eldeki miktar var ama açılış tarihi verilmedi');
      if (miktar > 0n && maliyet <= 0n) throw new Error('Eldeki miktar için birim maliyet gerekli (VUK 274: emtia maliyet bedeliyle değerlenir)');
      const bk = al(s.barkod), sf = al(s.satisFiyati);
      hazir.push({ no, kart: { ...(kod ? { kod } : {}), ad, birim, kdvOrani, ...(bk ? { barkod: bk } : {}), ...(sf ? { satisFiyati: esnekTutar(sf) } : {}) }, miktar, maliyet });
    } catch (e) { sonuc.hatalar.push({ satir: no, hata: (e as Error).message }); }
  });
  if (sonuc.hatalar.length) return sonuc;
  try {
    depo.islemde(() => {
      for (const x of hazir) {
        try {
          const k = stokKartiAc(depo, x.kart, kim);
          if (x.miktar > 0n) {
            // Tutar = miktar × birim maliyet, kuruşa yuvarlanır (yarım kuruş sıfırdan uzağa).
            const tutar = (x.miktar * x.maliyet * 2n + MIKTAR_OLCEGI) / (MIKTAR_OLCEGI * 2n);
            stokHareketiYaz(depo, { stokKodu: k.kod, tarih: o.acilisTarihi!, tur: 'giris', miktar: x.miktar, tutar, belge: 'ACILIS', aciklama: 'Önceki programdan açılış stoku' }, kim);
            sonuc.stokTutari += tutar;
          }
        } catch (e) { sonuc.hatalar.push({ satir: x.no, hata: (e as Error).message }); }
      }
      if (sonuc.hatalar.length) throw new DefterHatasi('GECIS', 'geri al');
      sonuc.eklenen = hazir.length;
      denetim(depo, kim, 'geçiş: stoklar', `${hazir.length} stok kartı, açılış stoku ${tlYaz(sonuc.stokTutari)}`, zaman);
    });
  } catch (e) { if (!sonuc.hatalar.length) throw e; sonuc.stokTutari = 0n; return sonuc; }
  if (o.acilisTarihi && sonuc.stokTutari) {
    const defterde = depo.fisler().filter(f => f.tarih <= o.acilisTarihi!).reduce((a, f) => a + f.satirlar.filter(x => /^15[0-37]/.test(x.hesap)).reduce((b, x) => b + x.borc - x.alacak, 0n), 0n);
    if (defterde !== sonuc.stokTutari) sonuc.uyarilar.push(`Stok kartlarının toplamı (${tlYaz(sonuc.stokTutari)}) defterdeki stok hesapları bakiyesiyle (${tlYaz(defterde)}) tutmuyor; fark ${tlYaz(sonuc.stokTutari - defterde)}`);
  }
  return sonuc;
}

// ───────────────────────── Faturalar (UBL-TR) ─────────────────────────

export interface AktarilanFatura {
  anahtar: string; yon: 'satis' | 'alis'; ettn: string; no: string; tarih: string; senaryo: string; tip: string; paraBirimi: string;
  saticiVkn: string; saticiUnvan: string; aliciVkn: string; aliciUnvan: string; cariKodu?: string;
  matrah: Kurus; kdv: Kurus; tevkifat: Kurus; odenecek: Kurus; kalem: number; ozet: string; xml: string; aktaran: string; zaman: string;
}
export const aktarilanFaturalar = (depo: TamDepo, yon?: 'satis' | 'alis') => depo.kartlar<AktarilanFatura>(GECIS_FATURA).filter(f => !yon || f.yon === yon);
/** Aynı satıcının aynı numaralı faturası daha önce aktarıldı mı (gelen e-Fatura kuyruğu mükerrer kontrolü için). */
export const aktarilanFaturaVar = (depo: TamDepo, saticiVkn: string, no: string) => depo.kartlar<AktarilanFatura>(GECIS_FATURA).some(f => f.saticiVkn === saticiVkn && f.no.toUpperCase() === no.trim().toUpperCase());

/** ZIP içindeki (bir kat iç içe ZIP dahil) XML dosyalarını çıkarır. */
function xmlleriAc(d: GecisDosyasi, derinlik = 0): GecisDosyasi[] {
  const b = typeof d.icerik === 'string' ? undefined : d.icerik;
  if (b && b[0] === 0x50 && b[1] === 0x4b) {
    if (derinlik > 1) return [];
    return [...zipAc(b)].flatMap(([ad, icerik]) => (/\.zip$/i.test(ad) || /\.xml$/i.test(ad) ? xmlleriAc({ ad: `${d.ad}/${ad}`, icerik: new Uint8Array(icerik) }, derinlik + 1) : []));
  }
  return [{ ad: d.ad, icerik: d.icerik }];
}

/**
 * UBL-TR fatura XML'leri (e-Fatura, e-Arşiv; GİB portalı ya da entegratör toplu indirmesi, ZIP içinde de olabilir).
 * Yön firmanın VKN'sinden anlaşılır. Fatura deftere yazılmaz: muhasebe kaydı açılış ya da aktarılan fişlerle gelmiştir;
 * fatura 10 yıl saklama (VUK 253, TTK 82) ve sorgu için özgün XML'iyle saklanır. Karşı tarafın carisi yoksa açılır
 * (nihai tüketici 11111111111 için açılmaz). ETTN ya da satıcı + numara daha önce aktarıldıysa atlanır.
 */
export function faturalariAktar(depo: TamDepo, dosyalar: readonly GecisDosyasi[], kim: Kullanici, zaman = new Date()): { eklenen: number; atlanan: { dosya: string; neden: string }[]; hatalar: { dosya: string; hata: string }[]; acilanCari: string[] } {
  yetki(kim);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Önce firma kartı doldurulmalı');
  const sonuc = { eklenen: 0, atlanan: [] as { dosya: string; neden: string }[], hatalar: [] as { dosya: string; hata: string }[], acilanCari: [] as string[] };
  const ettnler = new Set(aktarilanFaturalar(depo).map(f => f.ettn).filter(Boolean));
  let xmller: GecisDosyasi[];
  try { xmller = dosyalar.flatMap(d => xmlleriAc(d)); } catch (e) { throw new DefterHatasi('GECIS', `Arşiv açılamadı: ${(e as Error).message}`); }
  depo.islemde(() => {
    for (const d of xmller) {
      const xml = metne(d.icerik);
      try {
        const f = ublCoz(xml);
        const yon = f.satici.vkn === firma.vergiNo ? 'satis' : f.alici.vkn === firma.vergiNo ? 'alis' : undefined;
        if (!yon) { sonuc.hatalar.push({ dosya: d.ad, hata: `Fatura bu firmaya ait değil (satıcı ${f.satici.vkn}, alıcı ${f.alici.vkn})` }); continue; }
        const anahtar = `${yon}:${f.satici.vkn}:${f.no.toUpperCase()}`;
        if ((f.ettn && ettnler.has(f.ettn)) || depo.kart(GECIS_FATURA, anahtar)) { sonuc.atlanan.push({ dosya: d.ad, neden: `${f.no} daha önce aktarıldı` }); continue; }
        if ((yon === 'satis' && faturaOku(depo, f.no)) || (yon === 'alis' && faturaOku(depo, `alis:${f.satici.vkn}:${f.no.toUpperCase()}`))) { sonuc.atlanan.push({ dosya: d.ad, neden: `${f.no} Denk'te zaten kayıtlı` }); continue; }
        const karsi = yon === 'satis' ? f.alici : f.satici;
        let cari = karsi.vkn ? cariBul(depo, karsi.vkn) : undefined;
        if (!cari && karsi.vkn && karsi.vkn !== '11111111111' && vergiKimligi(karsi.vkn)) {
          cari = cariAc(depo, { tur: yon === 'satis' ? 'musteri' : 'tedarikci', unvan: karsi.unvan || karsi.vkn, vergiNo: karsi.vkn, ...(yon === 'alis' && f.satici.vergiDairesi ? { vergiDairesi: f.satici.vergiDairesi } : {}) }, kim, zaman);
          sonuc.acilanCari.push(`${cari.kod} ${cari.unvan}`);
        }
        const kayit: AktarilanFatura = {
          anahtar, yon, ettn: f.ettn, no: f.no, tarih: f.tarih, senaryo: f.senaryo, tip: f.tip, paraBirimi: f.paraBirimi,
          saticiVkn: f.satici.vkn, saticiUnvan: f.satici.unvan, aliciVkn: f.alici.vkn, aliciUnvan: f.alici.unvan, ...(cari ? { cariKodu: cari.kod } : {}),
          matrah: f.toplam.matrah, kdv: f.toplam.kdv, tevkifat: f.toplam.tevkifat, odenecek: f.toplam.odenecek, kalem: f.kalemler.length,
          ozet: ozet(xml), xml, aktaran: `${kim.ad} (${kim.rol})`, zaman: zaman.toISOString(),
        };
        depo.kartYaz(GECIS_FATURA, anahtar, kayit);
        if (f.ettn) ettnler.add(f.ettn);
        sonuc.eklenen++;
      } catch (e) { sonuc.hatalar.push({ dosya: d.ad, hata: (e as Error).message }); }
    }
    denetim(depo, kim, 'geçiş: faturalar', `${sonuc.eklenen} fatura, ${sonuc.atlanan.length} atlandı, ${sonuc.hatalar.length} okunamadı, ${sonuc.acilanCari.length} yeni cari`, zaman);
  });
  return sonuc;
}

// ───────────────────────── Kontrol (mutabakat) ─────────────────────────

export interface MutabakatSatiri { hesap: string; ad?: string; kaynak: Kurus; denk: Kurus; fark: Kurus }
export interface Mutabakat { tarih: string; satirlar: MutabakatSatiri[]; tutan: number; tutmayan: MutabakatSatiri[]; hatalar: SatirHatasi[] }

/**
 * Eski programın bakiye listesi ile Denk'teki bakiyeleri karşılaştırır (`bas`-`bit` arası fişler; yıl başından geçiş
 * tarihine). Listedeki her hesap için Denk'te o hesap ve alt hesaplarının toplamı alınır. Denk'te bakiyesi olup listede
 * olmayan hesap da fark olarak gösterilir. Fark yoksa geçiş tamam sayılır.
 */
export function mutabakat(depo: TamDepo, tablo: readonly string[][], bas: string, bit: string, o: TabloSecenekleri = {}): Mutabakat {
  const { satirlar, hatalar } = bakiyeListesiOku(tablo, o);
  const fisler = depo.fisler().filter(f => f.tarih >= bas && f.tarih <= bit);
  const denk = new Map<string, Kurus>();
  for (const f of fisler) for (const s of f.satirlar) denk.set(s.hesap, (denk.get(s.hesap) ?? 0n) + s.borc - s.alacak);
  const altToplam = (h: string) => [...denk].filter(([k]) => k === h || k.startsWith(`${h}.`)).reduce((a, [, v]) => a + v, 0n);
  const sonuc: MutabakatSatiri[] = satirlar.map(x => { const d = altToplam(x.hesap); return { hesap: x.hesap, ...(x.ad ? { ad: x.ad } : {}), kaynak: x.net, denk: d, fark: d - x.net }; });
  const kapsanan = (k: string) => satirlar.some(x => k === x.hesap || k.startsWith(`${x.hesap}.`));
  for (const [k, v] of denk) if (v !== 0n && !kapsanan(k)) sonuc.push({ hesap: k, kaynak: 0n, denk: v, fark: v });
  sonuc.sort((a, b) => a.hesap.localeCompare(b.hesap));
  const tutmayan = sonuc.filter(x => x.fark !== 0n);
  return { tarih: bit, satirlar: sonuc, tutan: sonuc.length - tutmayan.length, tutmayan, hatalar };
}
