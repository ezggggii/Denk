/**
 * Yürürlük tarihli kural tablosu. Hiçbir oran veya sınır koda gömülmez;
 * bir kural her zaman "hangi tarihte geçerliydi?" sorusuyla okunur.
 */
export interface Kural<T> {
  /** ISO tarih, bu günden itibaren geçerli (dahil). */
  baslangic: string;
  /** ISO tarih, bu güne kadar geçerli (dahil). Yoksa hâlâ geçerli. */
  bitis?: string;
  deger: T;
  /** Resmî kaynak: Resmî Gazete, karar no, tebliğ. */
  kaynak: string;
  /** Bilgi katmanındaki mevzuat kimliği (src/bilgi/mevzuat.ts). */
  mevzuat?: string;
  /** Resmî metinle karşılaştırılıp danışman SMMM tarafından onaylandı mı? */
  dogrulandi: boolean;
}

export class KuralTablosu<T> {
  readonly ad: string;
  private readonly kurallar: Kural<T>[];

  /** Tablodaki tüm kurallar (bilgi katmanı ve testler için). */
  tumu(): readonly Kural<T>[] { return this.kurallar; }

  constructor(ad: string, kurallar: Kural<T>[]) {
    this.ad = ad;
    this.kurallar = [...kurallar].sort((a, b) => a.baslangic.localeCompare(b.baslangic));
    for (let i = 1; i < this.kurallar.length; i++) {
      const once = this.kurallar[i - 1], simdi = this.kurallar[i];
      if (!once.bitis || once.bitis >= simdi.baslangic) {
        throw new Error(`${ad}: ${once.baslangic} ve ${simdi.baslangic} kuralları çakışıyor`);
      }
    }
  }

  /** Verilen tarihte geçerli kuralı döndürür; yoksa hata verir (sessizce varsayılan kullanılmaz). */
  gecerli(tarih: string): Kural<T> {
    const k = this.kurallar.find(r => r.baslangic <= tarih && (!r.bitis || tarih <= r.bitis));
    if (!k) throw new Error(`${this.ad}: ${tarih} için geçerli kural yok`);
    return k;
  }
}

/**
 * Genel KDV oranları (yüzde).
 * DURUM: Bilgi amaçlı derlendi, resmî karar metniyle doğrulanacak (araştırma kuyruğu madde 1).
 */
export const KDV_ORANLARI = new KuralTablosu<readonly bigint[]>('KDV oranları', [
  { baslangic: '2023-07-10', deger: [1n, 10n, 20n], kaynak: 'Cumhurbaşkanı Kararı (doğrulanacak)', mevzuat: 'KDVK-28', dogrulandi: false },
]);

/**
 * VUK had ve tutarları (kuruş).
 * Kaynak: VUK Genel Tebliği Sıra No 588 (RG 31.12.2025); ikincil kaynaktan okundu, resmî metinle doğrulanacak.
 */
export const VUK_TUTARLARI = new KuralTablosu<{ faturaSiniri: bigint; dogrudanGiderSiniri: bigint; supheliAlacakSiniri: bigint }>('VUK tutarları', [
  { baslangic: '2026-01-01', bitis: '2026-12-31', deger: { faturaSiniri: 1_200_000n, dogrudanGiderSiniri: 1_200_000n, supheliAlacakSiniri: 2_500_000n }, kaynak: 'VUK GT 588 (PwC ve muhasebetr üzerinden)', mevzuat: 'VUK-GT-588', dogrulandi: false },
]);

/** Verilen tarihte KDV oranının geçerli olup olmadığını kontrol eder. */
export function kdvOraniGecerliMi(tarih: string, oran: bigint): boolean {
  return oran === 0n || KDV_ORANLARI.gecerli(tarih).deger.includes(oran);
}

// ───────────────────────────────────────────────────────────────────────────
// Muhasebe Altyapı Rehberi "Yasal çerçeve" bölümünden gelen kurallar.
// Tablolar 2026 başından itibaren tanımlı; daha eski tarihli kayıt için önce o yılın değerleri yüklenmeli
// (geçerli kural yoksa tablo hata verir, sessizce bugünkü değeri kullanmaz).
// Hepsi ikincil kaynaktan; resmî metinle ve SMMM ile teyit edilene kadar dogrulandi: false.
// ───────────────────────────────────────────────────────────────────────────

