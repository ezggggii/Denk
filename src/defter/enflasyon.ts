import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import { ENFLASYON_UYGULAMASI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';

/**
 * Enflasyon düzeltmesi (hizmet: defter.enflasyon; VUK mükerrer 298/A, geçici 33 ve 7571 ile geçici 37).
 *
 * Parasal olmayan kıymetler (stoklar, sabit kıymetler ve birikmiş amortismanları, verilen-alınan avanslar, gelecek dönem
 * gelir-giderleri, özkaynaklar) işlem ayındaki Yİ-ÜFE'den bilanço tarihindeki Yİ-ÜFE'ye taşınır. Aktif tarafındaki artış
 * 698 Enflasyon Düzeltme Hesabı'na alacak, pasif tarafındaki artış borç yazılır; ödenmiş sermayenin farkı 502'ye gider.
 * 698'in bakiyesi aynı fişte 648 (kâr) ya da 658 (zarar) hesabına aktarılır.
 *
 * Uygulama kararı ENFLASYON_UYGULAMASI tablosundan okunur: 2024 uygulandı; 2025, 2026 ve 2027 hesap dönemleri 7571 sayılı
 * Kanunla ertelendi. Ertelenen yılda hesaplama rapor amaçlı yapılabilir ama fiş kaydedilmez. Yİ-ÜFE endeksleri programa
 * sabit yazılmaz; TÜİK'ten alınan değer girilir (kural tablosu değil, veri).
 */
export type Endeks = ReadonlyMap<string, string>; // 'YYYY-AA' → '3861.33'

const PARASAL_OLMAYAN = ['15', '17', '18', '159', '25', '26', '27', '28', '259', '340', '440', '38', '48', '50', '52', '54', '57', '58'] as const;
export const parasalOlmayanMi = (hesap: string) => PARASAL_OLMAYAN.some(p => hesap.startsWith(p)) && !hesap.startsWith('502') && !hesap.startsWith('698');

const endeksOku = (e: Endeks, ay: string) => {
  const v = e.get(ay);
  if (!v || !/^\d+(\.\d{1,2})?$/.test(v)) throw new DefterHatasi('ENDEKS', `${ay} Yİ-ÜFE endeksi girilmemiş`);
  const [t, k = ''] = v.split('.');
  return BigInt(t!) * 100n + BigInt(k.padEnd(2, '0'));
};

export interface DuzeltmeSatiri { hesap: string; tarihiDeger: Kurus; duzeltilmis: Kurus; fark: Kurus }
export interface DuzeltmeSonucu { tarih: string; uygulanir: boolean; satirlar: DuzeltmeSatiri[]; fark698: Kurus; notlar: string[] }

/**
 * Bilanço tarihi itibarıyla düzeltme farklarını hesaplar. Hesap bazında satırlar tarih sırasıyla işlenir: bakiyeyi
 * artıran (giriş) satır kendi işlem ayının endeksiyle taşınır; bakiyeyi azaltan (çıkış) satır düzeltilmiş bakiyeden
 * tarihi bakiyedeki payı kadar düşer (ortalama yöntem). Böylece satış, stok çıkışı ve ters kayıt kendi ayından
 * yeniden endekslenmez. Bakiye yönü hesabın o anki bakiye işaretinden okunur; borç ve alacak karakterli hesaplar aynı
 * kuralla işlenir. Kayıtlı son düzeltme fişi (kaynak ENFLASYON-) ve öncesindeki satırlar o fişin ayından taşınır:
 * o tarihte bakiyeler zaten o günün değerindedir, aksi halde fark iki kez sayılır.
 */
export function enflasyonDuzeltmesiHesapla(fisler: readonly Fis[], tarih: string, endeks: Endeks): DuzeltmeSonucu {
  const son = endeksOku(endeks, tarih.slice(0, 7));
  // İptal edilmiş düzeltmeler ve onların ters kayıtları (kaynakBelge'yi taşır) taban sayılmaz
  const sonDuzeltme = fisler
    .filter(f => f.tarih <= tarih && f.kaynakBelge?.startsWith('ENFLASYON-') && !f.iptalEdenFis && !f.tersKayitOlduguFis)
    .reduce<string | undefined>((a, f) => (!a || f.tarih > a ? f.tarih : a), undefined);
  const tabanAy = sonDuzeltme?.slice(0, 7);
  const sirali = fisler.filter(f => f.tarih <= tarih).map((f, i) => ({ f, i }))
    .sort((a, b) => (a.f.tarih < b.f.tarih ? -1 : a.f.tarih > b.f.tarih ? 1 : a.i - b.i));
  const m = new Map<string, { t: Kurus; d: Kurus }>();
  const mutlak = (v: bigint) => (v < 0n ? -v : v);
  for (const { f } of sirali) {
    const ay = tabanAy && f.tarih.slice(0, 7) < tabanAy ? tabanAy : f.tarih.slice(0, 7);
    for (const s of f.satirlar) {
      if (!parasalOlmayanMi(s.hesap)) continue;
      let net = s.borc - s.alacak;
      if (!net) continue;
      const x = m.get(s.hesap) ?? { t: 0n, d: 0n };
      if (x.t && (net < 0n) !== (x.t < 0n)) {
        // Çıkış: düzeltilmiş bakiyeden tarihi bakiyedeki payı kadar düşülür
        if (mutlak(net) >= mutlak(x.t)) { net += x.t; x.t = 0n; x.d = 0n; }
        else { x.d -= oranla(x.d, mutlak(net), mutlak(x.t)); x.t += net; net = 0n; }
      }
      // Giriş (ya da sıfırı geçen çıkışın kalanı): işlem ayından taşınır
      if (net) { x.t += net; x.d += oranla(net, son, endeksOku(endeks, ay)); }
      m.set(s.hesap, x);
    }
  }
  const satirlar = [...m].filter(([, x]) => x.t || x.d).map(([hesap, x]) => ({ hesap, tarihiDeger: x.t, duzeltilmis: x.d, fark: x.d - x.t })).sort((a, b) => a.hesap.localeCompare(b.hesap));
  const uygulanir = (() => { try { return ENFLASYON_UYGULAMASI.gecerli(tarih).deger.uygulanir; } catch { return false; } })();
  const notlar = uygulanir ? [] : [`${tarih.slice(0, 4)} hesap dönemi için enflasyon düzeltmesi uygulanmıyor (7571 sayılı Kanun); sonuç yalnız bilgi amaçlıdır.`];
  return { tarih, uygulanir, satirlar, fark698: -satirlar.reduce((a, s) => a + s.fark, 0n), notlar };
}

/** Düzeltme fişini kaydeder. Uygulanmayan dönemde reddeder. Yalnız mali müşavir. */
export function enflasyonDuzeltmesiKaydet(depo: TamDepo, defter: Defter, tarih: string, endeks: Endeks, kim: Kullanici): Fis | undefined {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Enflasyon düzeltmesini mali müşavir kaydeder');
  const r = enflasyonDuzeltmesiHesapla(depo.fisler(), tarih, endeks);
  if (!r.uygulanir) throw new DefterHatasi('ENFLASYON', r.notlar[0]!);
  if (depo.fisler().some(f => f.kaynakBelge === `ENFLASYON-${tarih}` && !f.iptalEdenFis && !f.tersKayitOlduguFis)) throw new DefterHatasi('TEKRAR', `${tarih} düzeltmesi zaten yapıldı`);
  const satirlar: FisSatiri[] = [];
  let k698 = 0n;
  for (const s of r.satirlar) {
    if (!s.fark) continue;
    const hedef = s.hesap.startsWith('500') ? '502' : s.hesap;
    satirlar.push({ hesap: hedef, borc: s.fark > 0n ? s.fark : 0n, alacak: s.fark < 0n ? -s.fark : 0n, aciklama: `${s.hesap} enflasyon düzeltmesi` });
    k698 -= s.fark;
  }
  if (!satirlar.length) return undefined;
  // 698 dönem sonunda kapatılır: alacak bakiye 648'e, borç bakiye 658'e (MSUGT, VUK GT 555)
  satirlar.push({ hesap: '698', borc: k698 > 0n ? k698 : 0n, alacak: k698 < 0n ? -k698 : 0n, aciklama: 'Enflasyon düzeltme farkı' });
  satirlar.push({ hesap: '698', borc: k698 < 0n ? -k698 : 0n, alacak: k698 > 0n ? k698 : 0n, aciklama: '698 kapanışı' });
  satirlar.push({ hesap: k698 < 0n ? '648' : '658', borc: k698 > 0n ? k698 : 0n, alacak: k698 < 0n ? -k698 : 0n, aciklama: k698 < 0n ? 'Enflasyon düzeltmesi kârı' : 'Enflasyon düzeltmesi zararı' });
  return defter.kaydet({ tarih, aciklama: `${tarih} enflasyon düzeltmesi`, kaynakBelge: `ENFLASYON-${tarih}`, satirlar }, kim);
}

/** VUK geçici/mük. 298/A şartı: son 3 yılda Yİ-ÜFE artışı %100'ü ve içinde bulunulan dönemde %10'u aşıyor mu? */
export function duzeltmeSarti(endeks: Endeks, tarih: string): { ucYil: string; donem: string; saglanir: boolean } {
  const ay = tarih.slice(0, 7), y = Number(ay.slice(0, 4));
  const son = endeksOku(endeks, ay), ucOnce = endeksOku(endeks, `${y - 3}-12`), yilBasi = endeksOku(endeks, `${y - 1}-12`);
  const yuzde = (a: bigint, b: bigint) => { const x = ((a - b) * 10000n) / b; return `${x / 100n},${String(x % 100n).padStart(2, '0')}`; };
  return { ucYil: yuzde(son, ucOnce), donem: yuzde(son, yilBasi), saglanir: (son - ucOnce) * 100n > ucOnce * 100n && (son - yilBasi) * 100n > yilBasi * 10n };
}
