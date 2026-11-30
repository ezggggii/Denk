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

/** Bilanço esasına geçiş sınırları (kuruş): yıllık alış veya yıllık satış. */
/**
 * VUK 177: alış/satış sınırı (alım-satım ve imalat), gayrisafi iş hasılatı sınırı (hizmet).
 * Karma faaliyette hizmet hasılatının 5 katı ile satış toplamı satış sınırıyla karşılaştırılır.
 * Hizmet sınırı henüz kaynaktan doğrulanmadığı için boş (araştırma kuyruğu madde 14); boşken program tahmin yürütmez.
 */
export const BILANCO_SINIRLARI = new KuralTablosu<{ alis: bigint; satis: bigint; hizmet: bigint | null }>('Bilanço esası sınırları', [
  { baslangic: Y2026, bitis: '2026-12-31', deger: { alis: 250_000_000n, satis: 350_000_000n, hizmet: null }, kaynak: 'VUK 177, VUK GT 588 (muhasebetr)', mevzuat: 'VUK-177', dogrulandi: false },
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
  { baslangic: Y2026, deger: new Map([['temizlik', 7], ['isgucu', 9], ['yapim', 3]]), kaynak: 'KDV GUT I/C-2.1.3 (Yöntem YMM, 2020 tarihli tablo)', mevzuat: 'KDV-GUT', dogrulandi: false },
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

export const KURAL_TABLOLARI = {
  KDV_INDIRIM_SURESI, KDV_ORANLARI, VUK_TUTARLARI, FATURA_SURESI, BILANCO_SINIRLARI, SAKLAMA_SURELERI, EBELGE_ESIKLERI, TEVKIFAT_ORANLARI, CEZALAR,
} as const;
export type KuralTablosuAdi = keyof typeof KURAL_TABLOLARI;