const Y2026 = '2026-01-01';

/** Fatura düzenleme süresi (gün). Sayma yöntemi tartışmalı (araştırma kuyruğu madde 3). */
export const FATURA_SURESI = new KuralTablosu<{ gun: number; uyariGunu: number }>('Fatura düzenleme süresi', [
  { baslangic: Y2026, deger: { gun: 7, uyariGunu: 5 }, kaynak: 'VUK 231/5 (alomaliye 08.01.2026)', mevzuat: 'VUK-231-5', dogrulandi: false },
]);

/**
 * VUK 177 bilanço esası sınırları (kuruş). 177/1: yıllık alış VEYA yıllık satış (alım-satım, imalat); 177/2: gayrisafi iş
 * hasılatı (hizmet); 177/3: karma faaliyette iş hasılatının 5 katı ile yıllık satışın toplamı (karma sınırı alış sınırına eşit).
 * Sınıf değiştirme kuralları (VUK 179-180) firma.ts defterSinifi içinde.
 */
export const BILANCO_SINIRLARI = new KuralTablosu<{ alis: bigint; satis: bigint; hizmet: bigint | null; karma: bigint | null }>('Bilanço esası sınırları', [
  { baslangic: '2025-01-01', bitis: '2025-12-31', deger: { alis: 200_000_000n, satis: 280_000_000n, hizmet: 99_000_000n, karma: 200_000_000n }, kaynak: 'VUK 177, VUK GT 577 (PwC had ve tutarlar tablosu, okundu 2026-12-09)', mevzuat: 'VUK-177', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { alis: 250_000_000n, satis: 350_000_000n, hizmet: 120_000_000n, karma: 250_000_000n }, kaynak: 'VUK 177, VUK GT 588 (RG 31.12.2025/33124 5. mük.; alomaliye tebliğ metni, PwC ve muhasebetr ile tutarlı, okundu 2026-12-09)', mevzuat: 'VUK-177', dogrulandi: false },
]);

/** Saklama süreleri (yıl). Amortismana tabi varlık belgesi: itfadan sonra ayrıca 5 yıl. */
export const SAKLAMA_SURELERI = new KuralTablosu<{ vuk: number; ttk: number; sgk: number; amortismanSonrasi: number }>('Saklama süreleri', [
  { baslangic: Y2026, deger: { vuk: 5, ttk: 10, sgk: 10, amortismanSonrasi: 5 }, kaynak: 'VUK 253, TTK 82, 5510 (TÜRMOB)', mevzuat: 'VUK-253', dogrulandi: false },
]);

/** e-Belge eşikleri (kuruş). Kâğıt fatura istisnası yalnız basit usul ve işletme esası için, 31.12.2026'ya kadar. */
export const EBELGE_ESIKLERI = new KuralTablosu<{ kagitFaturaIstisnasi: bigint | null; eIrsaliyeHasilat: bigint; eIrsaliyeBaslangic: string }>('e-Belge eşikleri', [
  { baslangic: Y2026, bitis: '2026-12-31', deger: { kagitFaturaIstisnasi: 300_000n, eIrsaliyeHasilat: 1_000_000_000n, eIrsaliyeBaslangic: '2026-07-01' }, kaynak: 'VUK GT 509 değişiklikleri (Sovos 2026 takvimi)', mevzuat: 'VUK-GT-509', dogrulandi: false },
  // 01.01.2027'den itibaren tutardan bağımsız e-belge bekleniyor; kesin metin araştırma kuyruğu madde 4.
  { baslangic: '2027-01-01', deger: { kagitFaturaIstisnasi: null, eIrsaliyeHasilat: 1_000_000_000n, eIrsaliyeBaslangic: '2026-07-01' }, kaynak: 'Beklenen düzenleme (Sovos), kesin metin bekleniyor', mevzuat: 'VUK-GT-509', dogrulandi: false },
]);

