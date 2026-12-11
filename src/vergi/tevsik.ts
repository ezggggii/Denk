import type { Fis } from '../cekirdek/defter.ts';
import { TEVSIK_ZORUNLULUGU } from '../cekirdek/kurallar.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariler, type Cari } from '../kartlar/cari.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { nakitHesaplar } from '../kartlar/nakit.ts';
import { isGunu } from './takvim.ts';
import { bildir } from '../genel/bildirim.ts';

/**
 * Nakit sınırı bekçisi (hizmet: banka.tevsik; VUK mük. 355, VUK GT 459).
 * Belirli tutarı (2026: KDV dahil 30.000 TL) aşan tahsilat ve ödemeler banka, ödeme kuruluşu ya da PTT ile yapılmalı.
 * Program kasa fişlerini aynı gün, aynı cari ve aynı yön (tahsilat/ödeme) için toplar; toplam sınırı aşarsa ihlal sayar.
 * Konut ve iş yeri kirası tutara bakılmaksızın bankadan ödenir: kira stopajlı cariye (stopajTuru 'kira-isyeri') ya da
 * açıklamasında "kira" geçen kasadan ödeme her tutarda ihlaldir.
 * Ceza: tutarın %10'u, firmanın sınıfına göre asgari tutardan az olamaz. Ödemeyi yapan, izleyen 5 iş günü içinde vergi
 * dairesine kendiliğinden haber verirse ödeyen adına ceza kesilmez; program son günü söyler.
 * Program kaydı engellemez (para el değiştirmiş olabilir); uyarır ve bildirim kutusuna yazar.
 */
export interface TevsikIhlali {
  tarih: string;
  yon: 'tahsilat' | 'odeme';
  cariKodu?: string;
  taraf: string;
  /** Aynı gün aynı tarafla kasadan geçen toplam (TL kuruş) */
  nakit: Kurus;
  neden: 'sinir' | 'kira';
  /** Tahmini özel usulsüzlük cezası (indirimsiz) */
  ceza: Kurus;
  /** Ödemede, kendiliğinden bildirim için son gün */
  bildirimSonGun?: string;
  yevmiyeler: number[];
}

/** Firmanın sınıfına göre asgari ceza: bilanço ve serbest meslek birinci, işletme ve çiftçi ikinci sınıf. */
export function tevsikCezasi(depo: TamDepo, tarih: string, tutar: Kurus): Kurus {
  const k = TEVSIK_ZORUNLULUGU.gecerli(tarih).deger;
  const tur = firmaOku(depo)?.defterTuru;
  const asgari = tur === 'isletme' || tur === 'ciftci-isletme' ? k.asgari.ikinci : tur ? k.asgari.birinci : k.asgari.diger;
  const oransal = oranla(tutar, BigInt(k.oran), 100n);
  return oransal > asgari ? oransal : asgari;
}

/** Tarihi izleyen n'inci iş günü (resmî tatil ve hafta sonu atlanır). */
export function isGunuSonra(tarih: string, n: number): string {
  let x = tarih, sayilan = 0;
  for (let i = 0; i < 60 && sayilan < n; i++) { x = new Date(Date.parse(x) + 86_400_000).toISOString().slice(0, 10); if (isGunu(x)) sayilan++; }
  return x;
}

const KIRA = /kira/i;

