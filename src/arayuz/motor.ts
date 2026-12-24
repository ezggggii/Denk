import { createServer, type IncomingMessage, type Server } from 'node:http';
import { turkiyeGunu } from '../genel/tarih.ts';
import { readFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bakiyeleriCikar } from '../cekirdek/bakiyeler.ts';
import { anaHesap, ANA_HESAPLAR } from '../cekirdek/hesapPlani.ts';
import { KDV_ORANLARI, TEVKIFAT_ORANLARI } from '../cekirdek/kurallar.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';
import { firmaOku, firmaKaydet, type Firma } from '../kartlar/firma.ts';
import { cariler, cariBakiyesi, cariOku } from '../kartlar/cari.ts';
import { nakitHesaplar, nakitBakiyesi, nakitHesapAc, nakitHesapOku, nakitHareketiKaydet } from '../kartlar/nakit.ts';
import { nakitFisiGeriAl } from '../banka/geriAl.ts';
import { kesilecekler, planDurumu, planEkle, planlar, planliKes, type Siklik } from '../belge/planliFatura.ts';
import { hareketGeriAl, hareketler, hareketOnayla, hareketYokSay, oneriler, topluOnayla } from '../banka/hareket.ts';
import { virmanYap } from '../banka/virman.ts';
import { hesapEkstresi } from '../cekirdek/ekstre.ts';
import { hatirlatmaKanallari, yaslandirma } from '../kartlar/tahsilat.ts';
import { kuyruk, kuyrukOku } from '../belge/kuyruk.ts';
import { kdvBeyani } from '../vergi/kdv.ts';
import { vergiTakvimi, yaklasanlar } from '../vergi/takvim.ts';
import { stopajKayitlari, muhtasarListesi } from '../vergi/muhtasar.ts';
import { geciciVergiTaslagi } from '../vergi/beyanname.ts';
import { beyannamePaketi, geciciVergiHazirla, kdv1Hazirla } from '../vergi/ebeyanname.ts';
import { ImapIstemci, epostaBelgeleriniCek, epostaKasaAdi, type Baglayici, type ImapAyari } from '../belge/eposta.ts';
import { tesvikRaporu, tesvikSorulari } from '../bordro/tesvik.ts';
import { izinKaydet, izinSil, izinler, yillikIzinHakki, type IzinTuru } from '../bordro/izin.ts';
import { avansVer, avanslar, avansKalani } from '../bordro/avans.ts';
import { tazminatHesapla, tazminatKaydet, type TazminatGirdisi } from '../bordro/tazminat.ts';
import { personeller, personelEkle, personelGuncelle, personelCikis, bordroOnizle, bordroOku, bordroKaydet, bordrolar, nettenBrute, odenecekNet, devirMatrahi, CIKIS_NEDENLERI, sgkBildirimiIsaretle, sgkBildirimleri, sgkSonGun, type BordroEki, type Personel } from '../bordro/bordro.ts';
import { iseGirisXml, istenCikisXml } from '../bordro/sgkBildirge.ts';
import { muhsgkHazirla } from '../vergi/muhsgk.ts';
import { tebligatKaydet, tebligatKapat, tebligatlar, tebligatSureleri, tebligGunu, type TebligatTuru } from '../vergi/tebligat.ts';
import { tevsikIhlalleri, tevsikMetni } from '../vergi/tevsik.ts';
import { eFaturaGecisi } from '../vergi/ebelgeGecis.ts';
import { gelenFaturaKontrolleri } from '../ebelge/gelenKontrol.ts';
import { kurFarkiHesapla, kurFarkiFaturasiKes } from '../belge/kurFarki.ts';
import { KurServisi, internettenGetir, kurOzeti, type Getirici } from '../kur/tcmb.ts';
import { adatHesapla, adatFaturasiKes } from '../rapor/adat.ts';
import { kkegDokumu } from '../vergi/kkeg.ts';
import { kdvIadeDurumu, indirilecekKdvListesiCsv, satisFaturalariListesiCsv } from '../vergi/kdvIade.ts';
import { gelirGiderOzeti, nakitAkisi } from '../rapor/ozet.ts';
import { gelirTablosu, bilanco } from '../rapor/maliTablolar.ts';
import { dijitalDenetim } from '../rapor/denetim.ts';
import { uyarilariUret } from '../asistan/uyarilar.ts';
import { bildirimler } from '../genel/bildirim.ts';
import { asistanaSor, type YapayZekaIstemcisi } from '../asistan/asistan.ts';
import { URUN } from '../urun.ts';
import { Defter } from '../cekirdek/defter.ts';
import { cariAc, type CariGirdisi } from '../kartlar/cari.ts';
import { altHesapAc, altHesapDurumu, altHesaplar, hesapPlaniListesi } from '../kartlar/altHesap.ts';
import { satisFaturasiKes, faturaNoDenetle, ekBilgiSuz, alisFaturasiKaydet, faturaIptalEt, faturalar, faturaIptali, alisAnahtari, type Fatura, type FaturaKalemi } from '../belge/fatura.ts';
import { belgeOnayla } from '../belge/kuyruk.ts';
import { belgeYukle } from '../belge/okuyucu.ts';
import { ekstreDosyasiYukle } from '../banka/ekstreOku.ts';
import { depoAc, depolar, depoStoklari, depoTransferi } from '../stok/depolar.ts';
import { fiyatBul } from '../stok/fiyat.ts';
import { mcpAc, mcpAnahtariGecerli, mcpErisimi, mcpKapat, MCP_KULLANICISI } from '../mcp/sunucu.ts';
import { vknSorgula } from '../kartlar/vknSorgu.ts';
import { lotDurumu, miktarOku, miktarYaz, stoklar, stokDurumu, stokHareketleri, stokKartiAc, stokKartiGuncelle, faturaAdiEkle, faturaAdindanBul, barkodSahibi, icBarkodUret, smmHesabi, envanterYontemi, type StokKarti } from '../stok/stok.ts';
import { firmaKartlari, poslar } from '../banka/krediKarti.ts';
import { acikTrendyol, dikkatKapat, pazaryeriAyarla, pazaryeriAyari, pazaryeriOzeti, trendyolCek, trendyolFaturala, trendyolFinansCek, trendyolKasaAdi, trendyolLinkBildir, trendyolOdemeKaydet, trendyolOtomatikFaturala } from '../pazaryeri/pazaryeri.ts';
import { pazaryeriCek, pazaryeriFaturala, pazaryeriTaslak } from '../pazaryeri/pazaryeri.ts';
import { DIGER_PAZARYERLERI, acikPazaryeri, pazaryeriKasaAdi, type DigerPazaryeri } from '../pazaryeri/baglanti.ts';
import { butceKarsilastir, merkezAc, merkezler, merkezRaporu, satirEtiketle } from '../rapor/masrafMerkezi.ts';
import { girisYap, kullaniciEkle, kurulumGerekli, hesaplar, hesapOzeti, hesapGuncelle } from '../guvenlik/kullanicilar.ts';
import { GuvenliVeritabani } from '../guvenlik/veritabani.ts';
import type { BulutYoneticisi } from '../bulut/yonetici.ts';
import type { GeceZamanlayici } from '../ebelge/gece.ts';
import type { BulutCalisaniBaglantisi } from '../bulut/calisanBaglanti.ts';
import type { GorevKodu } from '../bulut/gorevler.ts';
import { ebelgeGonder, ebelgeOku, type Entegrator } from '../ebelge/entegrator.ts';
import { ENTEGRATORLER, entegratorKur, postaKutulari, postaKutusuSec } from '../ebelge/entegratorler.ts';
import { baglantilar, baglantiKaydet } from '../genel/baglanti.ts';
import { mesajGonder, mesajlar, mesajlariOku, talepAc, talepKapat, talepler, talepYanitla, type TalepTuru } from '../musavir/talep.ts';
import { ebelgeVekaleti, vekaletAcik, vekaletVer } from '../ebelge/vekalet.ts';
import { kartiDene, kartlariListele, type MuhurKoprusu } from '../edefter/kart.ts';
import { isletmeKipi, isletmeKipiYaz, calisanAta, calisanEkle, donemKontrol, gorulebilirMukellefler, mukellefDefteri, mukellefEkle, mukellefleriIceAl, mukellefPasifle, ofisCalisanlari, type Mukellef, type OfisBaglantisi } from '../musavir/panel.ts';
import { AKTARIM_SABLONLARI, PROGRAM_BILGISI, secilenleriIsaretle, aktarimHazirla, aktarilanlar, type HedefProgram } from '../musavir/aktarim.ts';

/**
 * Masaüstü arayüzün motoru. Tauri penceresi (ya da geliştirmede tarayıcı) iş kurallarına yalnız bu yerel sunucu
 * üzerinden ulaşır; hesap, kayıt ve vergi mantığı arayüzde tekrar yazılmaz.
 *
 * Güvenlik:
 *  - Yalnız 127.0.0.1'de dinler. Host başlığı 127.0.0.1/localhost değilse istek reddedilir (DNS rebinding).
 *  - Her açılışta rastgele bir belirteç üretilir; her istek "x-denk-belirtec" başlığıyla gelmek zorundadır. Belirteç
 *    yalnız Tauri'ye (süreç çıktısı) ya da geliştirme kipinde sunulan sayfaya verilir; başka yerel programlar ve
 *    tarayıcıdaki başka sayfalar onu bilemez.
 *  - Kullanıcı girişi: belirteç pencereyi tanır, kişiyi tanımaz. Kişi /api/giris ile parolasıyla (ve iki adımlı kodla) girer,
 *    "x-denk-oturum" başlığıyla gelen oturum 8 saat hareketsizlikte düşer. Hiç kullanıcı yoksa yalnız /api/kurulum açıktır.
 *    Rol ve yetki kontrolü iş kurallarında (cariAc, satisFaturasiKes...) yapılır; motor yalnız kimin istediğini söyler.
 *  - Kayıt yazan isteklerde "x-denk-istek" başlığı zorunludur (her işlem için yeni rastgele kimlik). Aynı kimlikle ikinci
 *    istek (çift tıklama, ağ tekrarı) işlemi ikinci kez yapmaz, ilk sonucu döndürür: iki fatura kesilmez.
 */
export interface MotorAyari {
  port?: number;
  /** Verilmezse üretilir. */
  belirtec?: string;
  /** Verilirse girişsiz sabit kullanıcı (yalnız deneme verisi ve testler). Verilmezse kullanıcı girişi zorunlu. */
  kullanici?: Kullanici;
  /** Fiş yazan uç noktalar için defter; verilmezse depo üzerine kurulur. */
  defter?: Defter;
  /** Saat (testte sabitlenir) */
  saat?: () => Date;
  /** TCMB kurlarını getiren; false ise internete çıkılmaz, yalnız saklı bülten gösterilir (deneme, test). */
  kurGetir?: Getirici | false;
  /** Bugünün tarihi (YYYY-AA-GG); testte ve deneme verisinde sabitlenir. */
  bugun?: () => string;
  /** Verilirse arayüz dosyaları da bu klasörden sunulur (geliştirme kipi, Tauri'siz). */
  arayuzKlasoru?: string;
  yapayZeka?: YapayZekaIstemcisi;
  /** Bulut eşitlemesi (verilmezse bulut ekranı "kapalı" gösterir) */
  bulut?: BulutYoneticisi;
  /** Bulut servisinin adresi (https). Verilmezse kullanıcı ekranda yazar. */
  bulutAdresi?: string;
  /** Gece e-belge işleri (gelen e-Fatura çekimi, durum güncelleme) */
  gece?: GeceZamanlayici;
  /** Bilgisayar kapalıyken işleri yapan bulut çalışanı (Ayarlar > Bulut) */
  bulutCalisani?: BulutCalisaniBaglantisi;
  /** Verilirse motorun portu bu dosyaya yazılır (MCP köprüsü bulur; gizli bilgi içermez) */
  mcpDosyasi?: string;
  /** Açık entegratör bağlantısı (posta kutusu sorgusu için); yoksa undefined */
  entegrator?: (depo: TamDepo, kasa?: { oku(ad: string): Promise<string | undefined> }) => Promise<Entegrator | undefined>;
  /**
   * Mali müşavir ofis kipi: ofis deposu (mükellef listesi, çalışanlar) ve mükellef defterlerini açan bağlantı. Kullanıcı
   * Mükellefler tablosundan bir mükellefin defterine geçebilir; o oturumda defter uç noktaları o mükellefin dosyasında
   * çalışır (OFIS_YOLLARI hariç).
   */
  ofis?: OfisBaglantisi;
  /**
   * true ise ofis kipi yalnız veritabanı ilk kurulumda "mali müşavir ofisi" olarak kurulduysa açılır (masaüstü programı;
   * kip veritabanında saklanır). false ya da verilmezse `ofis` verildiği an açıktır (komut satırı --ofis, deneme).
   */
  ofisKipineBagli?: boolean;
  /** Cihaz sır kasası (işletim sisteminin anahtar zinciri): entegratör API anahtarı buraya yazılır, veritabanına yazılmaz. */
  sirKasasi?: { oku(ad: string): Promise<string | undefined>; yaz(ad: string, deger: string): Promise<boolean> };
  /** Mali mühür kartı köprüsü (masaüstü kabuğu, PKCS#11). Yoksa kart ekranı "yalnız masaüstünde" der. */
  muhur?: MuhurKoprusu;
  /** Pazaryeri istekleri için fetch (testte sahte sunucu) */
  pazaryeriFetch?: typeof fetch;
  /** Belge e-postası IMAP bağlantısı (testte sahte sunucu) */
  epostaBaglayici?: Baglayici;
}
export interface Motor { sunucu: Server; port: number; belirtec: string }

/**
 * Ofis kipinde, bir mükellefin defterine geçilmişken bile ofisin kendi veritabanında kalan uç noktalar: giriş,
 * kullanıcılar, kurtarma anahtarı, bulut (ofisin kendi eşitlemesi), yapay zekâ bağlantısı ve ofis yönetimi.
 */
const OFIS_YOLLARI = /^\/(oturum|kurulum|giris|cikis|kilit-ac|kullanici|kullanicilar|kullanici\/guncelle|kurtarma-anahtari(\/.*)?|bulut(\/.*)?|mcp(\/.*)?|ofis(\/.*)?)$/;
const OFIS_SAHIP_YOLLARI = /^\/(kullanici|kullanicilar|kullanici\/guncelle|kurtarma-anahtari(\/.*)?|bulut(\/.*)?|mcp(\/.*)?)$/;
/**
 * Mükellef defterindeyken e-Belge: gönderim yalnız mükellefin kendi entegratör hesabıyla ve mükellefin izniyle
 * (src/ebelge/vekalet.ts); ofisin kendi anahtarı mükellef adına hiç kullanılmaz. Gelen e-Fatura gece çekimi mükellefin
 * kendi bilgisayarında kalır.
 */
/** Yanıtında bir kez gösterilen sır olan yazma yolları. */
const GIZLI_YANIT_YOLLARI = new Set(['/mcp/ac']);
const MUKELLEFTE_KAPALI = /^\/ebelge\/gece(\/.*)?$/;
/** Mükellef defterinde yalnız mükellefin e-Belge izni (vekalet) açıksa çalışan uç noktalar. */
const MUKELLEFTE_IZINLI = /^\/(ebelge\/baglanti(\/.*)?|cari\/posta-kutulari|cari\/posta-kutusu)$/;

const IZINLI_KOKENLER = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);
const TURLER: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x));
const esit = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

async function govde(r: IncomingMessage, sinir = 100_000): Promise<string> {
  let n = 0; const p: Buffer[] = [];
  for await (const c of r) { n += (c as Buffer).length; if (n > sinir) throw new DefterHatasi('BOYUT', 'İstek çok büyük'); p.push(c as Buffer); }
  return Buffer.concat(p).toString('utf8');
}