/** KDV kısmi tevkifat oranları (pay/10). Rehberdeki örnekler; tam tablo KDV GUT I/C-2.1.3'ten yüklenecek (kuyruk madde 2). */
export const TEVKIFAT_ORANLARI = new KuralTablosu<ReadonlyMap<string, number>>('KDV tevkifat oranları', [
  // Düzeltme 2026-12-06: önceki 7/10 ve 3/10 değerleri 2020 tarihli tablodan alınmıştı; 1.3.2021'den beri temizlik 9/10, yapım 4/10.
  // Yapım işlerinde belirlenmiş alıcı dışındaki alıcılar için tevkifat yalnız KDV dahil 5 milyon TL ve üzeri işlerde (kullanıcı seçer).
  { baslangic: Y2026, deger: new Map([['temizlik', 9], ['isgucu', 9], ['yapim', 4]]), kaynak: 'KDV GUT I/C-2.1.3 (vergimerkezi.com.tr 25.11.2026 tablosu: 2025 ve 2026\'da değişmedi), okundu 2026-12-06', mevzuat: 'KDV-GUT', dogrulandi: false },
]);

/** Cezalar (kuruş). 110.000 TL'nin 352 mi 353 mü olduğu araştırma kuyruğu madde 5. */
export const CEZALAR = new KuralTablosu<{ hesapPlaniUyumsuzlugu: bigint }>('Cezalar', [
  { baslangic: Y2026, bitis: '2026-12-31', deger: { hesapPlaniUyumsuzlugu: 11_000_000n }, kaynak: 'VUK 353/6 (muhasebetr)', mevzuat: 'VUK-353', dogrulandi: false },
]);

/** Tüm kural tabloları, adlarıyla. Bilgi katmanı yükümlülükleri bu adlarla tablolara bağlar. */
/** KDVK 29/3: indirim hakkı, vergiyi doğuran olayın olduğu takvim yılını izleyen yılın sonuna kadar kullanılabilir. */
export const KDV_INDIRIM_SURESI = new KuralTablosu<{ izleyenYil: number }>('KDV indirim hakkı süresi', [
  { baslangic: Y2026, deger: { izleyenYil: 1 }, kaynak: 'KDVK 29/3 (7104 sayılı Kanunla değişik metin, doğrulanacak)', mevzuat: 'KDVK-29-34', dogrulandi: false },
]);

// ───────────────────────────────────────────────────────────────────────────
// Faz 2-5 kural tabloları. Hepsi ikincil kaynaktan; dogrulandi: false. SMMM ve resmî metin onayıyla açılır.
// Kaynağı belirsiz değer null bırakılır; null değeri kullanan hesap "doğrulanamadı" der, tahmin yürütmez.
// ───────────────────────────────────────────────────────────────────────────

const Y2025 = '2025-01-01';

/** Gelir vergisi stopaj oranları (yüzde), GVK 94. Anahtar: ödeme türü. */
export const STOPAJ_ORANLARI = new KuralTablosu<ReadonlyMap<string, number>>('Stopaj oranları', [
  { baslangic: Y2025, deger: new Map([['serbest-meslek', 20], ['kira-isyeri', 20], ['yillara-yaygin-insaat', 5], ['zirai-urun', 2], ['esnaf-muafiyeti', 2]]),
    kaynak: 'GVK 94 ve 2009/14592 sayılı BKK (güncel hali doğrulanacak)', mevzuat: 'GVK-94', dogrulandi: false },
]);

/**
 * Müstahsil (çiftçi) alımlarında gelir vergisi kesintisi, yüzde (GVK 94/11, 2009/14592 sayılı BKK 1/11).
 * Ürün türüne ve malın ticaret borsasında tescil edilip edilmediğine göre değişir.
 * Kaynak: GİB Zirai Kazançlar Rehberi 2026 (alomaliye.com kopyası, okundu 2026-12-09).
 */
export type MustahsilKalemTuru = 'hayvansal' | 'bitkisel' | 'orman-hizmeti' | 'zirai-hizmet';
export const MUSTAHSIL_STOPAJ = new KuralTablosu<ReadonlyMap<MustahsilKalemTuru, { normal: number; borsa: number | null }>>('Müstahsil stopaj oranları', [
  { baslangic: Y2025, deger: new Map<MustahsilKalemTuru, { normal: number; borsa: number | null }>([
    ['hayvansal', { normal: 2, borsa: 1 }], ['bitkisel', { normal: 4, borsa: 2 }],
    ['orman-hizmeti', { normal: 2, borsa: null }], ['zirai-hizmet', { normal: 4, borsa: null }],
  ]), kaynak: 'GVK 94/11, 2009/14592 sayılı BKK; GİB Zirai Kazançlar Rehberi 2026', mevzuat: 'GVK-94', dogrulandi: false },
]);

