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