/** Ana sayfa özeti: kutucuklar, aylık gelir-gider, yaklaşan vergi günleri, uyarılar. Tutarlar kuruş (metin). */
export function anaSayfa(depo: TamDepo, bugun: string) {
  uyarilariUret(depo, bugun);
  const fisler = depo.fisler();
  const firma = firmaOku(depo);
  const nakit = nakitHesaplar(depo).map(h => ({ kod: h.kod, ad: h.ad, tur: h.tur, bakiye: nakitBakiyesi(fisler, h, bugun).tl }));
  const y = yaslandirma(depo, bugun);
  const alacak = y.reduce((a, x) => a + x.toplam, 0n);
  const vadesiGecen = y.reduce((a, x) => a + x.g1_30 + x.g31_60 + x.g61_90 + x.g90, 0n);
  const borc = cariler(depo).reduce((a, c) => { const b = cariBakiyesi(fisler, c, bugun).borc; return a + (b > 0n ? b : 0n); }, 0n);
  let kdv: { donem: string; odenecek: bigint; devreden: bigint } | undefined;
  try { const k = kdvBeyani(depo, bugun.slice(0, 7)); kdv = { donem: k.donem, odenecek: k.odenecek, devreden: k.sonrakiDevreden }; } catch { /* firma tanımlı değil */ }
  // Geçen ay sonu: kutucukların altındaki "geçen aya göre" farkı için aynı rakamlar bir önceki ayın son günü itibarıyla.
  const ilk = new Date(`${bugun.slice(0, 7)}-01T00:00:00Z`); ilk.setUTCDate(0);
  const gecenAySonu = ilk.toISOString().slice(0, 10);
  let gecenKdv: bigint | undefined;
  try { gecenKdv = kdvBeyani(depo, gecenAySonu.slice(0, 7)).odenecek; } catch { /* firma tanımlı değil */ }
  const gecenAy = {
    tarih: gecenAySonu,
    nakitToplam: nakitHesaplar(depo).reduce((a, h) => a + nakitBakiyesi(fisler, h, gecenAySonu).tl, 0n),
    alacak: yaslandirma(depo, gecenAySonu).reduce((a, x) => a + x.toplam, 0n),
    borc: cariler(depo).reduce((a, c) => { const b = cariBakiyesi(fisler, c, gecenAySonu).borc; return a + (b > 0n ? b : 0n); }, 0n),
    kdv: gecenKdv,
  };
  const yil = Number(bugun.slice(0, 4));
  const takvim = firma ? yaklasanlar([...vergiTakvimi(firma, yil - 1, stopajKayitlari(depo).length > 0), ...vergiTakvimi(firma, yil, stopajKayitlari(depo).length > 0)], bugun, 30) : [];
  return {
    urun: URUN.ad, bugun,
    firma: firma ? { unvan: firma.unvan, vergiNo: firma.vergiNo, defterTuru: firma.defterTuru } : null,
    nakit, nakitToplam: nakit.reduce((a, h) => a + h.bakiye, 0n),
    alacak, vadesiGecen, borc, kdv, gecenAy,
    gelirGider: gelirGiderOzeti(fisler, yil),
    takvim: takvim.map(t => ({ ad: t.ad, donem: t.donem, sonGun: t.sonGun, mevzuat: t.mevzuat })),
    bekleyenBelge: kuyruk(depo, 'okundu').length + kuyruk(depo, 'okunamadi').length,
    acikTalep: talepler(depo).filter(t => t.durum === 'acik').length,
    uyarilar: bildirimler(depo).slice(0, 8).map(b => ({ baslik: b.baslik, metin: b.metin, onem: b.onem, hizmet: b.hizmet })),
  };
}

export function cariListesi(depo: TamDepo, bugun: string) {
  const fisler = depo.fisler();
  const y = new Map(yaslandirma(depo, bugun).map(x => [x.cariKodu, x]));
  return cariler(depo).map(c => {
    const b = cariBakiyesi(fisler, c, bugun), g = y.get(c.kod);
    return { kod: c.kod, unvan: c.unvan, tur: c.tur, vergiNo: c.kisiselVeri ? undefined : c.vergiNo, kisiselVeri: c.kisiselVeri, eFatura: !!c.eFatura, ...(c.tevkifatIsTuru ? { tevkifatIsTuru: c.tevkifatIsTuru } : {}), alacak: b.alacak, borc: b.borc, net: b.net, vadesiGecen: g ? g.g1_30 + g.g31_60 + g.g61_90 + g.g90 : 0n };
  });
}

export function belgeListesi(depo: TamDepo) {
  return kuyruk(depo).filter(b => b.durum !== 'silindi').sort((a, b) => b.geldi.localeCompare(a.geldi)).map(b => ({
    id: b.id, kanal: b.kanal, geldi: b.geldi, dosyaAdi: b.dosyaAdi, durum: b.durum, tur: b.okunan?.tur, unvan: b.okunan?.unvan, tarih: b.okunan?.tarih, toplam: b.okunan?.toplam, guven: b.okunan?.guven, oneri: b.oneri, hata: b.hata, uyarilar: b.uyarilar,
  }));
}

/** Fatura listesi (yeniden eskiye). anahtar: iptal ve ayrıntı için (satışta no, alışta alis:VKN:no). */
export function faturaListesi(depo: TamDepo, tur: 'satis' | 'alis') {
  const anahtar = (f: Fatura) => (f.tur === 'alis' ? alisAnahtari(f) : f.no);
  return faturalar(depo, tur).sort((a, b) => b.tarih.localeCompare(a.tarih) || b.no.localeCompare(a.no)).map(f => {
    const iptal = faturaIptali(depo, anahtar(f));
    return {
      anahtar: anahtar(f), no: f.no, tarih: f.tarih, vadeTarihi: f.vadeTarihi, cariKodu: f.cariKodu, cariUnvan: f.cariUnvan, belgeTuru: f.belgeTuru,
      paraBirimi: f.paraBirimi, matrah: f.toplam.matrahTL, kdv: f.toplam.kdvTL, tevkifat: f.toplam.tevkifatTL, odenecek: f.toplam.odenecekTL,
      kalemSayisi: f.kalemler.length, yevmiyeNo: f.yevmiyeNo, ...(f.tur === 'satis' ? { gonderim: ebelgeOku(depo, f.no)?.durum ?? 'taslak' } : {}), ...(iptal ? { iptal: { tarih: iptal.tarih, gerekce: iptal.gerekce } } : {}),
    };
  });
}

/** Tek faturanın ayrıntısı: kalemler ve toplamlar. */
export function faturaAyrintisi(depo: TamDepo, anahtar: string) {
  const f = faturalar(depo).find(x => (x.tur === 'alis' ? alisAnahtari(x) : x.no) === anahtar);
  if (!f) throw new DefterHatasi('BULUNAMADI', 'Fatura bulunamadı');
  const iptal = faturaIptali(depo, anahtar);
  const eb = f.tur === 'satis' ? ebelgeOku(depo, f.no) : undefined;
  return { ...f, anahtar, ...(f.tur === 'satis' ? { gonderim: eb?.durum ?? 'taslak', ...(eb ? { gonderimGecmisi: eb.gecmis } : {}) } : {}), ...(iptal ? { iptal: { tarih: iptal.tarih, gerekce: iptal.gerekce } } : {}) };
}

/** Fatura formu seçenekleri: o güne geçerli KDV oranları, tevkifat türleri, alışta sık kullanılan hesaplar, birimler. */
export function faturaSecenekleri(tarih: string, depo?: TamDepo) {
  const ALIS = ['153', '150', '255', '254', '740', '760', '770', '780'];
  return {
    kdvOranlari: [...KDV_ORANLARI.gecerli(tarih).deger].sort((a, b) => Number(b - a)).map(Number).concat(0),
    tevkifat: [...TEVKIFAT_ORANLARI.gecerli(tarih).deger].map(([kod, oran]) => ({ kod, oran })),
    alisHesaplari: ALIS.map(kod => ({ kod, ad: anaHesap(kod)?.ad })).filter(h => h.ad),
    // Tam hesap planı (nazım hesaplar hariç): sık kullanılanların altında "Tüm hesap planı" olarak seçilebilir.
    tumHesaplar: [...ANA_HESAPLAR.filter(h => h.tur !== 'nazim').map(h => ({ kod: h.kod, ad: h.ad })), ...(depo ? altHesaplar(depo).filter(h => !h.pasif).map(h => ({ kod: h.kod, ad: h.ad })) : [])].sort((a, b) => a.kod.localeCompare(b.kod, 'tr', { numeric: true })),
    birimler: [['C62', 'Adet'], ['HUR', 'Saat'], ['DAY', 'Gün'], ['MON', 'Ay'], ['KGM', 'Kilogram'], ['LTR', 'Litre'], ['MTR', 'Metre'], ['MTK', 'Metrekare'], ['SET', 'Takım']].map(([kod, ad]) => ({ kod, ad })),
  };
}

/** Stok listesi: miktar (ondalık metin), ortalama maliyet, tutar, kritik seviye ve depo dağılımı. */
export function stokListesi(depo: TamDepo, bugun: string) {
  const dagilim = depoStoklari(depo, bugun);
  return { envanterYontemi: envanterYontemi(depo), stoklar: stoklar(depo).map(k => {
    const d = stokDurumu(depo, k.kod, bugun);
    return {
      kod: k.kod, ad: k.ad, birim: k.birim, kdvOrani: k.kdvOrani, stokHesabi: k.stokHesabi, barkod: k.barkod, takip: k.takip, satisFiyati: k.satisFiyati,
      barkodlar: k.barkodlar ?? [], faturaAdlari: k.faturaAdlari ?? [], satisHesabi: k.satisHesabi ?? '600', maliyetHesabi: k.maliyetHesabi ?? smmHesabi(k.stokHesabi), alisFiyati: k.alisFiyati, gtip: k.gtip,
      miktar: miktarYaz(d.miktar), ortalamaMaliyet: d.ortalamaMaliyet, tutar: d.tutar,
      ...(k.kritikSeviye !== undefined ? { kritikSeviye: miktarYaz(k.kritikSeviye), kritik: d.miktar <= k.kritikSeviye } : {}),
      depolar: dagilim.filter(x => x.stokKodu === k.kod && x.miktar !== 0n).map(x => ({ depoKodu: x.depoKodu, miktar: miktarYaz(x.miktar) })),
    };
  }) };
}

/** Bir stoğun hareketleri (yeniden eskiye). */
export function stokHareketListesi(depo: TamDepo, kod: string) {
  return stokHareketleri(depo, kod).sort((a, b) => b.tarih.localeCompare(a.tarih) || b.no - a.no).map(h => ({
    no: h.no, tarih: h.tarih, tur: h.tur, miktar: miktarYaz(h.miktar), tutar: h.tutar, belge: h.belge, aciklama: h.aciklama, depoKodu: h.depoKodu, yevmiyeNo: h.yevmiyeNo,
    ...(h.lotlar?.length ? { lotlar: h.lotlar.map(l => ({ no: l.no, miktar: miktarYaz(l.miktar), ...(l.skt ? { skt: l.skt } : {}) })) } : {}),
  }));
}

/**
 * Vergi ekranı: seçilen ayın KDV beyanı ve muhtasar özeti, o yılın vergi takvimi, çeyrek sonu ayındaysa geçici vergi
 * taslağı. Hepsi taslaktır; beyan mali müşavir onayıyla verilir.
 */
export function vergiOzeti(depo: TamDepo, donem: string, bugun: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Firma kartı yok');
  const yil = Number(donem.slice(0, 4)), ay = Number(donem.slice(5));
  const m = muhtasarListesi(depo, donem);
  let gecici: ReturnType<typeof geciciVergiTaslagi> | { hata: string } | undefined;
  if (ay % 3 === 0 && ay < 12) {
    try { gecici = geciciVergiTaslagi(depo, yil, (ay / 3) as 1 | 2 | 3); } catch (e) { gecici = { hata: (e as Error).message }; }
  }
  return {
    donem, bugun, kdv: kdvBeyani(depo, donem),
    muhtasar: { gruplar: m.gruplar, toplam: m.toplam, kayitSayisi: m.satirlar.length, eksikKimlik: m.eksikKimlik.length },
    takvim: vergiTakvimi(firma, yil, stopajKayitlari(depo).length > 0).filter(t => t.donem.startsWith(String(yil)) || t.sonGun.startsWith(String(yil))),
    ...(gecici ? { gecici } : {}),
  };
}

/** T.C. kimlik numarası ekranda maskeli (KVKK): ilk 3 ve son 2 hane. */
const tcknMaske = (t: string) => `${t.slice(0, 3)}******${t.slice(-2)}`;

/** Personel ve bordro ekranı: personel listesi, seçilen ayın kayıtlı bordrosu ya da önizlemesi. */
export function bordroOzeti(depo: TamDepo, donem: string, ekler: Record<string, BordroEki> = {}) {
  const kayitli = bordroOku(depo, donem);
  const onizleme = kayitli ? undefined : bordroOnizle(depo, donem, ekler);
  const satirlar = kayitli ? kayitli.satirlar : onizleme!.satirlar;
  // Yılın önceki aylarında çalışıp bordrosu kaydedilmemiş personel varsa kümülatif gelir vergisi matrahı eksik başlar.
  const yil = donem.slice(0, 4), onceki = bordrolar(depo).filter(b => b.donem.startsWith(yil) && b.donem < donem);
  const kumulatifEksik = !kayitli && donem.slice(5) !== '01' && satirlar.some(r => {
    const p = personeller(depo).find(x => x.kod === r.personel);
    return p && p.giris < `${donem}-01` && !onceki.some(b => b.satirlar.some(x => x.personel === r.personel)) && !devirMatrahi(p, donem);
  });
  return {
    donem, kayitli: !!kayitli, kumulatifEksik, ...(kayitli ? { yevmiyeNo: kayitli.yevmiyeNo } : {}),
    personel: personeller(depo).map(p => ({ kod: p.kod, ad: p.ad, tckn: tcknMaske(p.tckn), giris: p.giris, cikis: p.cikis, cikisNedeni: p.cikisNedeni, brut: p.brut, imalat: !!p.imalat, engelli: !!p.engelli, soyad: p.soyad, meslekKodu: p.meslekKodu, belgeTuru: p.belgeTuru ?? '01', kanun: p.kanun ?? '05510',
      dogumTarihi: p.dogumTarihi, cinsiyet: p.cinsiyet, meslekiBelge: p.meslekiBelge, issizAltiAy: p.issizAltiAy, iskurKayitli: p.iskurKayitli, tesvik6111Kullanildi: p.tesvik6111Kullanildi, ilaveIstihdam: p.ilaveIstihdam,
      engellilikDerecesi: p.engellilikDerecesi, emekli: !!p.emekli, bes: !!p.bes, icra: p.icra, iban: p.iban, telefon: p.telefon, adres: p.adres, uyruk: p.uyruk, gorevAdi: p.gorevAdi, departman: p.departman,
      ucretTuru: p.ucretTuru, sozlesme: p.sozlesme, kumulatifDevir: p.kumulatifDevir })),
    cikisNedenleri: CIKIS_NEDENLERI, sgkSicilVar: !!firmaOku(depo)?.sgkSicil,
    satirlar: satirlar.map(r => ({ personel: r.personel, ad: r.ad, ...r.s, gun: r.gun ?? 30, eksikGunNedeni: r.eksikGunNedeni, prim: r.prim, fazlaMesai: r.fazlaMesai, bes: r.bes, icra: r.icra, avans: r.avans, odenecek: odenecekNet(r) })),
    ...(onizleme ? { tesvikUyarilari: onizleme.tesvikUyarilari, mesaiUyarilari: onizleme.mesaiUyarilari } : {}),
  };
}

/** Raporlar ekranı: gelir tablosu ve bilanço (dönem), alacak yaşlandırma, 30 günlük nakit tahmini, masraf merkezleri, dijital denetim. */
export function raporlar(depo: TamDepo, bas: string, bit: string, bugun: string) {
  const tarihMi = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t);
  if (!tarihMi(bas) || !tarihMi(bit) || bas > bit) throw new DefterHatasi('TARIH', 'Başlangıç ve bitiş tarihi YYYY-AA-GG olmalı, başlangıç bitişten sonra olamaz');
  const fisler = depo.fisler();
  const n = nakitAkisi(depo, bugun, 30);
  return {
    bas, bit, bugun, gelirTablosu: gelirTablosu(fisler, bas, bit), bilanco: bilanco(fisler, bit),
    yaslandirma: yaslandirma(depo, bugun).map(({ faturalar: _f, ...y }) => y),
    nakit: { bugunkuNakit: n.bugunkuNakit, beklenenGiris: n.beklenenGiris, beklenenCikis: n.beklenenCikis, enDusuk: n.gunluk.reduce((m, g) => (g.bakiye < m.bakiye ? g : m), n.gunluk[0] ?? { tarih: bugun, bakiye: n.bugunkuNakit }), son: n.gunluk.at(-1) },
    merkezler: merkezRaporu(depo, bas, bit),
    denetim: dijitalDenetim(depo, bugun),
  };
}

/**
 * Firma kartı girdisi (Ayarlar > Firma). Kayıtlı firmada vergi numarası, hukuki yapı, faaliyet ve defter türü buradan
 * değişmez: defter sınıfı değişikliği VUK 177-180 kurallarıyla yıl başında, mali müşavirle yapılır.
 */