/** Gelir vergisi tarifesi (GVK 103). Dilim sınırı kuruş, son dilimde null. Ücret gelirlerinde 3. dilim farklıdır. */
export interface TarifeDilimi { sinir: bigint | null; oran: number }
export const GELIR_VERGISI_TARIFESI = new KuralTablosu<{ ucretDisi: readonly TarifeDilimi[]; ucret: readonly TarifeDilimi[] }>('Gelir vergisi tarifesi', [
  { baslangic: Y2025, bitis: '2025-12-31', deger: {
    ucretDisi: [{ sinir: 15_800_000n, oran: 15 }, { sinir: 33_000_000n, oran: 20 }, { sinir: 80_000_000n, oran: 27 }, { sinir: 430_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
    ucret: [{ sinir: 15_800_000n, oran: 15 }, { sinir: 33_000_000n, oran: 20 }, { sinir: 120_000_000n, oran: 27 }, { sinir: 430_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
  }, kaynak: 'GVK GT 324 (2025 tarifesi)', mevzuat: 'GVK-103', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: {
    ucretDisi: [{ sinir: 19_000_000n, oran: 15 }, { sinir: 40_000_000n, oran: 20 }, { sinir: 100_000_000n, oran: 27 }, { sinir: 530_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
    ucret: [{ sinir: 19_000_000n, oran: 15 }, { sinir: 40_000_000n, oran: 20 }, { sinir: 150_000_000n, oran: 27 }, { sinir: 530_000_000n, oran: 35 }, { sinir: null, oran: 40 }],
  }, kaynak: 'GVK GT 332, RG 31.12.2025/32124 5. mük. (PwC Vergi Bülteni 2026/02, okundu 2026-12-01)', mevzuat: 'GVK-103', dogrulandi: false },
]);

/** Kurumlar vergisi oranı (yüzde), KVK 32. */
export const KURUMLAR_VERGISI_ORANI = new KuralTablosu<{ genel: number }>('Kurumlar vergisi oranı', [
  { baslangic: '2023-01-01', deger: { genel: 25 }, kaynak: 'KVK 32 (7456 sayılı Kanunla %25)', mevzuat: 'KVK', dogrulandi: false },
]);

/**
 * Binek otomobil gider ve amortisman kısıtlaması (GVK 40/5, KVK 11). Tutarlar kuruş.
 * giderOrani: giderlerin indirilebilir kısmı (yüzde); kalan kanunen kabul edilmeyen gider.
 */
export const BINEK_OTO = new KuralTablosu<{ giderOrani: number; aylikKira: bigint; otvKdvGider: bigint; amortismanOtvKdvHaric: bigint; amortismanOtvKdvDahil: bigint }>('Binek otomobil kısıtlaması', [
  { baslangic: Y2025, bitis: '2025-12-31', deger: { giderOrani: 70, aylikKira: 3_700_000n, otvKdvGider: 99_000_000n, amortismanOtvKdvHaric: 110_000_000n, amortismanOtvKdvDahil: 210_000_000n }, kaynak: 'GVK GT 324 (PwC binek oto tablosu)', mevzuat: 'GVK-40', dogrulandi: false },
  { baslangic: Y2026, bitis: '2026-12-31', deger: { giderOrani: 70, aylikKira: 4_600_000n, otvKdvGider: 120_000_000n, amortismanOtvKdvHaric: 138_000_000n, amortismanOtvKdvDahil: 260_000_000n }, kaynak: 'GVK GT 332 (PwC Vergi Bülteni 2026/02, okundu 2026-12-01)', mevzuat: 'GVK-40', dogrulandi: false },
]);

/** Ba-Bs bildirim sınırı (KDV hariç, kuruş), VUK GT 396. */
export const BA_BS_SINIRI = new KuralTablosu<{ sinir: bigint; eBelgelerDahil: boolean | null }>('Ba-Bs sınırı', [
  { baslangic: '2019-01-01', deger: { sinir: 500_000n, eBelgelerDahil: null }, kaynak: 'VUK GT 396 ve değişiklikleri', mevzuat: 'VUK-GT-396', dogrulandi: false },
]);

/**
 * Beyan ve ödeme günleri (VERGI-TAKVIMI). gun: ayın günü; 0 = ayın son günü. ayOfset: dönemi izleyen kaçıncı ay.
 * Son gün resmî tatile denk gelirse izleyen ilk iş gününe kayar (VUK 18).
 */
export interface TakvimKurali { ad: string; donem: 'aylik' | 'ceyrek' | 'yillik'; ayOfset: number; gun: number; kimler: readonly ('bilanco' | 'isletme' | 'serbest-meslek' | 'kurum' | 'gercek-kisi' | 'isveren' | 'e-defter' | 'hepsi')[]; mevzuat: string }
export const VERGI_TAKVIMI_KURALLARI = new KuralTablosu<readonly TakvimKurali[]>('Vergi takvimi kuralları', [
  { baslangic: Y2025, deger: [
    { ad: 'KDV beyannamesi ve ödemesi', donem: 'aylik', ayOfset: 1, gun: 28, kimler: ['hepsi'], mevzuat: 'KDVK' },
    { ad: 'Muhtasar ve prim hizmet beyannamesi', donem: 'aylik', ayOfset: 1, gun: 26, kimler: ['isveren'], mevzuat: 'MUHSGK' },
    { ad: 'Ba-Bs formları', donem: 'aylik', ayOfset: 1, gun: 0, kimler: ['bilanco', 'kurum'], mevzuat: 'VUK-GT-396' },
    { ad: 'Geçici vergi beyannamesi', donem: 'ceyrek', ayOfset: 2, gun: 17, kimler: ['bilanco', 'isletme', 'serbest-meslek', 'kurum'], mevzuat: 'GVK' },
    { ad: 'Yıllık gelir vergisi beyannamesi', donem: 'yillik', ayOfset: 3, gun: 31, kimler: ['gercek-kisi'], mevzuat: 'GVK' },
    { ad: 'Kurumlar vergisi beyannamesi', donem: 'yillik', ayOfset: 4, gun: 30, kimler: ['kurum'], mevzuat: 'KVK' },
    { ad: 'Defter Beyan Sistemi kayıtları', donem: 'aylik', ayOfset: 1, gun: 26, kimler: ['isletme', 'serbest-meslek'], mevzuat: 'DBS' },
  ], kaynak: 'GİB vergi takvimi (ikincil); geçici vergi 4. dönem kaldırıldı (7338), doğrulanacak', mevzuat: 'VERGI-TAKVIMI', dogrulandi: false },
]);

/** Amortisman (VUK 313-321). Faydalı ömür (yıl) GİB listesinden; burada sık kullanılanlar. */
export const AMORTISMAN = new KuralTablosu<{ azalanKatsayi: number; azalanAzamiOran: number; omurler: ReadonlyMap<string, number> }>('Amortisman', [
  { baslangic: Y2025, deger: { azalanKatsayi: 2, azalanAzamiOran: 50, omurler: new Map([
    ['bilgisayar', 4], ['binek-oto', 5], ['kamyonet', 4], ['mobilya', 5], ['buro-makinesi', 5], ['klima', 5], ['mutfak-ekipmani', 5],
    ['telefon', 5], ['yazilim', 3], ['bina', 50], ['ozel-maliyet', 5], ['makine', 10], ['pos-cihazi', 4] ]) },
    kaynak: 'VUK 313-321, VUK GT 333/339/365/389 amortisman listesi (seçilmiş kalemler)', mevzuat: 'VUK-313', dogrulandi: false },
]);

/** Gecikme zammı aylık oranı (yüzde, ondalık metin), 6183 sayılı Kanun 51. madde. */
export const GECIKME_ZAMMI = new KuralTablosu<{ aylik: string }>('Gecikme zammı', [
  { baslangic: '2023-11-14', bitis: '2024-05-20', deger: { aylik: '3.5' }, kaynak: 'CBK 7782 (13.11.2023); PwC Vergi Bülteni 2025/33 üzerinden', mevzuat: 'AATUHK-51', dogrulandi: false },
  { baslangic: '2024-05-21', bitis: '2025-11-12', deger: { aylik: '4.5' }, kaynak: 'CBK 8484 (20.05.2024); PwC Vergi Bülteni 2025/33 üzerinden', mevzuat: 'AATUHK-51', dogrulandi: false },
  { baslangic: '2025-11-13', bitis: '2026-11-26', deger: { aylik: '3.7' }, kaynak: 'CBK 10556 (RG 13.11.2025, 33076); PwC Vergi Bülteni 2025/33 üzerinden', mevzuat: 'AATUHK-51', dogrulandi: false },
  { baslangic: '2026-11-27', deger: { aylik: '3.2' }, kaynak: 'CBK 12028 (RG 27.11.2026, 33443; ayrı yürürlük maddesi yok, yayım günü); hukukcularevi ve Cottgroup üzerinden, okundu 2026-12-06', mevzuat: 'AATUHK-51', dogrulandi: false },
]);

/** Bordro parametreleri (kuruş, yüzde). Asgari ücret ve SGK. */
export const BORDRO = new KuralTablosu<{
  asgariBrut: bigint; sgkIsci: number; issizlikIsci: number; sgkIsveren: number; issizlikIsveren: number;
  hazineIndirimi: number; imalatIndirimi: number; damgaBinde: string; tavanKat: number; yemekGunluk: bigint; yolGunluk: bigint;
}>('Bordro parametreleri', [
  { baslangic: Y2026, bitis: '2026-12-31', deger: { asgariBrut: 3_303_000n, sgkIsci: 14, issizlikIsci: 1, sgkIsveren: 21.75, issizlikIsveren: 2, hazineIndirimi: 2, imalatIndirimi: 5, damgaBinde: '7.59', tavanKat: 9, yemekGunluk: 30_000n, yolGunluk: 15_800n },
    kaynak: 'Asgari Ücret Tespit Komisyonu 2026 kararı (brüt 33.030 TL); 5510 s.K. 81-82; 7566 (tavan 9 kat); 7577 (yemek 300 TL) — Kolay İK 2026 bordro parametreleri, okundu 2026-12-01', mevzuat: 'SGK-5510', dogrulandi: false },
]);

/**
 * Enflasyon düzeltmesi uygulaması (VUK mük. 298). 7571 sayılı Kanunla 2025, 2026 ve 2027 hesap dönemlerinde
 * şartlar oluşsa da yapılmaz (istisnaları araştırma 6).
 */
/** Yurt içi asgari kurumlar vergisi: indirim ve istisnalar düşülmeden önceki kurum kazancı üzerinden (7524 sayılı Kanun, KVK 32/C). */
export interface AsgariKvKurali {
  oran: number;
  /** Asgari matrahtan düşülebilen istisna ve indirimler (kod → ad). Listede olmayan hiçbir istisna düşülmez. */
  dusulebilir: ReadonlyMap<string, string>;
  /** Faaliyete başlanan yıl dahil kaç hesap dönemi kapsam dışı. */
  ilkDonemMuafiyeti: number;
  /** Bu tarihten önce alınmış yatırım teşvik belgesinde 32/A ile alınmayan vergi asgari vergiden indirilir. */
  tesvikBelgesiSonTarih: string;
}
export const ASGARI_KURUMLAR_VERGISI = new KuralTablosu<AsgariKvKurali>('Asgari kurumlar vergisi', [
  { baslangic: Y2025, deger: { oran: 10, ilkDonemMuafiyeti: 3, tesvikBelgesiSonTarih: '2024-08-02', dusulebilir: new Map([
    ['KVK-5/1-a', 'İştirak kazançları'], ['KVK-5/1-ç', 'Emisyon primi kazancı'], ['KVK-5/1-d', 'Yatırım fonu ve ortaklığı portföy kazancı (taşınmaz hariç)'],
    ['KVK-5/1-i', 'Risturn kazancı'], ['KVK-5/1-j', 'Sat-kirala-geri al kazancı'], ['KVK-5/1-k', 'Varlık kiralama kazancı'],
    ['4490-12', 'Türk Uluslararası Gemi Sicili kazancı'], ['3218-GEC', 'Serbest bölge kazancı'], ['4691-GEC2', 'Teknoloji geliştirme bölgesi kazancı'],
    ['5746-3', 'Ar-Ge ve tasarım indirimi'], ['KVK-10/1-g', 'Girişim sermayesi fonu indirimi'], ['KVK-10/1-h', 'Korumalı işyeri indirimi'],
  ]) }, kaynak: '7524 sayılı Kanun ile KVK 32/C; KV Genel Tebliği (Seri No: 23); GİB Yurt İçi Asgari Kurumlar Vergisi Rehberi (Nisan 2026) bölüm 1.2, 2.6, 3.1-3.3 (alomaliye kopyası, okundu 2026-12-09)', mevzuat: 'KVK-32-C', dogrulandi: false },
]);

/** Geçici vergi oranları: gerçek kişilerde tarifenin ilk dilimi (GVK 120), kurumlarda kurumlar vergisi oranı (KVK 32). */
export const GECICI_VERGI = new KuralTablosu<{ gercekKisi: number; kurum: number }>('Geçici vergi oranları', [
  { baslangic: '2023-01-01', deger: { gercekKisi: 15, kurum: 25 }, kaynak: 'GVK 120, KVK 32', mevzuat: 'GVK-120', dogrulandi: false },
]);

export const ENFLASYON_UYGULAMASI = new KuralTablosu<{ uygulanir: boolean }>('Enflasyon düzeltmesi uygulaması', [
  { baslangic: '2024-01-01', bitis: '2024-12-31', deger: { uygulanir: true }, kaynak: 'VUK mük. 298/A; 2024 geçici vergi dönemleri hariç (7491)', mevzuat: 'VUK-MUK-298', dogrulandi: false },
  { baslangic: Y2025, bitis: '2027-12-31', deger: { uygulanir: false }, kaynak: '7571 sayılı Kanun, VUK geçici 37 (RG 25.12.2025); Cumhurbaşkanı 3 döneme kadar uzatabilir', mevzuat: 'VUK-MUK-298', dogrulandi: false },
]);

/**
 * e-Faturada satıcının NACE (faaliyet) koduna göre KDV oranı kontrolü.
 * GİB 16.03.2026 duyurusuyla 01.04.2026'da başlayacaktı; 27.03.2026 duyurusuyla "ikinci bir duyuruya kadar" ertelendi
 * (Narcon sirküler 2026/24 üzerinden okundu). GİB resmî bir NACE → oran tablosu yayımlamadı; oranı mal ve hizmet listeleri
 * (2007/13033 s. BKK ekli I ve II sayılı listeler) belirler. Bu yüzden eşleşme listesi boş başlar: mali müşavir ya da GİB
 * listesi geldikçe doldurulur, uydurma eşleşme konmaz. Kontrol hiçbir zaman faturayı engellemez, kesmeden önce uyarır.
 */
export const NACE_KDV_KONTROLU = new KuralTablosu<{ yururlukte: boolean; eslesmeler: readonly { nace: string; oranlar: readonly bigint[] }[] }>('NACE KDV oranı kontrolü', [
  { baslangic: Y2026, deger: { yururlukte: false, eslesmeler: [] }, kaynak: 'GİB e-Belge duyuruları 16.03.2026 ve 27.03.2026 (erteleme; Narcon 2026/24 üzerinden)', mevzuat: 'NACE-KDV', dogrulandi: false },
]);

export const KURAL_TABLOLARI = {
  KDV_INDIRIM_SURESI, KDV_ORANLARI, VUK_TUTARLARI, FATURA_SURESI, BILANCO_SINIRLARI, SAKLAMA_SURELERI, EBELGE_ESIKLERI, TEVKIFAT_ORANLARI, CEZALAR,
  STOPAJ_ORANLARI, MUSTAHSIL_STOPAJ, GELIR_VERGISI_TARIFESI, KURUMLAR_VERGISI_ORANI, BINEK_OTO, BA_BS_SINIRI, VERGI_TAKVIMI_KURALLARI, AMORTISMAN, GECIKME_ZAMMI, BORDRO, ENFLASYON_UYGULAMASI,
  ASGARI_KURUMLAR_VERGISI, GECICI_VERGI, NACE_KDV_KONTROLU,
} as const;
export type KuralTablosuAdi = keyof typeof KURAL_TABLOLARI;