/** Kasa fişlerinden ihlalleri çıkarır. `fisler` verilmezse defterdeki tüm fişler; `tarih` verilirse yalnız o gün. */
export function tevsikIhlalleri(depo: TamDepo, secenek: { bas?: string; bit?: string; fisler?: readonly Fis[] } = {}): TevsikIhlali[] {
  const kasalar = nakitHesaplar(depo, true).filter(h => h.tur === 'kasa').map(h => h.hesap);
  if (!kasalar.length) return [];
  const carilerim = cariler(depo, true);
  const cariBul = (hesap: string): Cari | undefined => carilerim.find(c => (c.alacakHesabi && hesabaDahil(hesap, c.alacakHesabi)) || (c.borcHesabi && hesabaDahil(hesap, c.borcHesabi)));
  const fisler = (secenek.fisler ?? depo.fisler()).filter(f => (!secenek.bas || f.tarih >= secenek.bas) && (!secenek.bit || f.tarih <= secenek.bit) && !f.iptalEdenFis && !f.tersKayitOlduguFis);
  const gruplar = new Map<string, { tarih: string; yon: 'tahsilat' | 'odeme'; cari?: Cari; taraf: string; nakit: Kurus; kira: boolean; yevmiyeler: number[] }>();
  for (const f of fisler) {
    const kasaSatirlari = f.satirlar.filter(s => kasalar.some(k => hesabaDahil(s.hesap, k)));
    if (!kasaSatirlari.length) continue;
    // Kasadan kasaya ya da kasa ile banka arasındaki virman tahsilat/ödeme değildir.
    const karsilar = f.satirlar.filter(s => !kasaSatirlari.includes(s));
    if (karsilar.every(s => /^(100|101|102|103|108)(\.|$)/.test(s.hesap))) continue;
    const giris = kasaSatirlari.reduce((a, s) => a + s.borc - s.alacak, 0n);
    if (giris === 0n) continue;
    const yon = giris > 0n ? 'tahsilat' : 'odeme';
    const cari = karsilar.map(s => cariBul(s.hesap)).find(Boolean);
    // Cari yoksa karşı taraf bilinmez: ortak (131/331) ya da adı geçmeyen kişi; o gün o hesapla toplanır.
    const taraf = cari ? cari.unvan : karsilar.map(s => s.hesap).sort()[0]!;
    const anahtar = `${f.tarih}|${yon}|${cari?.kod ?? taraf}`;
    const g = gruplar.get(anahtar) ?? { tarih: f.tarih, yon, ...(cari ? { cari } : {}), taraf, nakit: 0n, kira: false, yevmiyeler: [] };
    g.nakit += giris > 0n ? giris : -giris;
    g.kira ||= yon === 'odeme' && (cari?.stopajTuru === 'kira-isyeri' || KIRA.test(f.aciklama) || karsilar.some(s => KIRA.test(s.aciklama ?? '')));
    g.yevmiyeler.push(f.yevmiyeNo);
    gruplar.set(anahtar, g);
  }
  const sonuc: TevsikIhlali[] = [];
  for (const g of gruplar.values()) {
    const k = TEVSIK_ZORUNLULUGU.gecerli(g.tarih).deger;
    const neden = g.nakit > k.sinir ? 'sinir' : g.kira ? 'kira' : undefined;
    if (!neden) continue;
    sonuc.push({
      tarih: g.tarih, yon: g.yon, ...(g.cari ? { cariKodu: g.cari.kod } : {}), taraf: g.taraf, nakit: g.nakit, neden,
      ceza: tevsikCezasi(depo, g.tarih, g.nakit), ...(g.yon === 'odeme' ? { bildirimSonGun: isGunuSonra(g.tarih, k.bildirimIsGunu) } : {}), yevmiyeler: g.yevmiyeler,
    });
  }
  return sonuc.sort((a, b) => a.tarih.localeCompare(b.tarih) || a.taraf.localeCompare(b.taraf));
}

/** İhlalin kullanıcıya gösterilecek metni. */
export function tevsikMetni(i: TevsikIhlali): string {
  const ne = i.yon === 'tahsilat' ? 'tahsilat' : 'ödeme';
  const neden = i.neden === 'kira'
    ? `Kira ödemesi tutarı ne olursa olsun banka ya da PTT ile yapılmalı (${tlYaz(i.nakit)} TL nakit).`
    : `${i.taraf} ile aynı gün ${tlYaz(i.nakit)} TL nakit ${ne}; 30.000 TL'yi aşan ${ne} banka ya da PTT ile yapılmalı.`;
  const bildirim = i.bildirimSonGun ? ` Cezadan kurtulmak için ${i.bildirimSonGun} gününe kadar vergi dairesine kendiliğinden bildirin.` : ' Ödemeyi yapan taraf da cezalı olabilir; bundan sonra bankadan çalışın.';
  return `${neden} Tahmini ceza ${tlYaz(i.ceza)} TL (VUK mük. 355).${bildirim}`;
}

/** Fatura kesilirken: tutar sınırı aşıyorsa taksitle de olsa elden tahsil/ödeme yapılamaz. */
export function faturaTevsikUyarisi(tarih: string, odenecekTL: Kurus, tur: 'satis' | 'alis'): string | undefined {
  const sinir = TEVSIK_ZORUNLULUGU.gecerli(tarih).deger.sinir;
  if (odenecekTL <= sinir) return undefined;
  return `Fatura ${tlYaz(odenecekTL)} TL, ${tlYaz(sinir)} TL'yi aşıyor: ${tur === 'satis' ? 'tahsilat' : 'ödeme'} taksitle olsa bile banka ya da PTT ile yapılmalı (VUK GT 459)`;
}

/** O günün ihlallerini bildirim kutusuna yazar (aynı ihlal iki kez yazılmaz). Kasa hareketi kaydedilince çağrılır. */
export function tevsikBildir(depo: TamDepo, tarih: string): TevsikIhlali[] {
  const ihlaller = tevsikIhlalleri(depo, { bas: tarih, bit: tarih });
  for (const i of ihlaller) bildir(depo, {
    anahtar: `tevsik:${i.tarih}:${i.yon}:${i.cariKodu ?? i.taraf}:${i.nakit}`, tur: 'tevsik', baslik: i.neden === 'kira' ? 'Kira kasadan ödendi' : `Nakit sınırı aşıldı: ${i.taraf}`,
    metin: tevsikMetni(i), onem: 'kritik', tarih, hizmet: 'banka.tevsik', ...(i.bildirimSonGun ? { sonTarih: i.bildirimSonGun } : {}),
  });
  return ihlaller;
}