function firmaGirdisi(b: Record<string, unknown>, eski: Firma | undefined): Omit<Firma, 'kimlikTuru'> {
  const m = (k: string) => (typeof b[k] === 'string' && (b[k] as string).trim() ? (b[k] as string).trim() : undefined);
  const e = (k: string) => b[k] === true;
  const istege = { adres: m('adres'), il: m('il'), ilce: m('ilce'), binaNo: m('binaNo'), postaKodu: m('postaKodu'), telefon: m('telefon'), eposta: m('eposta'), webSitesi: m('webSitesi'), nace: m('nace'), mersisNo: m('mersisNo'), ticaretSicilNo: m('ticaretSicilNo'), iseBaslama: m('iseBaslama'), sgkSicil: m('sgkSicil')?.replace(/\s/g, '') };
  const musavir = m('musavirAd') && m('musavirSozlesme') ? { musavir: { ad: m('musavirAd')!, sozlesme: m('musavirSozlesme')! } } : {};
  const temiz = Object.fromEntries(Object.entries(istege).filter(([, v]) => v !== undefined)) as Partial<Firma>;
  const ortak = { unvan: metin(b.unvan, 'Unvan'), vergiDairesi: metin(b.vergiDairesi, 'Vergi dairesi'), eFatura: e('eFatura'), eArsiv: e('eArsiv'), eDefter: e('eDefter'), eIrsaliye: e('eIrsaliye'), ...temiz, ...musavir };
  if (eski) {
    const { kimlikTuru: _k, adres: _a, il: _i, ilce: _c, binaNo: _b, postaKodu: _p, telefon: _t, eposta: _e, webSitesi: _w, nace: _n, mersisNo: _m, ticaretSicilNo: _s, iseBaslama: _ib, sgkSicil: _sg, musavir: _mu, ...sabit } = eski;
    return { ...sabit, ...ortak };
  }
  const secim = <T extends string>(k: string, ad: string, izinli: readonly T[]): T => { const v = metin(b[k], ad); if (!(izinli as readonly string[]).includes(v)) throw new DefterHatasi('GIRDI', `${ad} geçersiz: ${v}`); return v as T; };
  return {
    vergiNo: metin(b.vergiNo, 'Vergi numarası').replace(/\s/g, ''),
    hukukiYapi: secim('hukukiYapi', 'Hukuki yapı', ['sahis', 'adi-ortaklik', 'serbest-meslek', 'kollektif', 'komandit', 'limited', 'anonim', 'kooperatif', 'dernek-vakif-iktisadi', 'kamu-iktisadi'] as const),
    faaliyet: secim('faaliyet', 'Faaliyet', ['alim-satim', 'imalat', 'hizmet', 'karma', 'serbest-meslek', 'tarim'] as const),
    defterTuru: secim('defterTuru', 'Defter türü', ['bilanco', 'isletme', 'serbest-meslek', 'ciftci-isletme'] as const), subeler: [], ...ortak,
  };
}
/** Personel kartının SGK alanları (ekrandan): boş gelenler değiştirilmez. */
function personelSgkAlanlari(b: Record<string, unknown>): Partial<Personel> {
  const m = (k: string) => (typeof b[k] === 'string' && (b[k] as string).trim() ? (b[k] as string).trim() : undefined);
  const n = (k: string) => (b[k] === undefined || b[k] === '' ? undefined : Number(b[k]));
  const a: Partial<Personel> = { soyad: m('soyad'), meslekKodu: m('meslekKodu'), belgeTuru: m('belgeTuru'), kanun: m('kanun'), mezuniyetBolumu: m('mezuniyetBolumu'),
    ogrenim: n('ogrenim'), mezuniyetYili: n('mezuniyetYili'), gorev: n('gorev'), csgbIskolu: n('csgbIskolu'), ...(typeof b.eskiHukumlu === 'boolean' ? { eskiHukumlu: b.eskiHukumlu } : {}),
    // SGK teşvik uygunluğu (bordro.tesvik)
    dogumTarihi: m('dogumTarihi'), cinsiyet: m('cinsiyet') as Personel['cinsiyet'], meslekiBelge: m('meslekiBelge') as Personel['meslekiBelge'],
    ...Object.fromEntries((['issizAltiAy', 'iskurKayitli', 'tesvik6111Kullanildi', 'ilaveIstihdam', 'emekli', 'bes', 'engelli', 'imalat'] as const).filter(k => typeof b[k] === 'boolean').map(k => [k, b[k]])),
    // Kimlik, iletişim, sözleşme (kullanıcı 24 Ara)
    iban: m('iban')?.replace(/\s/g, '').toUpperCase(), telefon: m('telefon'), adres: m('adres'), uyruk: m('uyruk'), gorevAdi: m('gorevAdi'), departman: m('departman'),
    ucretTuru: m('ucretTuru') as Personel['ucretTuru'], sozlesme: m('sozlesme') as Personel['sozlesme'],
    ...(b.engellilikDerecesi !== undefined && b.engellilikDerecesi !== '' ? { engellilikDerecesi: Number(b.engellilikDerecesi) as 1 | 2 | 3 } : {}),
    ...(b.icra && typeof b.icra === 'object' ? { icra: { daire: metin((b.icra as any).daire, 'İcra dairesi'), dosyaNo: metin((b.icra as any).dosyaNo, 'Dosya no'), kalan: sayi((b.icra as any).kalan, 'İcra borcu'), ...((b.icra as any).oran ? { oran: Number((b.icra as any).oran) } : {}), ...((b.icra as any).nafaka === true ? { nafaka: true } : {}) } } : {}),
    ...(b.kumulatifDevir && typeof b.kumulatifDevir === 'object' ? { kumulatifDevir: { donem: metin((b.kumulatifDevir as any).donem, 'Devir ayı'), matrah: sayi((b.kumulatifDevir as any).matrah, 'Kümülatif matrah') } } : {}) };
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as Partial<Personel>;
}
function tazminatGirdisi(b: Record<string, unknown>): TazminatGirdisi {
  return { giydirilmisBrut: sayi(b.giydirilmisBrut, 'Giydirilmiş brüt ücret'), ...(b.ihbarBrut ? { ihbarBrut: sayi(b.ihbarBrut, 'İhbar ücreti') } : {}),
    ...(b.bildirimVerildi === true || b.bildirimVerildi === 'true' ? { bildirimVerildi: true } : {}), ...(b.kumulatifMatrah ? { kumulatifMatrah: sayi(b.kumulatifMatrah, 'Kümülatif matrah') } : {}) };
}
/** Bordro kaydında kişi başı ekler: { P0001: { gun: 25, eksikGunNedeni: '21' } } */
function bordroEkleri(x: unknown): Record<string, BordroEki> {
  if (!x || typeof x !== 'object') return {};
  const r: Record<string, BordroEki> = {};
  for (const [k, v] of Object.entries(x as Record<string, Record<string, unknown>>)) {
    const e: BordroEki = {};
    if (v.gun !== undefined && v.gun !== '') e.gun = Number(v.gun);
    if (typeof v.eksikGunNedeni === 'string' && v.eksikGunNedeni) e.eksikGunNedeni = v.eksikGunNedeni;
    if (v.ek !== undefined && v.ek !== '') e.ek = sayi(v.ek, 'Prim/ikramiye');
    if (v.yemekNakit !== undefined && v.yemekNakit !== '') e.yemekNakit = sayi(v.yemekNakit, 'Nakit yemek');
    if (v.avansKesintisi !== undefined && v.avansKesintisi !== '') e.avansKesintisi = sayi(v.avansKesintisi, 'Avans kesintisi');
    const saat = (a: string) => { if (v[a] === undefined || v[a] === '') return undefined; const n = Number(String(v[a]).replace(',', '.')); if (!Number.isFinite(n) || n < 0) throw new DefterHatasi('GIRDI', 'Fazla mesai saati/günü sayı olmalı'); return n; };
    const fc = saat('fazlaMesaiSaat'), fs = saat('fazlaSureSaat'), gt = saat('genelTatilGunu');
    if (fc || fs || gt) e.fazlaMesai = { ...(fc ? { fazlaCalismaSaat: fc } : {}), ...(fs ? { fazlaSureSaat: fs } : {}), ...(gt ? { genelTatilGunu: gt } : {}) };
    r[k] = e;
  }
  return r;
}
/** Alt hesap adları: cari (120.xxxx, 320.xxxx...) ve kasa/banka (100.xx, 102.xx) kartlarından. */
function altHesapAdlari(depo: TamDepo): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of cariler(depo)) { if (c.alacakHesabi) m.set(c.alacakHesabi, c.unvan); if (c.borcHesabi) m.set(c.borcHesabi, c.unvan); }
  for (const h of nakitHesaplar(depo, true)) m.set(h.hesap, h.ad);
  return m;
}

/** Kasa/banka hesabı ayrıntısı: dönem ekstresi (defterden), bekleyen banka hareketleri ve önerileri, karşı hesap seçenekleri. */
export function kasaBankaHesabi(depo: TamDepo, kod: string, bas: string, bit: string) {
  const h = nakitHesapOku(depo, kod);
  if (!h) throw new DefterHatasi('BULUNAMADI', `Kasa/banka hesabı yok: ${kod}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bas) || !/^\d{4}-\d{2}-\d{2}$/.test(bit) || bas > bit) throw new DefterHatasi('TARIH', 'Başlangıç ve bitiş tarihi YYYY-AA-GG olmalı');
  const e = hesapEkstresi(depo.fisler(), h.hesap, bas, bit);
  const KARSI = ['600', '602', '642', '649', '740', '760', '770', '780', '689', '335', '360', '361', '131', '331', '500'];
  return {
    hesap: h, bas, bit, ekstre: e,
    bekleyen: hareketler(depo, h.kod, 'bekliyor').map(x => ({ ...x, oneriler: oneriler(depo, x).slice(0, 3) })),
    yokSayilan: hareketler(depo, h.kod, 'yok-sayildi').length,
    karsiHesaplar: [
      ...cariler(depo).filter(c => !c.pasif).flatMap(c => [c.alacakHesabi && { kod: c.alacakHesabi, ad: `${c.unvan} (müşteri)` }, c.borcHesabi && { kod: c.borcHesabi, ad: `${c.unvan} (tedarikçi)` }].filter(Boolean) as { kod: string; ad: string }[]),
      ...KARSI.map(k => ({ kod: k, ad: anaHesap(k)?.ad ?? k })),
    ],
    nakitHesaplari: nakitHesaplar(depo).map(x => ({ kod: x.kod, ad: x.ad, paraBirimi: x.paraBirimi })),
  };
}

/** Mükellefler ekranı (ofis kipi): dönem kontrol tablosu, toplamlar ve (mali müşavire) ofis çalışanları. */
export function ofisOzeti(ofis: OfisBaglantisi, kim: Kullanici, yil: number, bugun: string) {
  if (!Number.isInteger(yil) || yil < 2000 || yil > 2100) throw new DefterHatasi('TARIH', 'Yıl geçersiz');
  const satirlar = donemKontrol(ofis.depo, kim, yil, bugun, m => ofis.ac(m));
  const top = (f: 'onayBekleyen' | 'okunamayan' | 'acikTalep' | 'kritikBulgu') => satirlar.reduce((a, r) => a + r[f], 0);
  const mm = kim.rol === 'mali-musavir';
  return {
    kullanilabilir: true, rol: kim.rol, yil, mukellefler: satirlar,
    toplam: { mukellef: satirlar.length, onayBekleyen: top('onayBekleyen'), okunamayan: top('okunamayan'), acikTalep: top('acikTalep'), kritikBulgu: top('kritikBulgu'), hatali: satirlar.filter(r => r.hata).length },
    ...(mm ? { calisanlar: ofisCalisanlari(ofis.depo), atamalar: Object.fromEntries(satirlar.map(r => [r.vkn, (ofis.depo.kart<Mukellef>('ofis-mukellef', r.vkn)?.atananlar ?? [])])) } : {}),
  };
}

/** Mali Müşavirim ekranı: talepler (yeniden eskiye), mesajlar, okunmamış sayısı ve aktarım hedefleri. */
export function musavirOzeti(depo: TamDepo, kim: Kullanici) {
  const ms = mesajlar(depo);
  return {
    rol: kim.rol,
    talepler: talepler(depo).sort((a, b) => b.no - a.no),
    mesajlar: ms.sort((a, b) => a.no - b.no).map(({ okundu, ...m }) => ({ ...m, okundu: okundu.includes(kim.id) })),
    okunmamis: ms.filter(m => !m.okundu.includes(kim.id)).length,
    hedefler: (Object.keys(AKTARIM_SABLONLARI) as HedefProgram[]).map(h => ({ hedef: h, ad: PROGRAM_BILGISI[h].ad, grup: PROGRAM_BILGISI[h].grup, aktarilan: aktarilanlar(depo, h).length })),
  };
}
const TALEP_TURLERI = new Set<TalepTuru>(['eksik-belge', 'bilgi', 'onay', 'odeme']);
const hedefOku = (v: unknown): HedefProgram => { if (typeof v !== 'string' || !Object.hasOwn(AKTARIM_SABLONLARI, v)) throw new DefterHatasi('GIRDI', 'Aktarım hedefi geçersiz'); return v as HedefProgram; };
/** Aktarım önizlemesi: dosya, aktarılacak ve daha önce aktarılmış fiş sayısı. Dosya UTF-8 CSV (başlık satırlı). */
export function aktarimOnizle(depo: TamDepo, hedef: unknown, bas: string, bit: string, gunluk: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bas) || !/^\d{4}-\d{2}-\d{2}$/.test(bit) || bas > bit) throw new DefterHatasi('TARIH', 'Başlangıç ve bitiş tarihi YYYY-AA-GG olmalı');
  const p = aktarimHazirla(depo, hedefOku(hedef), bas, bit, { gunlukBirlestir: gunluk });
  return { hedef: p.hedef, bas, bit, dosya: p.dosya, dosyaAdi: `denk-${p.hedef}-${bas}-${bit}.csv`, fisler: p.fisler.length, nolar: p.fisler, atlanan: p.atlanan.length, uyarilar: p.uyarilar };
}

const OTURUM_SURESI = 8 * 3_600_000;
/** MCP köprüsünün okuyabileceği uçlar (src/mcp/sunucu.ts ARACLAR ile aynı) */
const MCP_YOLLARI = new Set(['/ana-sayfa', '/cariler', '/hesap-bakiyeleri', '/kasa-banka', '/belgeler', '/depolar', '/masraf-merkezleri', '/vkn-sorgu']);
const sayi = (v: unknown, alan: string): bigint => {
  if (typeof v !== 'string' && typeof v !== 'number') throw new DefterHatasi('GIRDI', `${alan} eksik`);
  const s = String(v);
  if (!/^-?\d+$/.test(s)) throw new DefterHatasi('GIRDI', `${alan} kuruş cinsinden tam sayı olmalı`);
  // Aşırı uzun sayılar hesaplarda taşma/beklenmeyen hata üretir; 18 hane (kuruş) her gerçek tutara yeter.
  if (s.replace('-', '').length > 18) throw new DefterHatasi('GIRDI', `${alan} çok büyük`);
  return BigInt(s);
};
/** JSON gövdesi ya da içindeki kalem düz nesne olmalı (null, dizi, sayı gelirse 500 yerine anlaşılır hata). */
const nesne = (v: unknown, alan: string): Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new DefterHatasi('GIRDI', `${alan} geçersiz`);
  return v as Record<string, unknown>;
};
const metin = (v: unknown, alan: string): string => { if (typeof v !== 'string' || !v.trim()) throw new DefterHatasi('GIRDI', `${alan} eksik`); return v; };
/** Arayüzden gelen kalemler: tutarlar kuruş (metin), oranlar tam sayı. */
/** Fatura formunun ek alanları: ek bilgi ve döviz (para birimi + kur). */
function faturaEkleri(b: Record<string, unknown>) {
  const ek = ekBilgiSuz(b.ekBilgi);
  const pb = typeof b.paraBirimi === 'string' && /^[A-Z]{3}$/.test(b.paraBirimi) && b.paraBirimi !== 'TRY' ? b.paraBirimi : undefined;
  if (pb && !(typeof b.kur === 'string' && /^\d{1,6}(\.\d{1,6})?$/.test(b.kur))) throw new DefterHatasi('DOVIZ', 'Dövizli faturada kur yazılmalı (örnek 42.4280)');
  return { ...(ek ? { ekBilgi: ek } : {}), ...(pb ? { paraBirimi: pb, kur: { kur: b.kur as string, kaynak: typeof b.kurKaynak === 'string' ? b.kurKaynak : 'elle' } } : {}) };
}
/** Stok kartının ek alanları (barkodlar, faturadaki adlar, hesaplar, alış fiyatı). guncelle: temel alanlar da okunur. */
function stokEkAlanlari(b: Record<string, unknown>, guncelle: boolean): Partial<StokKarti> {
  const d: Partial<StokKarti> = {};
  if (Array.isArray(b.barkodlar)) d.barkodlar = (b.barkodlar as unknown[]).map(x => String(x).trim()).filter(Boolean);
  if (Array.isArray(b.faturaAdlari)) d.faturaAdlari = (b.faturaAdlari as unknown[]).map(x => nesne(x, 'Faturadaki ad')).map(x => ({ ad: metin(x.ad, 'Faturadaki ad'), ...(typeof x.cariKodu === 'string' && x.cariKodu ? { cariKodu: x.cariKodu } : {}) }));
  for (const a of ['satisHesabi', 'maliyetHesabi', 'gtip'] as const) if (typeof b[a] === 'string' && (b[a] as string).trim()) d[a] = (b[a] as string).trim();
  if (b.alisFiyati !== undefined && b.alisFiyati !== '') d.alisFiyati = sayi(b.alisFiyati, 'Alış fiyatı');
  if (guncelle) {
    if (typeof b.ad === 'string') d.ad = b.ad;
    if (typeof b.birim === 'string') d.birim = b.birim;
    if (b.kdvOrani !== undefined) d.kdvOrani = sayi(b.kdvOrani, 'KDV oranı');
    if (typeof b.stokHesabi === 'string' && b.stokHesabi) d.stokHesabi = b.stokHesabi;
    if (typeof b.barkod === 'string') { if (b.barkod.trim()) d.barkod = b.barkod.trim(); else d.barkod = undefined; }
    if (b.satisFiyati !== undefined && b.satisFiyati !== '') d.satisFiyati = sayi(b.satisFiyati, 'Satış fiyatı');
    if (typeof b.kritikSeviye === 'string') { if (b.kritikSeviye.trim()) d.kritikSeviye = miktarOku(b.kritikSeviye); }
    if (b.takip === 'seri' || b.takip === 'lot') d.takip = b.takip; else if (b.takip === '') d.takip = undefined;
  }
  return d;
}
function kalemler(v: unknown): FaturaKalemi[] {
  if (!Array.isArray(v) || !v.length) throw new DefterHatasi('KALEM', 'Faturada en az bir kalem olmalı');
  return v.map((x: unknown, i) => { const k = nesne(x, `${i + 1}. kalem`); return {
    aciklama: metin(k.aciklama, `${i + 1}. kalem açıklaması`), miktar: metin(k.miktar, `${i + 1}. kalem miktarı`), birim: typeof k.birim === 'string' ? k.birim : 'C62',
    birimFiyat: sayi(k.birimFiyat, `${i + 1}. kalem birim fiyatı`), kdvOrani: sayi(k.kdvOrani, `${i + 1}. kalem KDV oranı`),
    ...(typeof k.iskonto === 'string' ? { iskonto: k.iskonto } : {}), ...(typeof k.istisnaKodu === 'string' ? { istisnaKodu: k.istisnaKodu } : {}),
    ...(typeof k.tevkifatIsTuru === 'string' ? { tevkifatIsTuru: k.tevkifatIsTuru } : {}), ...(typeof k.hesap === 'string' ? { hesap: k.hesap } : {}),
    ...(typeof k.stokKodu === 'string' ? { stokKodu: k.stokKodu } : {}), ...(k.oranKontroluDisi === true ? { oranKontroluDisi: true } : {}),
    ...(typeof k.depoKodu === 'string' ? { depoKodu: k.depoKodu } : {}),
    ...(Array.isArray(k.lotlar) ? { lotlar: (k.lotlar as unknown[]).map(y => nesne(y, 'Lot/seri')).map(l => ({ no: metin(l.no, 'Lot/seri no'), miktar: metin(l.miktar, 'Lot miktarı'), ...(typeof l.skt === 'string' ? { skt: l.skt } : {}) })) } : {}),
  }; });
}

/**
 * @param kaynak Depo ya da şifreli veritabanı. Şifreli veritabanı kilitliyse yalnız /api/oturum ve /api/kilit-ac çalışır.
 */
export function motorBaslat(kaynak: TamDepo | GuvenliVeritabani, a: MotorAyari): Promise<Motor> {
  const belirtec = a.belirtec ?? randomBytes(24).toString('base64url');
  const saat = a.saat ?? (() => new Date());
  const bugun = a.bugun ?? (() => turkiyeGunu(saat()));
  const vt = kaynak instanceof GuvenliVeritabani ? kaynak : undefined;
  const defterler = new WeakMap<object, Defter>();
  const defterAl = (d: TamDepo) => { if (a.defter) return a.defter; let x = defterler.get(d); if (!x) defterler.set(d, (x = new Defter(d, saat))); return x; };
  const oturumlar = new Map<string, { kim: Kullanici; son: number }>();
  /** Ofis kipinde oturum → defterine geçilen mükellefin vergi numarası (girişsiz geliştirme kipinde anahtar ''). */
  const aktifMukellef = new Map<string, string>();
  const muhurPin = { suruyor: false, yanlis: 0, son: 0 };
  const s = createServer(async (req, res) => {
    const koken = req.headers.origin;
    const cors: Record<string, string> = koken && IZINLI_KOKENLER.has(koken) ? { 'access-control-allow-origin': koken, 'access-control-allow-headers': 'x-denk-belirtec, x-denk-oturum, x-denk-istek, content-type', 'access-control-allow-methods': 'GET, POST', vary: 'Origin' } : {};
    const gonder = (kod: number, v: unknown) => { res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors }); res.end(json(v)); };
    try {
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (host !== '127.0.0.1' && host !== 'localhost') return gonder(403, { hata: 'Yalnız yerel bağlantı' });
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!url.pathname.startsWith('/api/')) return await statik(url.pathname);
      // Yapay zekâ bağlantısı (MCP köprüsü) arayüz belirteci yerine kendi salt okunur anahtarıyla gelir.
      const mcpAnahtari = String(req.headers['x-denk-mcp'] ?? '');
      if (!mcpAnahtari && !esit(String(req.headers['x-denk-belirtec'] ?? ''), belirtec)) return gonder(401, { hata: 'Geçersiz oturum' });
      const yol = url.pathname.slice(4), g = bugun(), simdi = saat();
      const depoAni = vt ? vt.depo : (kaynak as TamDepo);
      const guvenlik = vt?.durum();
      if (!depoAni) {
        // Kilitli: kasada anahtar yok ya da uymuyor. MCP anahtarı ancak açık veritabanında doğrulanabilir; kilitliyken
        // MCP başlıklı istek (arayüz belirteci olmadan) hiçbir uca, özellikle kilit açmaya ulaşamaz.
        if (mcpAnahtari) return gonder(401, { hata: 'Yapay zekâ bağlantısı kapalı', kod: 'MCP' });
        if (req.method === 'GET' && yol === '/oturum') return gonder(200, { kilitli: true, kurulumGerekli: false, kullanici: null, urun: URUN.ad });
        if (req.method === 'POST' && yol === '/kilit-ac') {
          const b = nesne(JSON.parse((await govde(req)) || '{}'), 'İstek gövdesi');
          await vt!.kilitAc(metin(b.kurtarma, 'Kurtarma anahtarı'));
          void a.bulut?.baslat().catch(() => {}); // kilit açılınca bulut eşitlemesi de başlar
          void a.ofis?.baslat?.().catch(() => {}); // ofiste mükellef defterleri de
          return gonder(200, { tamam: true });
        }
        return gonder(423, { hata: 'Veritabanı kilitli; kurtarma anahtarı gerekli', kod: 'KILITLI_VT' });
      }
      let depo: TamDepo = depoAni;
      let defter = defterAl(depo);
      const ofisB = a.ofis && (!a.ofisKipineBagli || isletmeKipi(depo) === 'ofis') ? a.ofis : undefined;
      if (mcpAnahtari) {
        if (!mcpAnahtariGecerli(depo, mcpAnahtari)) return gonder(401, { hata: 'Yapay zekâ bağlantısı kapalı ya da anahtar geçersiz', kod: 'MCP' });
        if (req.method !== 'GET' || !MCP_YOLLARI.has(yol)) return gonder(403, { hata: 'Yapay zekâ bağlantısı yalnız okuyabilir', kod: 'MCP' });
        depo.denetimEkle({ zaman: simdi.toISOString(), kim: `${MCP_KULLANICISI.ad} (${MCP_KULLANICISI.rol})`, islem: 'MCP okuma', ayrinti: url.pathname });
      }
      // Belge ve ekstre yüklemede gövde base64 dosya taşır (belge en çok 25, ekstre 50 MB; base64 ≈ 4/3 katı).
      const girdi = async () => nesne(JSON.parse((await govde(req, yol === '/belge/yukle' || yol === '/banka/ekstre-dosyasi' ? 70_000_000 : 100_000)) || '{}'), 'İstek gövdesi');

      // ── Oturum ──
      if (req.method === 'GET' && yol === '/oturum') {
        const o = oturumOku(depo);
        return gonder(200, { kurulumGerekli: !a.kullanici && kurulumGerekli(depo), ofisSecilebilir: !!a.ofis && !!a.ofisKipineBagli, kullanici: o ?? null, urun: URUN.ad, ...(guvenlik ? { guvenlik } : {}) });
      }
      if (req.method === 'POST' && yol === '/kurulum') {
        if (a.kullanici || !kurulumGerekli(depo)) return gonder(409, { hata: 'Kurulum zaten yapılmış' });
        const b = await girdi();
        const h = kullaniciEkle(depo, { ad: metin(b.ad, 'Ad'), rol: 'sahip', parola: metin(b.parola, 'Parola'), ...(typeof b.eposta === 'string' ? { eposta: b.eposta } : {}) }, null, simdi);
        // Kip yalnız ilk kurulumda seçilir: mali müşavir ofisi ya da işletme.
        if (a.ofis && a.ofisKipineBagli) isletmeKipiYaz(depo, b.kip === 'ofis' ? 'ofis' : 'isletme', { id: h.id, ad: h.ad, rol: h.rol }, simdi);
        return gonder(200, { oturum: oturumAc({ id: h.id, ad: h.ad, rol: h.rol }), kullanici: hesapOzeti(h) });
      }
      if (req.method === 'POST' && yol === '/giris') {
        const b = await girdi();
        const k = girisYap(depo, metin(b.ad, 'Kullanıcı adı'), metin(b.parola, 'Parola'), simdi, typeof b.kod === 'string' ? b.kod : undefined);
        return gonder(200, { oturum: oturumAc(k), kullanici: k });
      }
      if (req.method === 'POST' && yol === '/cikis') { const t = String(req.headers['x-denk-oturum'] ?? ''); oturumlar.delete(t); aktifMukellef.delete(t); return gonder(200, { tamam: true }); }

      const girisKim = oturumOku(depo);
      if (!girisKim) return gonder(401, { hata: 'Giriş yapın', kod: 'GIRIS' });
      // Ofis kipinde ofis veritabanının sahibi ofisin mali müşaviridir; ofis ve mükellef defterlerinde o rolle çalışır.
      // Ofisin kendi yönetimi (kullanıcılar, kurtarma anahtarı, ofisin bulutu, yapay zekâ bağlantısı) yine sahip olarak yapılır.
      const kim: Kullanici = ofisB && girisKim.rol === 'sahip' && !OFIS_SAHIP_YOLLARI.test(yol) ? { ...girisKim, rol: 'mali-musavir' } : girisKim;
      const oturumAnahtari = a.kullanici ? '' : String(req.headers['x-denk-oturum'] ?? '');
      let mukellef: Mukellef | undefined;
      if (ofisB && !mcpAnahtari && !OFIS_YOLLARI.test(yol)) {
        const vkn = aktifMukellef.get(oturumAnahtari);
        if (vkn) {
          mukellef = gorulebilirMukellefler(ofisB.depo, kim).find(m => m.vkn === vkn);
          if (!mukellef) { aktifMukellef.delete(oturumAnahtari); throw new DefterHatasi('YETKI', 'Bu mükellef artık size atanmamış; ofise dönüldü'); }
          if (MUKELLEFTE_KAPALI.test(yol)) throw new DefterHatasi('YETKI', 'Gelen e-Fatura çekimi mükellefin kendi programında yapılır');
          depo = mukellefDefteri(ofisB, mukellef);
          defter = defterAl(depo);
          if (MUKELLEFTE_IZINLI.test(yol) && req.method === 'POST' && !vekaletAcik(depo)) throw new DefterHatasi('YETKI', 'Mükellef, kendi programında Ayarlar > e-Belge\'den mali müşavirine e-Belge gönderme izni vermeli');
        }
      }
      // Mükellef defterindeyken: anahtar zinciri mükellefe özel adlarla (ofisin kendi anahtarı görünmez); entegratör yalnız
      // mükellefin izni açıkken ve mükellefin kendi bağlantısıyla kurulur.
      const sirKasasi = mukellef ? ofisB?.kasa?.(mukellef.vkn) : a.sirKasasi;
      const entegratorAl = !mukellef ? a.entegrator
        : vekaletAcik(depo) && sirKasasi && a.entegrator ? (d: TamDepo) => a.entegrator!(d, sirKasasi) : undefined;

      if (req.method === 'GET' && yol === '/kurlar') {
        // Ana sayfa döviz köşesi. Bugünün bülteni saklı değilse bir kez denenir; olmazsa saklı en yeni bülten gösterilir.
        const son = kurOzeti(depo);
        if (a.kurGetir !== false && (!son || son.tarih < g)) { try { await new KurServisi(depo, a.kurGetir ?? internettenGetir, saat).guncel(); } catch { /* internet yok: saklı kur */ } }
        return gonder(200, { kur: kurOzeti(depo), not: 'TCMB gösterge kuru, günde bir yayımlanır (15:30). Anlık piyasa kuru değildir.' });
      }
      if (req.method === 'GET' && yol === '/ana-sayfa') return gonder(200, { ...anaSayfa(depo, g), ofis: !!ofisB, mukellef: mukellef ? { vkn: mukellef.vkn, unvan: mukellef.unvan } : null, ...(guvenlik ? { guvenlik } : {}) });
      if (req.method === 'GET' && yol === '/cariler') return gonder(200, cariListesi(depo, g));
      if (req.method === 'GET' && yol === '/belgeler') return gonder(200, belgeListesi(depo));
      if (req.method === 'GET' && yol === '/fatura-secenekleri') return gonder(200, faturaSecenekleri(g, depo));
      if (req.method === 'GET' && yol === '/stoklar') return gonder(200, stokListesi(depo, g));
      if (req.method === 'GET' && yol === '/hesap-plani') return gonder(200, { hesaplar: hesapPlaniListesi(depo) });
      if (req.method === 'GET' && yol === '/stok/lotlar') {
        // Eldeki lot / seri numaraları, son kullanma tarihi en yakın olan önde (FEFO; satışta bu sırayla önerilir)
        const l = lotDurumu(depo, metin(url.searchParams.get('kod'), 'Stok kodu'), url.searchParams.get('depo') || undefined, url.searchParams.get('tarih') || undefined);
        return gonder(200, l.sort((a, b) => (a.skt ?? '9999').localeCompare(b.skt ?? '9999') || a.no.localeCompare(b.no)).map(x => ({ no: x.no, miktar: miktarYaz(x.miktar), ...(x.skt ? { skt: x.skt } : {}) })));
      }
      if (req.method === 'GET' && yol === '/stok/barkod') { const k = barkodSahibi(depo, metin(url.searchParams.get('b'), 'Barkod').trim()); return gonder(200, { kart: k ?? null }); }
      if (req.method === 'GET' && yol === '/stok/fatura-adi') { const k = faturaAdindanBul(depo, metin(url.searchParams.get('ad'), 'Ad'), url.searchParams.get('cari') ?? undefined); return gonder(200, { kart: k ?? null }); }
      if (req.method === 'GET' && yol === '/stok/hareketler') return gonder(200, stokHareketListesi(depo, metin(url.searchParams.get('kod'), 'Stok')));
      if (req.method === 'GET' && yol === '/vergi') return gonder(200, vergiOzeti(depo, url.searchParams.get('donem') ?? g.slice(0, 7), g));
      // e-Beyanname dosyası (KDV1 ya da tur=gecici&yil=&ceyrek= geçici vergi): XML (ISO-8859-9) ZIP paketinde, base64. Kredi kartı tutarı kuruş (isteğe bağlı).
      if (req.method === 'GET' && yol === '/vergi/ebeyanname') {
        const kk = url.searchParams.get('krediKarti');
        const tur = url.searchParams.get('tur') ?? 'kdv1';
        if (tur !== 'kdv1' && tur !== 'gecici' && tur !== 'muhsgk') throw new DefterHatasi('ALAN', 'Beyanname türü kdv1, gecici ya da muhsgk olmalı');
        const yil = Number(url.searchParams.get('yil')), ceyrek = Number(url.searchParams.get('ceyrek'));
        if (tur === 'gecici' && (!Number.isInteger(yil) || yil < 2000 || ![1, 2, 3].includes(ceyrek))) throw new DefterHatasi('ALAN', 'Geçici vergi için yıl ve dönem (1-3) gerekli');
        const b = tur === 'gecici' ? geciciVergiHazirla(depo, yil, ceyrek as 1 | 2 | 3) : tur === 'muhsgk' ? muhsgkHazirla(depo, metin(url.searchParams.get('donem'), 'Dönem')) : kdv1Hazirla(depo, metin(url.searchParams.get('donem'), 'Dönem'), kk ? { krediKarti: sayi(kk, 'Kredi kartı') } : {});
        const paket = beyannamePaketi([{ ad: b.dosyaAdi, bayt: b.bayt }]);
        return gonder(200, { tur: b.tur, donem: b.donem, kodVer: b.kodVer, dosyaAdi: b.dosyaAdi, paketAdi: b.dosyaAdi.replace(/\.xml$/, '.zip'),
          paket: Buffer.from(paket).toString('base64'), ozet: b.ozet, uyarilar: b.uyarilar });
      }
      if (req.method === 'GET' && yol === '/belge') {
        const b = kuyrukOku(depo, metin(url.searchParams.get('id'), 'Belge'));
        if (!b || b.durum === 'silindi') throw new DefterHatasi('BULUNAMADI', 'Belge bulunamadı');
        // Onay formu için: ödeme hesapları (kasa, banka, firma kartları) ve açık masraf merkezleri
        const odemeHesaplari = [...nakitHesaplar(depo).filter(h => h.paraBirimi === 'TRY').map(h => ({ hesap: h.hesap, ad: h.ad, tur: h.tur as string })), ...firmaKartlari(depo).map(k => ({ hesap: k.hesap, ad: `${k.ad} (…${k.son4})`, tur: 'kart' }))];
        return gonder(200, { ...b, odemeHesaplari, poslar: poslar(depo).map(p => ({ kod: p.kod, ad: p.ad, hesap: p.hesap })), merkezler: merkezler(depo).map(m => ({ kod: m.kod, ad: m.ad })) });
      }
      // Akıllı otomasyonlar özeti: nakit sınırı, SGK bildirgeleri, gelen fatura kontrolleri, e-Fatura eşiği, tebligatlar, KKEG.
      if (req.method === 'GET' && yol === '/vergi/kdv-iade') {
        const donem = url.searchParams.get('donem') ?? g.slice(0, 7);
        const liste = url.searchParams.get('liste');
        if (liste === 'alis' || liste === 'satis') { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store', ...cors, 'content-disposition': `attachment; filename="${liste === 'alis' ? 'indirilecek-kdv' : 'satis-faturalari'}-${donem}.csv"` }); return res.end(liste === 'alis' ? indirilecekKdvListesiCsv(depo, donem) : satisFaturalariListesiCsv(depo, donem)); }
        return gonder(200, kdvIadeDurumu(depo, donem));
      }
      if (req.method === 'GET' && yol === '/otomasyon') {
        const yil = g.slice(0, 4);
        return gonder(200, {
          tevsik: tevsikIhlalleri(depo, { bas: `${yil}-01-01`, bit: g }).map(i => ({ ...i, metin: tevsikMetni(i) })),
          sgk: sgkBildirimleri(depo, g),
          gelenKontrol: gelenFaturaKontrolleri(depo, g),
          eFaturaGecisi: firmaOku(depo) ? eFaturaGecisi(depo, g) : null,
          tebligatlar: tebligatlar(depo).map(t => ({ ...t, tebligGunu: tebligGunu(t), sureler: tebligatSureleri(t) })),
          kkeg: kkegDokumu(depo, `${yil}-01-01`, g),
        });
      }
      if (req.method === 'GET' && yol === '/bordro') { let ek: unknown; try { ek = JSON.parse(url.searchParams.get('ekler') ?? '{}'); } catch { throw new DefterHatasi('GIRDI', 'Bordro ekleri okunamadı'); } return gonder(200, bordroOzeti(depo, url.searchParams.get('donem') ?? g.slice(0, 7), bordroEkleri(ek))); }
      // SGK işe giriş / işten ayrılış toplu XML'i (uyg.sgk.gov.tr/SgkTescil4a'ya yüklenir); kod=P0001,P0002
      if (req.method === 'GET' && yol === '/personel/ayrinti') {
        const p = personeller(depo).find(x => x.kod === url.searchParams.get('kod'));
        if (!p) throw new DefterHatasi('BULUNAMADI', 'Personel yok');
        return gonder(200, { izinler: izinler(depo, p.kod), izinHakki: yillikIzinHakki(depo, p, g), avanslar: avanslar(depo, p.kod).map(a => ({ ...a, kalan: avansKalani(a) })) });
      }
      if (req.method === 'GET' && yol === '/tazminat') {
        const q = url.searchParams, p = personeller(depo).find(x => x.kod === q.get('kod'));
        if (!p) throw new DefterHatasi('BULUNAMADI', 'Personel yok');
        const cikis = q.get('cikis') || p.cikis, neden = q.get('neden') || p.cikisNedeni;
        if (!cikis || !neden) throw new DefterHatasi('CIKIS', 'Çıkış tarihi ve nedeni gerekli');
        return gonder(200, tazminatHesapla({ ...p, cikis, cikisNedeni: neden }, tazminatGirdisi(Object.fromEntries(q))));
      }
      if (req.method === 'GET' && yol === '/bordro/sgk-bildirge') {
        const tur = url.searchParams.get('tur'), kodlar = metin(url.searchParams.get('kod'), 'Personel').split(',').map(x => x.trim()).filter(Boolean);
        if (tur !== 'giris' && tur !== 'cikis') throw new DefterHatasi('ALAN', 'Bildirge türü giris ya da cikis olmalı');
        const d = tur === 'giris' ? iseGirisXml(depo, kodlar) : istenCikisXml(depo, kodlar);
        return gonder(200, { ...d, sonGun: personeller(depo).filter(p => kodlar.includes(p.kod)).map(p => ({ kod: p.kod, sonGun: sgkSonGun(p, tur) })) });
      }
      // SGK teşvik önerisi: kişi başı uygun teşvikler, aylık etkisi, önerilen kanun kodu ve asgari ücret desteği tahmini
      if (req.method === 'GET' && yol === '/bordro/tesvik') {
        const r = tesvikRaporu(depo, url.searchParams.get('donem') ?? g.slice(0, 7), { tis: url.searchParams.get('tis') === '1' });
        return gonder(200, { ...r, sorular: tesvikSorulari(r) });
      }
      if (req.method === 'GET' && yol === '/bordro/netten-brute') return gonder(200, { brut: nettenBrute(sayi(url.searchParams.get('net') ?? undefined, 'Net ücret'), { tarih: metin(url.searchParams.get('tarih') ?? g, 'Tarih') }) });
      if (req.method === 'GET' && yol === '/cari') {
        const c = cariOku(depo, metin(url.searchParams.get('kod'), 'Cari'));
        if (!c) throw new DefterHatasi('BULUNAMADI', 'Cari bulunamadı');
        const b = cariBakiyesi(depo.fisler(), c, g);
        return gonder(200, { ...c, ...(c.kisiselVeri && c.vergiNo ? { vergiNo: tcknMaske(c.vergiNo) } : {}), bakiye: { alacak: b.alacak, borc: b.borc, net: b.net }, entegrator: !!entegratorAl });
      }
      if (req.method === 'GET' && yol === '/firma') return gonder(200, { firma: firmaOku(depo) ?? null, duzenleyebilir: kim.rol === 'sahip' || kim.rol === 'mali-musavir' });
      if (req.method === 'GET' && yol === '/kasa-banka/hesap') { const q = url.searchParams; return gonder(200, kasaBankaHesabi(depo, metin(q.get('kod'), 'Hesap'), q.get('bas') ?? `${g.slice(0, 7)}-01`, q.get('bit') ?? g)); }
      if (req.method === 'GET' && yol === '/ofis') {
        if (!ofisB) return gonder(200, { kullanilabilir: false });
        const aktif = aktifMukellef.get(oturumAnahtari);
        return gonder(200, { ...ofisOzeti(ofisB, kim, Number(url.searchParams.get('yil') ?? g.slice(0, 4)), g), aktif: aktif ?? null,
          ...(ofisB.durumlar ? { defterler: ofisB.durumlar(kim), davet: !!ofisB.davetleBagla, bulutAdresi: a.bulutAdresi ?? null } : {}) });
      }
      if (req.method === 'GET' && yol === '/musavir') return gonder(200, musavirOzeti(depo, kim));
      if (req.method === 'GET' && yol === '/musavir/aktarim') { const q = url.searchParams; return gonder(200, aktarimOnizle(depo, q.get('hedef'), q.get('bas') ?? `${g.slice(0, 4)}-01-01`, q.get('bit') ?? g, q.get('gunluk') === '1')); }
      if (req.method === 'GET' && yol === '/raporlar') return gonder(200, raporlar(depo, url.searchParams.get('bas') ?? `${g.slice(0, 4)}-01-01`, url.searchParams.get('bit') ?? g, g));
      if (req.method === 'GET' && yol === '/tahsilat/hatirlatma') return gonder(200, hatirlatmaKanallari(depo, metin(url.searchParams.get('cari'), 'Cari'), g, firmaOku(depo)?.unvan ?? 'Firmamız'));
      if (req.method === 'GET' && yol === '/edefter/hazirlik') return gonder(200, depo.kartlar('edefter-hazirlik'));
      if (req.method === 'GET' && yol === '/fatura/planlar') return gonder(200, { planlar: planlar(depo), kesilecek: kesilecekler(depo, g).map(k => ({ kod: k.plan.kod, ad: k.plan.ad, donemler: k.donemler })) });
      if (req.method === 'GET' && yol === '/faturalar') return gonder(200, faturaListesi(depo, url.searchParams.get('tur') === 'alis' ? 'alis' : 'satis'));
      if (req.method === 'GET' && yol === '/fatura') return gonder(200, faturaAyrintisi(depo, metin(url.searchParams.get('anahtar'), 'Fatura')));
      if (req.method === 'GET' && yol === '/vkn-sorgu') return gonder(200, await vknSorgula(depo, metin(url.searchParams.get('no'), 'Vergi numarası'), await entegratorAl?.(depo)));
      if (req.method === 'GET' && yol === '/mcp') { const e = mcpErisimi(depo); return gonder(200, { acik: e.acik, ...(e.acilis ? { acilis: e.acilis } : {}) }); }
      if (req.method === 'GET' && yol === '/depolar') return gonder(200, { depolar: depolar(depo, true), stoklar: depoStoklari(depo, g) });
      if (req.method === 'GET' && yol === '/fiyat') {
        const miktar = url.searchParams.get('miktar');
        return gonder(200, fiyatBul(depo, metin(url.searchParams.get('stok'), 'Stok'), { tarih: url.searchParams.get('tarih') ?? g,
          ...(url.searchParams.get('cari') ? { cariKodu: url.searchParams.get('cari')! } : {}), ...(miktar ? { miktar: miktarOku(miktar) } : {}) }) ?? null);
      }
      if (req.method === 'GET' && yol === '/masraf-merkezleri') {
        const bas = url.searchParams.get('bas') ?? `${g.slice(0, 4)}-01-01`, bit = url.searchParams.get('bit') ?? g;
        return gonder(200, { bas, bit, merkezler: merkezler(depo, true), rapor: merkezRaporu(depo, bas, bit) });
      }
      if (req.method === 'GET' && yol === '/butce') {
        const yil = Number(url.searchParams.get('yil') ?? g.slice(0, 4)), ay = Number(url.searchParams.get('ay') ?? g.slice(5, 7));
        return gonder(200, butceKarsilastir(depo, yil, metin(url.searchParams.get('kod'), 'Bütçe kodu'), ay));
      }
      if (req.method === 'GET' && yol === '/hesap-bakiyeleri') {
        const bas = url.searchParams.get('bas') ?? `${g.slice(0, 4)}-01-01`, bit = url.searchParams.get('bit') ?? g;
        const detay = url.searchParams.get('detay') === '1';
        const b = bakiyeleriCikar(depo.fisler(), bas, bit, detay ? 20 : 3);
        const adlar = detay ? altHesapAdlari(depo) : new Map<string, string>();
        return gonder(200, { bas, bit, detay, ...b, satirlar: b.satirlar.map(x => ({ ...x, ad: adlar.get(x.hesap) ?? x.ad })) });
      }
      if (req.method === 'GET' && yol === '/hesap-ekstresi') {
        const q = url.searchParams, hesap = metin(q.get('hesap'), 'Hesap'), bas = q.get('bas') ?? `${g.slice(0, 4)}-01-01`, bit = q.get('bit') ?? g;
        if (!/^\d{3}(\.[0-9A-Za-z]+)*$/.test(hesap)) throw new DefterHatasi('GIRDI', 'Hesap kodu geçersiz');
        return gonder(200, { ad: altHesapAdlari(depo).get(hesap) ?? anaHesap(hesap.slice(0, 3))?.ad ?? hesap, bas, bit, ...hesapEkstresi(depo.fisler(), hesap, bas, bit) });
      }
      if (req.method === 'GET' && yol === '/kasa-banka') {
        const fisler = depo.fisler();
        return gonder(200, nakitHesaplar(depo).map(h => ({ kod: h.kod, ad: h.ad, tur: h.tur, hesap: h.hesap, paraBirimi: h.paraBirimi, ...(h.iban ? { iban: h.iban } : {}), ...(h.banka ? { banka: h.banka } : {}), bakiye: hesapBakiyesi(fisler, h.hesap, g), bekleyen: hareketler(depo, h.kod, 'bekliyor').length })));
      }
      if (req.method === 'GET' && yol === '/kullanicilar') {
        if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Kullanıcı listesini işletme sahibi görür');
        return gonder(200, hesaplar(depo).map(hesapOzeti));
      }
      // ── Kurtarma anahtarı (yalnız işletme sahibi) ──
      if (vt && req.method === 'GET' && yol === '/kurtarma-anahtari') return gonder(200, { kod: vt.kurtarmaKodu(kim) ?? null, durum: vt.durum() });
      if (vt && req.method === 'POST' && yol === '/kurtarma-anahtari/onayla') {
        await girdi(); vt.kurtarmaOnayla(kim);
        void a.bulut?.kurtarmaGuncelle().catch(() => {}); // buluttaki kurtarma kaydı yeni kodla; olmazsa sonraki onayda tekrar
        return gonder(200, { durum: vt.durum() });
      }
      if (vt && req.method === 'POST' && yol === '/kurtarma-anahtari/yenile') {
        const b = await girdi();
        girisYap(depo, kim.ad, metin(b.parola, 'Parola'), simdi, typeof b.kod === 'string' ? b.kod : undefined); // yenilemeden önce parola sorulur
        return gonder(200, { kod: vt.kurtarmaYenile(kim), durum: vt.durum() });
      }
      // ── Bulut ve cihazlar ──
      if (yol === '/bulut' && req.method === 'GET') return gonder(200, { ...(a.bulut?.durum() ?? { bagli: false, durum: 'kapali', bekleyen: 0 }), varsayilanAdres: a.bulutAdresi ?? null, kullanilabilir: !!a.bulut });
      if (yol.startsWith('/bulut/')) {
        const b = a.bulut;
        if (!b) throw new DefterHatasi('BULUT', 'Bu kurulumda bulut kullanılamıyor');
        const adres = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : a.bulutAdresi) ?? (() => { throw new DefterHatasi('GIRDI', 'Bulut adresi eksik'); })();
        if (yol === '/bulut/calisan' || yol.startsWith('/bulut/calisan/')) {
          const c = a.bulutCalisani;
          if (!c) throw new DefterHatasi('BULUT', 'Bu kurulumda bulut çalışanı yok');
          if (req.method === 'GET' && yol === '/bulut/calisan') return gonder(200, await c.durum());
          // Web ve mobil erişim (hizmet: ayar.web-mobil): yürürlüğe girene kadar açılamaz (src/web/yururluk.ts)
          if (req.method === 'GET' && yol === '/bulut/calisan/web') return gonder(200, await c.webDurum(kim));
          if (req.method === 'POST' && yol.startsWith('/bulut/calisan/web')) {
            const x = await girdi();
            if (yol === '/bulut/calisan/web/ac') return gonder(200, await c.webAc(kim));
            if (yol === '/bulut/calisan/web/kapat') return gonder(200, await c.webKapat(kim));
            if (yol === '/bulut/calisan/web/hesap') return gonder(200, await c.webHesap({ islem: 'ekle', ad: metin(x.ad, 'Ad'), rol: metin(x.rol, 'Rol') as never, parola: metin(x.parola, 'Parola'), ...(typeof x.eposta === 'string' && x.eposta ? { eposta: x.eposta } : {}) }, kim));
            if (yol === '/bulut/calisan/web/hesap/guncelle') return gonder(200, await c.webHesap({ islem: 'guncelle', id: metin(x.id, 'Hesap'), ...(typeof x.rol === 'string' ? { rol: x.rol as never } : {}), ...(typeof x.aktif === 'boolean' ? { aktif: x.aktif } : {}) }, kim));
          }
          if (req.method === 'POST') {
            const x = await girdi();
            const isler = Array.isArray(x.gorevler) ? x.gorevler.filter((g: unknown): g is GorevKodu => typeof g === 'string') : undefined;
            if (yol === '/bulut/calisan/ac') return gonder(200, await c.ac(kim, isler));
            if (yol === '/bulut/calisan/isler') return gonder(200, c.isleriDegistir(isler ?? [], kim));
            if (yol === '/bulut/calisan/kapat') { await c.kapat(kim); return gonder(200, { tamam: true }); }
          }
          return gonder(404, { hata: 'Uç nokta yok' });
        }
        if (req.method === 'GET' && yol === '/bulut/cihazlar') return gonder(200, await b.cihazlar());
        if (req.method === 'GET' && yol === '/bulut/whatsapp') return gonder(200, { numaralar: b.whatsappNumaralariOku() });
        if (req.method === 'POST') {
          const x = await girdi();
          if (yol === '/bulut/ac') return gonder(200, await b.ac(adres(x.adres), metin(x.cihazAdi, 'Bilgisayarın adı'), kim));
          if (yol === '/bulut/katil') return gonder(200, await b.katil(adres(x.adres), metin(x.kod, 'Davet kodu'), metin(x.cihazAdi, 'Bilgisayarın adı'), kim));
          if (yol === '/bulut/kurtar') return gonder(200, await b.kurtar(adres(x.adres), metin(x.vkn, 'Vergi numarası'), metin(x.kurtarma, 'Kurtarma anahtarı'), metin(x.cihazAdi, 'Bilgisayarın adı'), kim));
          if (yol === '/bulut/esitle') return gonder(200, await b.esitle());
          if (yol === '/bulut/davet') return gonder(200, await b.davetOlustur(x.rol === 'cihaz' ? 'cihaz' : 'musavir', kim));
          if (yol === '/bulut/anahtar-ver') { await b.anahtarVer(metin(x.cihazId, 'Cihaz'), metin(x.parmakIzi, 'Parmak izi'), kim); return gonder(200, { tamam: true }); }
          if (yol === '/bulut/whatsapp') {
            const n = Array.isArray(x.numaralar) ? x.numaralar : typeof x.numaralar === 'string' ? x.numaralar.split(/[,;\n]/) : [];
            return gonder(200, await b.whatsappNumaralari(n.map(String).map(s => s.trim()).filter(Boolean), kim));
          }
          if (yol === '/bulut/cihaz-kaldir') { await b.cihazKaldir(metin(x.cihazId, 'Cihaz'), kim); return gonder(200, { tamam: true }); }
        }
        return gonder(404, { hata: 'Uç nokta yok' });
      }
      // ── Ofis: mükellef defterini davetle bağlama ve eşitleme (bulut; eşzamansız) ──
      if (req.method === 'POST' && (yol === '/ofis/davet' || yol === '/ofis/esitle')) {
        const o = ofisB;
        if (!o?.davetleBagla || !o.esitle) throw new DefterHatasi('OFIS', 'Bu kurulumda mükellef defteri bulutla bağlanamaz');
        const x = await girdi();
        if (yol === '/ofis/esitle') return gonder(200, await o.esitle(metin(x.vkn, 'Mükellef'), kim));
        const adres = (typeof x.adres === 'string' && x.adres.trim() ? x.adres.trim() : a.bulutAdresi) ?? (() => { throw new DefterHatasi('GIRDI', 'Bulut adresi eksik'); })();
        return gonder(200, await o.davetleBagla({ vkn: metin(x.vkn, 'Vergi numarası'), ...(typeof x.unvan === 'string' ? { unvan: x.unvan } : {}), adres, kod: metin(x.kod, 'Davet kodu'), cihazAdi: metin(x.cihazAdi, 'Bilgisayarın adı') }, kim, simdi));
      }
      // ── Mali mühür kartı (e-Defter imzası). PIN yalnız kabuğa geçer; kayda ve denetim izine yazılmaz. ──
      if (yol === '/muhur/kartlar' || yol === '/muhur/dene') {
        if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Mali mühürü işletme sahibi veya mali müşavir kullanır');
        if (req.method === 'GET' && yol === '/muhur/kartlar') return gonder(200, { masaustu: !!a.muhur, ...(a.muhur ? await kartlariListele(a.muhur, url.searchParams.get('kitaplik') || undefined, simdi) : { kartlar: [] }) });
        if (req.method === 'POST' && yol === '/muhur/dene') {
          const x = await girdi();
          const yuva = Number(x.yuva);
          if (!Number.isInteger(yuva) || yuva < 0) throw new DefterHatasi('GIRDI', 'Kart seçilmedi');
          // Eksik sertifika/PIN karta hiç gitmez; yanlış PIN sayacına da yazılmaz (aşağıda yalnız kartiDene hataları sayılır).
          const sertifika = metin(x.sertifika, 'Sertifika'), pin = metin(x.pin, 'PIN');
          // Kartlar birkaç yanlış PIN'de kilitlenir: aynı anda tek deneme, iki yanlış PIN'den sonra 15 dakika bekleme.
          if (muhurPin.suruyor) throw new DefterHatasi('MUHUR', 'Kartla süren bir işlem var; bitmesini bekleyin');
          if (muhurPin.yanlis >= 2 && simdi.getTime() - muhurPin.son < 15 * 60_000) throw new DefterHatasi('MUHUR', 'İki kez yanlış PIN girildi. Kartın kilitlenmemesi için 15 dakika sonra yeniden deneyin; PIN\'i kart belgelerinden kontrol edin');
          muhurPin.suruyor = true;
          let r: Awaited<ReturnType<typeof kartiDene>>;
          try {
            r = await kartiDene(a.muhur, { ...(typeof x.kitaplik === 'string' && x.kitaplik ? { kitaplik: x.kitaplik } : {}), yuva, sertifika, pin }, simdi);
            muhurPin.yanlis = 0;
          } catch (e) {
            if (e instanceof DefterHatasi && /PIN/.test(e.message)) { muhurPin.yanlis++; muhurPin.son = simdi.getTime(); }
            throw e;
          } finally { muhurPin.suruyor = false; }
          depo.denetimEkle({ zaman: simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'mali mühür denendi', ayrinti: r.sahibi });
          return gonder(200, r);
        }
      }
      // ── Gece e-belge işleri ve alıcı posta kutusu ──
      if (req.method === 'GET' && yol === '/ebelge/baglanti') {
        const b = baglantilar(depo).find(x => x.tur === 'entegrator');
        return gonder(200, {
          baglanti: b ? { acik: b.acik, saglayici: b.ayarlar.saglayici, ortam: b.ayarlar.ortam ?? 'test', gondericiEtiketi: b.ayarlar.gondericiEtiketi, anahtarVar: !!(b.gizliAnahtar && (await sirKasasi?.oku(b.gizliAnahtar))), sonDeneme: b.sonDeneme } : null,
          entegratorler: ENTEGRATORLER.map(e => ({ kod: e.kod, ad: e.ad })), kasaVar: !!sirKasasi, testFirmasi: firmaOku(depo)?.testFirmasi === true,
          vekalet: ebelgeVekaleti(depo) ?? null, musavirAdina: !!mukellef, ofis: !!ofisB && !mukellef,
        });
      }
      if (req.method === 'POST' && (yol === '/ebelge/baglanti' || yol === '/ebelge/baglanti/kapat')) {
        if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Entegratör bağlantısını işletme sahibi veya mali müşavir kurar');
        const x = await girdi();
        const eski = baglantilar(depo).find(b => b.tur === 'entegrator');
        if (yol === '/ebelge/baglanti/kapat') {
          if (eski) baglantiKaydet(depo, { ...eski, acik: false }, kim, simdi);
          void a.bulutCalisani?.sirGonder().catch(() => {}); // bulut çalışanı da bağlantının kapandığını bilsin
          return gonder(200, { tamam: true });
        }
        const saglayici = metin(x.saglayici, 'Entegratör');
        const tanim = ENTEGRATORLER.find(e => e.kod === saglayici);
        if (!tanim) throw new DefterHatasi('GIRDI', `Desteklenmeyen entegratör: ${saglayici}`);
        const ortam = x.ortam === 'canli' ? 'canli' : 'test';
        const gizliAnahtar = `entegrator-${saglayici}-${ortam}`;
        if (typeof x.anahtar === 'string' && x.anahtar.trim()) {
          if (!sirKasasi) throw new DefterHatasi('KASA', 'Bu kurulumda anahtar zinciri yok; API anahtarı saklanamaz');
          if (!(await sirKasasi.yaz(gizliAnahtar, x.anahtar.trim()))) throw new DefterHatasi('KASA', 'API anahtarı bilgisayarın anahtar zincirine yazılamadı');
        }
        const ayarlar: Record<string, string> = { saglayici, ortam, ...(typeof x.gondericiEtiketi === 'string' && x.gondericiEtiketi.trim() ? { gondericiEtiketi: x.gondericiEtiketi.trim() } : {}) };
        // Bağlantı denemesi: kendi vergi numaramızın e-Fatura kaydını sorar. Başarısız olsa da ayar kaydedilir, sonuç gösterilir.
        let sonDeneme: { zaman: string; basarili: boolean; mesaj?: string };
        try {
          const anahtar = saglayici === 'test' ? undefined : await sirKasasi?.oku(gizliAnahtar);
          const ent = entegratorKur({ tur: 'entegrator', acik: true, ayarlar }, () => anahtar, { testFirmasi: firmaOku(depo)?.testFirmasi === true });
          const vkn = firmaOku(depo)?.vergiNo;
          const r = vkn ? await ent.kayitliKullanici(vkn) : undefined;
          sonDeneme = { zaman: simdi.toISOString(), basarili: true, mesaj: r ? (r.kayitli ? 'Bağlantı çalışıyor; firmanız e-Fatura kayıtlı görünüyor' : 'Bağlantı çalışıyor; firmanız GİB e-Fatura listesinde görünmüyor') : 'Bağlantı kuruldu' };
        } catch (e) { sonDeneme = { zaman: simdi.toISOString(), basarili: false, mesaj: (e as Error).message }; }
        baglantiKaydet(depo, { kod: eski?.kod ?? 'entegrator', tur: 'entegrator', ad: tanim.ad, acik: true, ayarlar, ...(saglayici === 'test' ? {} : { gizliAnahtar }), sonDeneme }, kim, simdi);
        void a.bulutCalisani?.sirGonder().catch(() => {}); // bulut çalışanı açıksa yeni anahtar ona mühürlenip gider
        return gonder(200, sonDeneme);
      }
      // ── Belge e-postası (IMAP): ekler onay kuyruğuna ──
      if (yol.startsWith('/belge/eposta')) {
        const kayit = () => baglantilar(depo).find(x => x.tur === 'eposta' && x.kod === 'belge-eposta');
        const imapAyari = async (): Promise<ImapAyari & { izinliGonderenler: string[] }> => {
          const b = kayit();
          if (!b?.acik) throw new DefterHatasi('BAGLANTI', 'Belge e-postası bağlanmadı');
          const sifre = b.gizliAnahtar ? await sirKasasi?.oku(b.gizliAnahtar) : undefined;
          if (!sifre) throw new DefterHatasi('KASA', 'Posta kutusu şifresi bu bilgisayarın kasasında yok; bağlantıyı yeniden kaydedin');
          return { sunucu: b.ayarlar.sunucu!, port: Number(b.ayarlar.port), kullanici: b.ayarlar.kullanici!, sifre, izinliGonderenler: (b.ayarlar.izinli ?? '').split(/[\s,;]+/).filter(Boolean) };
        };
        if (req.method === 'GET' && yol === '/belge/eposta') {
          const b = kayit();
          return gonder(200, { baglanti: b ? { acik: b.acik, sunucu: b.ayarlar.sunucu, port: b.ayarlar.port, kullanici: b.ayarlar.kullanici, izinli: b.ayarlar.izinli ?? '', sonDeneme: b.sonDeneme } : null, kasaVar: !!sirKasasi });
        }
        if (req.method === 'POST' && yol === '/belge/eposta/baglanti') {
          if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Belge e-postasını işletme sahibi veya mali müşavir bağlar');
          const x = await girdi();
          const eski = kayit();
          if (x.kapat === true) { if (eski) baglantiKaydet(depo, { ...eski, acik: false }, kim, simdi); return gonder(200, { tamam: true }); }
          const sunucu = metin(x.sunucu, 'Sunucu').trim().toLowerCase(), kullanici = metin(x.kullanici, 'Kullanıcı adı').trim();
          if (!/^[a-z0-9.-]{3,253}$/.test(sunucu)) throw new DefterHatasi('GIRDI', 'Sunucu adı hatalı (ör. imap.zoho.eu)');
          const port = Number(x.port ?? 993);
          if (!Number.isInteger(port) || port < 1 || port > 65535) throw new DefterHatasi('GIRDI', 'Port hatalı');
          const gizliAnahtar = epostaKasaAdi(kullanici);
          if (typeof x.sifre === 'string' && x.sifre) {
            if (!sirKasasi) throw new DefterHatasi('KASA', 'Bu kurulumda anahtar zinciri yok; şifre saklanamaz');
            if (!(await sirKasasi.yaz(gizliAnahtar, x.sifre))) throw new DefterHatasi('KASA', 'Şifre bilgisayarın anahtar zincirine yazılamadı');
          }
          const izinli = typeof x.izinli === 'string' ? x.izinli.trim().toLowerCase() : eski?.ayarlar.izinli ?? '';
          const ayarlar = { sunucu, port: String(port), kullanici, izinli };
          baglantiKaydet(depo, { kod: 'belge-eposta', tur: 'eposta', ad: 'Belge e-postası', acik: true, ayarlar, gizliAnahtar }, kim, simdi);
          let sonDeneme: { zaman: string; basarili: boolean; mesaj?: string };
          try {
            const i = await ImapIstemci.ac(await imapAyari(), a.epostaBaglayici);
            await i.sec(); const n = (await i.okunmamislar()).length; await i.cikis();
            sonDeneme = { zaman: simdi.toISOString(), basarili: true, mesaj: `Bağlantı çalışıyor; ${n} okunmamış e-posta` };
          } catch (e) { sonDeneme = { zaman: simdi.toISOString(), basarili: false, mesaj: (e as Error).message }; }
          baglantiKaydet(depo, { kod: 'belge-eposta', tur: 'eposta', ad: 'Belge e-postası', acik: true, ayarlar, gizliAnahtar, sonDeneme }, kim, simdi);
          return gonder(200, sonDeneme);
        }
        if (req.method === 'POST' && yol === '/belge/eposta/cek') {
          if (kim.rol === 'salt-okunur' || kim.rol === 'asistan') throw new DefterHatasi('YETKI', `${kim.rol} e-posta çekemez`);
          return gonder(200, await epostaBelgeleriniCek(depo, await imapAyari(), kim, { ...(a.epostaBaglayici ? { baglayici: a.epostaBaglayici } : {}), simdi }));
        }
      }
      // ── Pazaryeri (Trendyol) ──
      if (yol.startsWith('/pazaryeri')) {
        const tyIstemci = async () => {
          const i = await acikTrendyol(depo, sirKasasi, a.pazaryeriFetch);
          if (!i) throw new DefterHatasi('BAGLANTI', 'Trendyol bağlantısı kurulmadı (Ayarlar > Bağlantılar)');
          return i;
        };
        if (req.method === 'GET' && yol === '/pazaryeri/taslak') return gonder(200, pazaryeriTaslak(depo, metin(url.searchParams.get('paket'), 'Paket'), simdi));
        if (req.method === 'GET' && yol === '/pazaryeri') {
          const b = baglantilar(depo).find(x => x.tur === 'pazaryeri' && x.ayarlar.saglayici === 'trendyol');
          const digerleri = Object.fromEntries(DIGER_PAZARYERLERI.map(pz => { const d = baglantilar(depo).find(x => x.tur === 'pazaryeri' && x.ayarlar.saglayici === pz); return [pz, d ? { acik: d.acik, ortam: d.ayarlar.ortam, sonDeneme: d.sonDeneme } : null]; }));
          return gonder(200, { ...pazaryeriOzeti(depo), baglanti: b ? { acik: b.acik, saticiId: b.ayarlar.saticiId, ortam: b.ayarlar.ortam, sonDeneme: b.sonDeneme } : null, digerBaglantilar: digerleri, kasaVar: !!sirKasasi });
        }
        if (req.method === 'POST') {
          const x = await girdi();
          if (yol === '/pazaryeri/trendyol/baglanti') {
            if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Pazaryeri bağlantısını işletme sahibi veya mali müşavir kurar');
            const eski = baglantilar(depo).find(b => b.tur === 'pazaryeri' && b.ayarlar.saglayici === 'trendyol');
            if (x.kapat === true) { if (eski) baglantiKaydet(depo, { ...eski, acik: false }, kim, simdi); return gonder(200, { tamam: true }); }
            const saticiId = metin(x.saticiId, 'Satıcı ID').trim();
            if (!/^\d{1,15}$/.test(saticiId)) throw new DefterHatasi('GIRDI', 'Satıcı ID yalnız rakam olmalı');
            const ortam = x.ortam === 'canli' ? 'canli' : 'test';
            const gizliAnahtar = trendyolKasaAdi(saticiId, ortam);
            if (typeof x.apiAnahtari === 'string' && x.apiAnahtari.trim()) {
              if (!sirKasasi) throw new DefterHatasi('KASA', 'Bu kurulumda anahtar zinciri yok; API anahtarı saklanamaz');
              const sir = JSON.stringify({ anahtar: x.apiAnahtari.trim(), gizli: metin(x.apiSirri, 'API gizli anahtarı').trim() });
              if (!(await sirKasasi.yaz(gizliAnahtar, sir))) throw new DefterHatasi('KASA', 'API anahtarı bilgisayarın anahtar zincirine yazılamadı');
            }
            const ayarlar = { saglayici: 'trendyol', saticiId, ortam };
            baglantiKaydet(depo, { kod: eski?.kod ?? 'trendyol', tur: 'pazaryeri', ad: 'Trendyol', acik: true, ayarlar, gizliAnahtar }, kim, simdi);
            // Deneme: son bir günün siparişleri okunur (hiçbir şey yazılmaz).
            let sonDeneme: { zaman: string; basarili: boolean; mesaj?: string };
            try {
              const l = await (await tyIstemci()).paketler(new Date(simdi.getTime() - 86_400_000), simdi);
              sonDeneme = { zaman: simdi.toISOString(), basarili: true, mesaj: `Bağlantı çalışıyor; son 24 saatte ${l.length} paket` };
            } catch (e) { sonDeneme = { zaman: simdi.toISOString(), basarili: false, mesaj: (e as Error).message }; }
            baglantiKaydet(depo, { kod: eski?.kod ?? 'trendyol', tur: 'pazaryeri', ad: 'Trendyol', acik: true, ayarlar, gizliAnahtar, sonDeneme }, kim, simdi);
            return gonder(200, sonDeneme);
          }
          // Hepsiburada, n11, Amazon bağlantısı: gizli alanlar anahtar zincirine, diğerleri bağlantı kaydına.
          const dm = /^\/pazaryeri\/(hepsiburada|n11|amazon)\/(baglanti|cek)$/.exec(yol);
          if (dm) {
            const pz = dm[1] as DigerPazaryeri;
            if (dm[2] === 'cek') {
              if (kim.rol === 'salt-okunur' || kim.rol === 'asistan') throw new DefterHatasi('YETKI', `${kim.rol} sipariş çekemez`);
              const son = depo.kart<{ sonCekim?: string }>('pazaryeri-ayar', pz)?.sonCekim;
              const bas = new Date(Math.max(simdi.getTime() - 30 * 86_400_000, son ? Date.parse(son) - 2 * 3_600_000 : simdi.getTime() - 14 * 86_400_000));
              return gonder(200, await pazaryeriCek(depo, await acikPazaryeri(depo, pz, sirKasasi, a.pazaryeriFetch), bas, simdi, simdi));
            }
            if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Pazaryeri bağlantısını işletme sahibi veya mali müşavir kurar');
            const eski = baglantilar(depo).find(b => b.tur === 'pazaryeri' && b.ayarlar.saglayici === pz);
            if (x.kapat === true) { if (eski) baglantiKaydet(depo, { ...eski, acik: false }, kim, simdi); return gonder(200, { tamam: true }); }
            const ortam = x.ortam === 'canli' ? 'canli' : 'test';
            const gizliAlanlar = pz === 'hepsiburada' ? ['servisAnahtari'] : pz === 'n11' ? ['appKey', 'appSecret'] : ['istemciKimligi', 'istemciSirri', 'yenilemeBelirteci'];
            const ayarlar: Record<string, string> = { saglayici: pz, ortam, ...(pz === 'hepsiburada' ? { saticiId: metin(x.saticiId, 'Satıcı kimliği').trim(), entegratorAdi: metin(x.entegratorAdi, 'Entegratör kullanıcı adı').trim() } : {}) };
            const gizliAnahtar = pazaryeriKasaAdi(pz, ortam);
            if (gizliAlanlar.some(k => typeof x[k] === 'string' && (x[k] as string).trim())) {
              if (!sirKasasi) throw new DefterHatasi('KASA', 'Bu kurulumda anahtar zinciri yok; API anahtarı saklanamaz');
              const sir = JSON.stringify(Object.fromEntries(gizliAlanlar.map(k => [k, metin(x[k], k).trim()])));
              if (!(await sirKasasi.yaz(gizliAnahtar, sir))) throw new DefterHatasi('KASA', 'API anahtarı bilgisayarın anahtar zincirine yazılamadı');
            }
            const ad = { hepsiburada: 'Hepsiburada', n11: 'n11', amazon: 'Amazon' }[pz];
            baglantiKaydet(depo, { kod: eski?.kod ?? pz, tur: 'pazaryeri', ad, acik: true, ayarlar, gizliAnahtar }, kim, simdi);
            let sonDeneme: { zaman: string; basarili: boolean; mesaj?: string };
            try {
              const l = await (await acikPazaryeri(depo, pz, sirKasasi, a.pazaryeriFetch)).paketler(new Date(simdi.getTime() - 86_400_000), simdi);
              sonDeneme = { zaman: simdi.toISOString(), basarili: true, mesaj: `Bağlantı çalışıyor; son 24 saatte ${l.length} sipariş` };
            } catch (e) { sonDeneme = { zaman: simdi.toISOString(), basarili: false, mesaj: (e as Error).message }; }
            baglantiKaydet(depo, { kod: eski?.kod ?? pz, tur: 'pazaryeri', ad, acik: true, ayarlar, gizliAnahtar, sonDeneme }, kim, simdi);
            return gonder(200, sonDeneme);
          }
          if (yol === '/pazaryeri/cek') {
            if (kim.rol === 'salt-okunur' || kim.rol === 'asistan') throw new DefterHatasi('YETKI', `${kim.rol} sipariş çekemez`);
            // Son çekimden 2 saat geriden (en çok 30 gün; Trendyol son 1 ayı verir)
            const son = pazaryeriAyari(depo).sonCekim;
            const bas = new Date(Math.max(simdi.getTime() - 30 * 86_400_000, son ? Date.parse(son) - 2 * 3_600_000 : simdi.getTime() - 14 * 86_400_000));
            const r = await trendyolCek(depo, await tyIstemci(), bas, simdi, simdi);
            return gonder(200, { ...r, otomatik: trendyolOtomatikFaturala(depo, defter, simdi) });
          }
          if (yol === '/pazaryeri/faturala') return gonder(200, pazaryeriFaturala(depo, defter, metin(x.paketId, 'Paket'), kim, simdi, {
            ...(typeof x.no === 'string' && x.no.trim() ? { no: x.no.trim() } : {}), ...(Array.isArray(x.kalemler) && x.kalemler.length ? { kalemler: kalemler(x.kalemler) } : {}),
            ...(typeof x.not === 'string' ? { not: x.not } : {}), ...(ekBilgiSuz(x.ekBilgi) ? { ekBilgi: ekBilgiSuz(x.ekBilgi) } : {}) }));
          if (yol === '/pazaryeri/ayar') return gonder(200, pazaryeriAyarla(depo, { otomatikFatura: x.otomatikFatura === true, ...(typeof x.trendyolVkn === 'string' && x.trendyolVkn.trim() ? { trendyolVkn: x.trendyolVkn.trim() } : {}) }, kim, simdi));
          if (yol === '/pazaryeri/dikkat-kapat') { dikkatKapat(depo, metin(x.paketId, 'Paket'), metin(x.not, 'Not'), kim, simdi); return gonder(200, { tamam: true }); }
          if (yol === '/pazaryeri/hakedis-cek') {
            if (kim.rol === 'salt-okunur' || kim.rol === 'asistan') throw new DefterHatasi('YETKI', `${kim.rol} ekstre çekemez`);
            const son = pazaryeriAyari(depo).sonFinansCekim;
            const bas = new Date(Math.max(simdi.getTime() - 90 * 86_400_000, son ? Date.parse(son) - 86_400_000 : simdi.getTime() - 45 * 86_400_000));
            return gonder(200, await trendyolFinansCek(depo, await tyIstemci(), bas, simdi, simdi));
          }
          if (yol === '/pazaryeri/odeme') {
            const f = trendyolOdemeKaydet(depo, defter, { odemeNo: Number(metin(String(x.odemeNo ?? ''), 'Ödeme no')), bankaHesabi: metin(x.bankaHesabi, 'Banka hesabı'), tarih: metin(x.tarih, 'Tarih'), bankayaGelen: sayi(x.bankayaGelen, 'Bankaya gelen') }, kim, simdi);
            return gonder(200, { yevmiyeNo: f.yevmiyeNo });
          }
          if (yol === '/pazaryeri/link') return gonder(200, { sonuc: await trendyolLinkBildir(depo, await tyIstemci(), metin(x.paketId, 'Paket'), metin(x.link, 'Fatura bağlantısı'), simdi) });
        }
      }
      if (req.method === 'POST' && yol === '/ebelge/vekalet') {
        const x = await girdi();
        return gonder(200, vekaletVer(depo, x.acik === true, kim, simdi));
      }
      if (req.method === 'GET' && yol === '/ebelge/gece') return gonder(200, a.gece?.durum() ?? { kullanilabilir: false });
      if (req.method === 'POST' && yol === '/ebelge/gece/calistir') {
        if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir' && kim.rol !== 'calisan') throw new DefterHatasi('YETKI', `${kim.rol} e-belge çekemez`);
        if (!a.gece) throw new DefterHatasi('BAGLANTI', 'Bu kurulumda gece işleri yok');
        await girdi();
        return gonder(200, await a.gece.simdiCalistir());
      }
      if (req.method === 'GET' && yol === '/cari/posta-kutulari') {
        const ent = await entegratorAl?.(depo);
        if (!ent) throw new DefterHatasi('BAGLANTI', 'Açık bir entegratör bağlantısı yok');
        return gonder(200, await postaKutulari(depo, ent, metin(url.searchParams.get('kod'), 'Cari')));
      }
      // Fatura numarası: sıradaki öneri ve elle yazılan numaranın denetimi (form yazdıkça sorar).
      if (req.method === 'GET' && yol === '/fatura/no') {
        const q = url.searchParams;
        return gonder(200, faturaNoDenetle(depo, { tarih: metin(q.get('tarih'), 'Tarih'), ...(q.get('cari') ? { cariKodu: q.get('cari')! } : {}), ...(q.get('no') ? { no: q.get('no')! } : {}) }));
      }
      // Kesilen satış faturası entegratöre ancak kişi "Gönder" deyince gider (kullanıcı kararı 24 Ara: otomatik gönderim yok).
      if (req.method === 'POST' && yol === '/ebelge/gonder') {
        const x = await girdi();
        const ent = await entegratorAl?.(depo);
        if (!ent) throw new DefterHatasi('BAGLANTI', 'e-Fatura bağlantısı kurulmamış: Ayarlar > e-Belge bölümünden entegratörü bağlayın');
        const k = await ebelgeGonder(depo, ent, metin(x.no, 'Fatura'), kim, simdi);
        return gonder(200, { no: k.faturaNo, durum: k.durum, gecmis: k.gecmis });
      }
      if (req.method === 'POST' && yol === '/asistan') {
        const { soru } = await girdi();
        if (typeof soru !== 'string' || !soru.trim()) throw new DefterHatasi('SORU', 'Soru boş');
        return gonder(200, await asistanaSor(depo, soru, { kim, bugun: g, ...(a.yapayZeka ? { istemci: a.yapayZeka } : {}) }));
      }

      // ── Kayıt yazan uç noktalar: tekrar korumalı ──
      if (req.method === 'POST') {
        const istek = String(req.headers['x-denk-istek'] ?? '');
        if (!/^[A-Za-z0-9_-]{16,64}$/.test(istek)) return gonder(400, { hata: 'İstek kimliği (x-denk-istek) eksik', kod: 'ISTEK' });
        const b = await girdi(); // gövde önce okunur: kontrol ile kayıt arasında bekleme olmasın (eşzamanlı aynı istek)
        const onceki = depo.kart<{ yol: string; kim: string; kod: number; sonuc: string }>('motor-istek', istek);
        if (onceki) {
          if (onceki.yol !== yol || onceki.kim !== kim.id) return gonder(409, { hata: 'İstek kimliği başka bir işlemde kullanılmış', kod: 'ISTEK' });
          res.writeHead(onceki.kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-denk-tekrar': '1', ...cors });
          return res.end(onceki.sonuc);
        }
        const yaz = (): unknown => {
          if (yol === '/cari') return cariAc(depo, b as unknown as CariGirdisi, kim, simdi);
          if (yol === '/cari/posta-kutusu') return postaKutusuSec(depo, metin(b.kod, 'Cari'), metin(b.etiket, 'Posta kutusu'), kim, b.tur === 'e-irsaliye' ? 'e-irsaliye' : 'e-fatura');
          if (yol === '/fatura/satis') return satisFaturasiKes(depo, defter, { cariKodu: metin(b.cariKodu, 'Müşteri'), tarih: metin(b.tarih, 'Tarih'), kalemler: kalemler(b.kalemler), ...(typeof b.teslimTarihi === 'string' ? { teslimTarihi: b.teslimTarihi } : {}), ...(typeof b.vadeTarihi === 'string' ? { vadeTarihi: b.vadeTarihi } : {}), ...(typeof b.not === 'string' ? { not: b.not } : {}), ...(typeof b.no === 'string' && b.no.trim() ? { no: b.no.trim() } : {}), ...faturaEkleri(b) }, kim, simdi);
          if (yol === '/fatura/alis') { const r = alisFaturasiKaydet(depo, defter, { cariKodu: metin(b.cariKodu, 'Tedarikçi'), no: metin(b.no, 'Fatura numarası'), tarih: metin(b.tarih, 'Tarih'), kalemler: kalemler(b.kalemler), ...(typeof b.vadeTarihi === 'string' ? { vadeTarihi: b.vadeTarihi } : {}), ...(typeof b.not === 'string' && b.not ? { not: b.not } : {}), ...faturaEkleri(b) }, kim, simdi); return { ...r, anahtar: alisAnahtari(r.fatura) }; }
          if (yol === '/fatura/plan') return planEkle(depo, { ad: metin(b.ad, 'Plan adı'), cariKodu: metin(b.cariKodu, 'Müşteri'), kalemler: kalemler(b.kalemler), siklik: metin(b.siklik, 'Sıklık') as Siklik, baslangic: metin(b.baslangic, 'Başlangıç'), ...(typeof b.bitis === 'string' && b.bitis ? { bitis: b.bitis } : {}), ...(typeof b.vadeGun === 'number' ? { vadeGun: b.vadeGun } : {}), ...(typeof b.not === 'string' && b.not ? { not: b.not } : {}), otomatik: b.otomatik === true }, kim, simdi);
          if (yol === '/fatura/plan/durum') return planDurumu(depo, metin(b.kod, 'Plan'), b.aktif === true, kim, simdi);
          if (yol === '/fatura/plan/kes') return planliKes(depo, defter, metin(b.kod, 'Plan'), bugun(), kim, simdi);
          if (yol === '/fatura/iptal') return faturaIptalEt(depo, defter, metin(b.no, 'Fatura'), metin(b.tarih, 'Tarih'), metin(b.gerekce, 'Gerekçe'), kim, simdi);
          if (yol === '/mcp/ac') return mcpAc(depo, kim, b.kvkkOnayi === true, simdi);
          if (yol === '/mcp/kapat') { mcpKapat(depo, kim, simdi); return { tamam: true }; }
          if (yol === '/hesap-plani/alt') return altHesapAc(depo, { ust: metin(b.ust, 'Üst hesap'), ad: metin(b.ad, 'Alt hesap adı'), ...(typeof b.kod === 'string' && b.kod.trim() ? { kod: b.kod } : {}), ...(typeof b.aciklama === 'string' ? { aciklama: b.aciklama } : {}) }, kim, simdi);
          if (yol === '/hesap-plani/alt/durum') return altHesapDurumu(depo, metin(b.kod, 'Alt hesap'), b.pasif === true, kim);
          if (yol === '/stok/guncelle') return stokKartiGuncelle(depo, metin(b.kod, 'Stok'), stokEkAlanlari(b, true), kim);
          if (yol === '/stok/fatura-adi') return faturaAdiEkle(depo, metin(b.kod, 'Stok'), metin(b.ad, 'Faturadaki ad'), typeof b.cariKodu === 'string' && b.cariKodu ? b.cariKodu : undefined, kim);
          if (yol === '/stok/ic-barkod') return { barkod: icBarkodUret(depo) };
          if (yol === '/stok') return stokKartiAc(depo, { ad: metin(b.ad, 'Stok adı'), birim: metin(b.birim, 'Birim'), kdvOrani: sayi(b.kdvOrani, 'KDV oranı'),
            ...(typeof b.kod === 'string' && b.kod.trim() ? { kod: b.kod.trim() } : {}), ...(typeof b.stokHesabi === 'string' ? { stokHesabi: b.stokHesabi } : {}),
            ...(typeof b.barkod === 'string' && b.barkod.trim() ? { barkod: b.barkod.trim() } : {}), ...(typeof b.kritikSeviye === 'string' && b.kritikSeviye.trim() ? { kritikSeviye: miktarOku(b.kritikSeviye) } : {}),
            ...(b.satisFiyati !== undefined && b.satisFiyati !== '' ? { satisFiyati: sayi(b.satisFiyati, 'Satış fiyatı') } : {}), ...(b.takip === 'seri' || b.takip === 'lot' ? { takip: b.takip } : {}), ...stokEkAlanlari(b, false) }, kim);
          if (yol === '/personel') { const p = personelEkle(depo, { ad: metin(b.ad, 'Ad soyad'), tckn: metin(b.tckn, 'T.C. kimlik no'), giris: metin(b.giris, 'İşe giriş'), brut: sayi(b.brut, 'Brüt ücret'), ...(b.imalat === true ? { imalat: true } : {}), ...(b.engelli === true ? { engelli: true } : {}), ...personelSgkAlanlari(b) }, kim); return { ...p, tckn: tcknMaske(p.tckn) }; }
          if (yol === '/personel/sgk') return { ...sgkBildirimiIsaretle(depo, metin(b.kod, 'Personel'), b.tur === 'cikis' ? 'cikis' : 'giris', metin(b.tarih, 'Tarih'), kim), tckn: '***' };
          if (yol === '/tebligat') return tebligatKaydet(depo, { tur: metin(b.tur, 'Tebligat türü') as TebligatTuru, kutuTarihi: metin(b.kutuTarihi, 'Tarih'), kurum: metin(b.kurum, 'Kurum'), konu: metin(b.konu, 'Konu'), ...(b.elden === true ? { elden: true } : {}), ...(b.tutar !== undefined && b.tutar !== '' ? { tutar: sayi(b.tutar, 'Tutar') } : {}), ...(typeof b.yaziSuresi === 'number' ? { yaziSuresi: b.yaziSuresi } : {}) }, kim);
          if (yol === '/tebligat/kapat') return tebligatKapat(depo, metin(b.no, 'Tebligat'), metin(b.sonuc, 'Sonuç'));
          if (yol === '/kur-farki/hesapla' || yol === '/kur-farki/kes') {
            const kg = { fatura: metin(b.fatura, 'Fatura'), tarih: metin(b.tarih, 'Tarih'), dovizTutar: sayi(b.dovizTutar, 'Döviz tutarı'), ...(typeof b.kur === 'string' && b.kur ? { kur: b.kur } : {}), ...(b.tlTutar !== undefined && b.tlTutar !== '' ? { tlTutar: sayi(b.tlTutar, 'TL tutar') } : {}) };
            return yol === '/kur-farki/hesapla' ? kurFarkiHesapla(depo, kg) : kurFarkiFaturasiKes(depo, defter, kg, kim, simdi);
          }
          if (yol === '/adat/hesapla' || yol === '/adat/fatura') {
            const adat = adatHesapla(depo, { bas: metin(b.bas, 'Başlangıç'), bit: metin(b.bit, 'Bitiş'), yillikOran: metin(b.yillikOran, 'Yıllık faiz oranı') });
            return yol === '/adat/hesapla' ? adat : adatFaturasiKes(depo, defter, { cariKodu: metin(b.cariKodu, 'Ortak'), tarih: metin(b.tarih, 'Fatura tarihi'), adat }, kim, simdi);
          }
          if (yol === '/personel/guncelle') { const p = personelGuncelle(depo, metin(b.kod, 'Personel'), personelSgkAlanlari(b), kim); return { ...p, tckn: tcknMaske(p.tckn) }; }
          // İzin, avans ve çıkış tazminatı (kullanıcı 24 Ara: motorda var, ekranda yoktu)
          if (yol === '/izin') return izinKaydet(depo, { personel: metin(b.personel, 'Personel'), tur: metin(b.tur, 'İzin türü') as IzinTuru, baslangic: metin(b.baslangic, 'Başlangıç'), bitis: metin(b.bitis, 'Bitiş'), ...(typeof b.aciklama === 'string' && b.aciklama.trim() ? { aciklama: b.aciklama.trim() } : {}) }, kim);
          if (yol === '/izin/sil') { izinSil(depo, Number(b.no), kim); return { tamam: true }; }
          if (yol === '/avans') { const r = avansVer(depo, defter, { personel: metin(b.personel, 'Personel'), tarih: metin(b.tarih, 'Tarih'), tutar: sayi(b.tutar, 'Avans tutarı'), odemeHesabi: metin(b.odemeHesabi, 'Ödeme hesabı'), ...(typeof b.aciklama === 'string' && b.aciklama.trim() ? { aciklama: b.aciklama.trim() } : {}) }, kim); return { no: r.avans.no, yevmiyeNo: r.fis.yevmiyeNo }; }
          if (yol === '/tazminat') {
            const p = personeller(depo).find(x => x.kod === metin(b.kod, 'Personel'));
            if (!p?.cikis) throw new DefterHatasi('CIKIS', 'Önce işten çıkışı kaydedin');
            const r = tazminatKaydet(depo, defter, p, { ...tazminatGirdisi(b), tarih: metin(b.tarih ?? p.cikis, 'Tarih') }, kim);
            return { ...r.sonuc, yevmiyeNo: r.fis?.yevmiyeNo };
          }
          if (yol === '/personel/cikis') { const p = personelCikis(depo, metin(b.kod, 'Personel'), metin(b.tarih ?? b.cikis, 'Çıkış tarihi'), metin(b.neden, 'Ayrılış nedeni'), kim); return { ...p, tckn: tcknMaske(p.tckn), sonGun: sgkSonGun(p, 'cikis') }; }
          if (yol === '/bordro') { const r = bordroKaydet(depo, defter, metin(b.donem, 'Dönem'), kim, bordroEkleri(b.ekler)); return { donem: r.bordro.donem, yevmiyeNo: r.fis.yevmiyeNo, kisi: r.bordro.satirlar.length }; }
          if (yol === '/depo') return depoAc(depo, { kod: metin(b.kod, 'Depo kodu'), ad: metin(b.ad, 'Depo adı'), ...(typeof b.adres === 'string' ? { adres: b.adres } : {}) }, kim);
          if (yol === '/depo/transfer') return depoTransferi(depo, { stokKodu: metin(b.stokKodu, 'Stok'), tarih: metin(b.tarih, 'Tarih'), kaynak: metin(b.kaynak, 'Kaynak depo'), hedef: metin(b.hedef, 'Hedef depo'), miktar: miktarOku(metin(b.miktar, 'Miktar')), belge: metin(b.belge, 'Belge') }, kim);
          if (yol === '/masraf-merkezi') return merkezAc(depo, { kod: metin(b.kod, 'Merkez kodu'), ad: metin(b.ad, 'Merkez adı'), ...(typeof b.ust === 'string' ? { ust: b.ust } : {}) }, kim);
          if (yol === '/masraf-merkezi/etiket') { satirEtiketle(depo, Number(b.yevmiyeNo), Number(b.sira), Array.isArray(b.paylar) ? (b.paylar as { merkez: string; pay: number }[]).map(p => ({ merkez: String(p.merkez), pay: Number(p.pay) })) : [], kim, simdi); return { tamam: true }; }
          if (yol === '/belge/onayla') return belgeOnayla(depo, defter, metin(b.id, 'Belge'), (b.girdi ?? {}) as Parameters<typeof belgeOnayla>[3], kim, simdi);
          if (yol === '/firma') return firmaKaydet(depo, firmaGirdisi(b, firmaOku(depo)), kim, simdi);
          if (yol === '/kasa-banka/hesap') return nakitHesapAc(depo, { tur: b.tur === 'banka' ? 'banka' : 'kasa', ad: metin(b.ad, 'Hesap adı'), ...(typeof b.paraBirimi === 'string' && b.paraBirimi ? { paraBirimi: b.paraBirimi } : {}), ...(typeof b.iban === 'string' && b.iban.trim() ? { iban: b.iban } : {}), ...(typeof b.banka === 'string' && b.banka.trim() ? { banka: b.banka.trim() } : {}), ...(typeof b.sube === 'string' && b.sube.trim() ? { sube: b.sube.trim() } : {}) }, kim, simdi);
          if (yol === '/kasa-banka/hareket') { const h = nakitHesapOku(depo, metin(b.hesapKodu, 'Hesap')); if (h && h.paraBirimi !== 'TRY') throw new DefterHatasi('DOVIZ', 'Döviz hesabı hareketi bu ekrandan girilmez; banka ekstresinden kurla onaylayın');
            const f = nakitHareketiKaydet(depo, defter, { hesapKodu: metin(b.hesapKodu, 'Hesap'), tarih: metin(b.tarih, 'Tarih'), yon: b.yon === 'cikis' ? 'cikis' : 'giris', karsiHesap: metin(b.karsiHesap, 'Karşı hesap'), tutar: sayi(b.tutar, 'Tutar'), aciklama: metin(b.aciklama, 'Açıklama') }, kim); return { yevmiyeNo: f.yevmiyeNo, belge: f.kaynakBelge }; }
          if (yol === '/kasa-banka/virman') { const f = virmanYap(depo, defter, { cikisHesabi: metin(b.cikisHesabi, 'Çıkan hesap'), girisHesabi: metin(b.girisHesabi, 'Giren hesap'), tarih: metin(b.tarih, 'Tarih'), aciklama: typeof b.aciklama === 'string' && b.aciklama.trim() ? b.aciklama.trim() : 'Virman', cikisTutari: sayi(b.tutar, 'Tutar') }, kim); return { yevmiyeNo: f.yevmiyeNo }; }
          if (yol === '/banka/hareket/onayla') { const f = hareketOnayla(depo, defter, metin(b.id, 'Hareket'), { karsiHesap: metin(b.karsiHesap, 'Karşı hesap') }, kim); return { yevmiyeNo: f.yevmiyeNo }; }
          if (yol === '/kasa-banka/geri-al') { const r = nakitFisiGeriAl(depo, defter, Number(b.yevmiyeNo), metin(b.tarih, 'Tarih'), metin(b.gerekce, 'Gerekçe'), kim); return { tur: r.tur, ...(r.fis ? { tersNo: r.fis.yevmiyeNo } : {}) }; }
          if (yol === '/banka/hareket/geri-al') { const f = hareketGeriAl(depo, defter, metin(b.id, 'Hareket'), metin(b.tarih, 'Tarih'), metin(b.gerekce, 'Gerekçe'), kim); return { tamam: true, ...(f ? { tersNo: f.yevmiyeNo } : {}) }; }
          if (yol === '/banka/hareket/yok-say') { hareketYokSay(depo, metin(b.id, 'Hareket'), metin(b.gerekce, 'Gerekçe'), kim, simdi); return { tamam: true }; }
          if (yol === '/banka/hareket/toplu') return topluOnayla(depo, defter, Array.isArray(b.idler) ? b.idler.map(String) : [], kim);
          if (yol.startsWith('/ofis/')) {
            if (!ofisB) throw new DefterHatasi('OFIS', 'Ofis kipi kapalı');
            const o = ofisB.depo;
            if (yol === '/ofis/mukellef') { const vkn = metin(b.vkn, 'Vergi numarası').replace(/\s/g, ''); return mukellefEkle(o, { vkn, unvan: metin(b.unvan, 'Unvan'), dosya: typeof b.dosya === 'string' && b.dosya.trim() ? b.dosya.trim() : `${vkn}.denk` }, kim, simdi); }
            if (yol === '/ofis/ice-al') return mukellefleriIceAl(o, metin(b.metin, 'Dosya'), kim);
            if (yol === '/ofis/calisan') { const rol = b.rol === 'mali-musavir' ? 'mali-musavir' : 'musavir-calisani'; const c = { id: metin(b.id, 'Kullanıcı adı'), ad: metin(b.ad, 'Ad'), rol } as const; calisanEkle(o, c, kim); return c; }
            if (yol === '/ofis/ata') { calisanAta(o, metin(b.vkn, 'Mükellef'), metin(b.calisan, 'Çalışan'), kim); return { tamam: true }; }
            if (yol === '/ofis/pasifle') {
              const vkn = metin(b.vkn, 'Mükellef');
              mukellefPasifle(o, vkn, kim, metin(b.not, 'Neden'));
              ofisB.birakildi?.(vkn);
              for (const [t, v] of aktifMukellef) if (v === vkn) aktifMukellef.delete(t);
              return { tamam: true };
            }
            if (yol === '/ofis/gec') {
              // Mükellefin defterine geç (vkn) ya da ofise dön (null). Geçmeden önce defter açılıp firması doğrulanır.
              if (b.vkn === null || b.vkn === undefined || b.vkn === '') { aktifMukellef.delete(oturumAnahtari); return { mukellef: null }; }
              const m = gorulebilirMukellefler(o, kim).find(x => x.vkn === String(b.vkn));
              if (!m) throw new DefterHatasi('YETKI', 'Bu mükellef size atanmamış ya da listede yok');
              mukellefDefteri(ofisB, m);
              aktifMukellef.set(oturumAnahtari, m.vkn);
              o.denetimEkle({ zaman: simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'mükellef defterine geçiş', ayrinti: m.vkn });
              return { mukellef: { vkn: m.vkn, unvan: m.unvan } };
            }
          }
          if (yol === '/talep') { const tur = metin(b.tur, 'Talep türü') as TalepTuru; if (!TALEP_TURLERI.has(tur)) throw new DefterHatasi('GIRDI', 'Talep türü geçersiz');
            return talepAc(depo, { tur, baslik: metin(b.baslik, 'Başlık'), ayrinti: typeof b.ayrinti === 'string' ? b.ayrinti : '', ...(typeof b.donem === 'string' && b.donem ? { donem: b.donem } : {}), ...(typeof b.sonTarih === 'string' && b.sonTarih ? { sonTarih: b.sonTarih } : {}) }, kim, simdi); }
          if (yol === '/talep/yanit') return talepYanitla(depo, Number(b.no), metin(b.metin, 'Yanıt'), Array.isArray(b.belgeler) ? b.belgeler.map(String) : [], kim, simdi);
          if (yol === '/talep/kapat') { talepKapat(depo, Number(b.no), kim); return { tamam: true }; }
          if (yol === '/mesaj') return mesajGonder(depo, metin(b.metin, 'Mesaj'), kim, simdi);
          if (yol === '/mesaj/okundu') { mesajlariOku(depo, kim); return { tamam: true }; }
          if (yol === '/aktarim/isaretle') {
            // Yalnız önizlenen (dosyaya giren) fişler işaretlenir; sonradan eklenenler bir sonraki aktarımda gelir.
            const bas = metin(b.bas, 'Başlangıç'), bit = metin(b.bit, 'Bitiş');
            if (!/^\d{4}-\d{2}-\d{2}$/.test(bas) || !/^\d{4}-\d{2}-\d{2}$/.test(bit) || bas > bit) throw new DefterHatasi('TARIH', 'Başlangıç ve bitiş tarihi YYYY-AA-GG olmalı');
            if (!Array.isArray(b.nolar) || !b.nolar.every(n => Number.isSafeInteger(n) && (n as number) > 0)) throw new DefterHatasi('GIRDI', 'Aktarılan fişlerin listesi eksik; önizlemeyi yeniden hazırlayın');
            const p = secilenleriIsaretle(depo, hedefOku(b.hedef), b.nolar as number[], bas, bit, kim, simdi); return { hedef: p.hedef, fisler: p.fisler.length };
          }
          if (yol === '/kullanici') return hesapOzeti(kullaniciEkle(depo, { ad: metin(b.ad, 'Ad'), rol: metin(b.rol, 'Rol') as never, parola: metin(b.parola, 'Parola'), ...(typeof b.eposta === 'string' ? { eposta: b.eposta } : {}) }, kim, simdi));
          if (yol === '/kullanici/guncelle') return hesapOzeti(hesapGuncelle(depo, metin(b.id, 'Kullanıcı'), { ...(typeof b.rol === 'string' ? { rol: b.rol as never } : {}), ...(typeof b.aktif === 'boolean' ? { aktif: b.aktif } : {}) }, kim, simdi));
          return undefined;
        };
        let kod = 200, sonuc: unknown;
        try {
          // Belge okuma (OCR) ve ekstre okuma (PDF) zaman alır ve eşzamansızdır; diğer kayıtlar eşzamanlı yaz() içinde.
          sonuc = yol === '/belge/yukle'
            ? await belgeYukle(depo, { dosyaAdi: metin(b.dosyaAdi, 'Dosya adı'), veri: Buffer.from(metin(b.veri, 'Dosya'), 'base64') }, kim, simdi)
            : yol === '/banka/ekstre-dosyasi'
              ? await ekstreDosyasiYukle(depo, metin(b.hesapKodu, 'Banka hesabı'), Buffer.from(metin(b.veri, 'Dosya'), 'base64'), metin(b.dosyaAdi, 'Dosya adı'), kim, simdi)
              : yaz();
          if (sonuc === undefined) return gonder(404, { hata: 'Uç nokta yok' });
        } catch (e) {
          if (!(e instanceof DefterHatasi)) throw e;
          kod = e.kod === 'YETKI' ? 403 : 400; sonuc = { hata: e.message, kod: e.kod };
        }
        const metni = json(sonuc);
        // Bir kez gösterilen sırlar (MCP anahtarı vb.) tekrar koruması kaydına yazılmaz; tekrarda yalnız "gösterildi" döner.
        const kayit = kod === 200 && GIZLI_YANIT_YOLLARI.has(yol) ? json({ hata: 'Bu yanıt bir kez gösterildi', kod: 'TEKRAR' }) : metni;
        depo.kartYaz('motor-istek', istek, { yol, kim: kim.id, kod, sonuc: kayit, zaman: simdi.toISOString() });
        if (kod === 200) { if (mukellef) ofisB?.degisti?.(mukellef.vkn); else a.bulut?.degisti(); }
        res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors });
        return res.end(metni);
      }
      return gonder(404, { hata: 'Uç nokta yok' });
    } catch (e) {
      if (e instanceof DefterHatasi && e.kod === 'BULUT' && 'durum' in e && (e as { gecici?: boolean }).gecici) return gonder(503, { hata: e.message, kod: e.kod });
      if (e instanceof DefterHatasi) return gonder(e.kod === 'YETKI' ? 403 : e.kod === 'GIRIS' || e.kod === 'KILITLI' || e.kod === 'KURTARMA' ? 401 : 400, { hata: e.message, kod: e.kod });
      if (e instanceof SyntaxError) return gonder(400, { hata: 'Geçersiz JSON' });
      return gonder(500, { hata: 'Beklenmeyen hata' });
    }

    function oturumAc(k: Kullanici): string {
      const t = randomBytes(24).toString('base64url');
      oturumlar.set(t, { kim: k, son: saat().getTime() });
      return t;
    }
    function oturumOku(depo: TamDepo): Kullanici | undefined {
      if (req.headers['x-denk-mcp']) return MCP_KULLANICISI; // anahtar yukarıda doğrulandı
      if (a.kullanici) return a.kullanici;
      const t = String(req.headers['x-denk-oturum'] ?? '');
      const o = oturumlar.get(t);
      if (!o) return undefined;
      const n = saat().getTime();
      if (n - o.son > OTURUM_SURESI) { oturumlar.delete(t); aktifMukellef.delete(t); return undefined; }
      // Pasif yapılan ya da rolü değişen kullanıcı hemen etkilenir.
      const h = hesaplar(depo).find(x => x.id === o.kim.id);
      if (!h || !h.aktif) { oturumlar.delete(t); aktifMukellef.delete(t); return undefined; }
      o.son = n; o.kim = { id: h.id, ad: h.ad, rol: h.rol };
      return o.kim;
    }

    async function statik(yol: string) {
      if (!a.arayuzKlasoru) return gonder(404, { hata: 'Uç nokta yok' });
      const kok = normalize(a.arayuzKlasoru + sep);
      // Bozuk yüzde kodlaması (ör. /%E0) URIError atar; sunucuyu düşürmesin, 400 dönsün.
      let cozulmus: string;
      try { cozulmus = decodeURIComponent(yol); } catch { return gonder(400, { hata: 'Geçersiz adres' }); }
      const dosya = normalize(join(kok, yol === '/' ? 'index.html' : cozulmus));
      if (!dosya.startsWith(kok)) return gonder(403, { hata: 'İzin yok' });
      try {
        let icerik: Buffer | string = await readFile(dosya);
        // Geliştirme kipinde oturum bilgisi sayfaya gömülür; Tauri'de aynı bilgi pencereye komutla verilir.
        if (dosya.endsWith('index.html')) icerik = icerik.toString('utf8').replace('<!--DENK_OTURUM-->', `<script>window.__DENK__=${JSON.stringify({ adres: '', belirtec })}</script>`);
        res.writeHead(200, { 'content-type': TURLER[extname(dosya)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        res.end(icerik);
      } catch { gonder(404, { hata: 'Dosya yok' }); }
    }
  });
  return new Promise((ok, red) => {
    s.once('error', red);
    s.listen(a.port ?? 0, '127.0.0.1', () => {
      const ad = s.address(), port = typeof ad === 'object' && ad ? ad.port : 0;
      if (a.mcpDosyasi) try { writeFileSync(a.mcpDosyasi, JSON.stringify({ port }), { mode: 0o600 }); } catch { /* MCP köprüsü çalışmaz, motor çalışır */ }
      ok({ sunucu: s, port, belirtec });
    });
  });
}
