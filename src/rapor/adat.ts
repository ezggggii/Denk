import { DefterHatasi, type Defter, type Kullanici } from '../cekirdek/defter.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import { oranla, tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { satisFaturasiKes, type FaturaSonucu } from '../belge/fatura.ts';

/**
 * Ortaktan alacağa faiz (adat) hesabı (hizmet: rapor.adat; KVK 13).
 * Şirket ortağına (131 Ortaklardan Alacaklar) faizsiz borç vermek transfer fiyatlandırması yoluyla örtülü kazanç
 * dağıtımı sayılabilir; emsal faiz hesaplanıp ortağa fatura edilir. Adat: her günün gün sonu borç bakiyesi × gün sayısı;
 * faiz = toplam adat × yıllık oran / 100 / 365. Faiz faturasında KDV %20 (genel oran). Oran kullanıcı ya da müşavirce
 * verilir (emsal: şirketin kendi kredi faizi ya da TCMB oranı); program oran uydurmaz.
 */
export interface AdatDilimi { bas: string; bit: string; gun: number; bakiye: Kurus; adat: bigint }
export interface AdatSonucu { hesap: string; bas: string; bit: string; yillikOran: string; dilimler: AdatDilimi[]; toplamAdat: bigint; faiz: Kurus; aciklama: string }

const GUN = 86_400_000;
const gunSay = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / GUN) + 1;

export function adatHesapla(depo: TamDepo, g: { hesap?: string; bas: string; bit: string; yillikOran: string }): AdatSonucu {
  const hesap = g.hesap ?? '131';
  if (!/^131(\.|$)/.test(hesap)) throw new DefterHatasi('HESAP', 'Adat ortaklardan alacaklar (131) hesabı için hesaplanır');
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(g.yillikOran) || Number(g.yillikOran) <= 0) throw new DefterHatasi('ORAN', 'Yıllık faiz oranı yüzde olarak girilmeli ("45" ya da "42.5"); emsal oranı mali müşavirinizle belirleyin');
  if (g.bit < g.bas) throw new DefterHatasi('TARIH', 'Bitiş başlangıçtan önce olamaz');
  // Günlük hareketler: başlangıçtan önceki her şey devir.
  const hareket = new Map<string, Kurus>();
  let bakiye = 0n;
  for (const f of depo.fisler()) for (const s of f.satirlar) {
    if (!hesabaDahil(s.hesap, hesap)) continue;
    const t = s.borc - s.alacak;
    if (f.tarih < g.bas) bakiye += t;
    else if (f.tarih <= g.bit) hareket.set(f.tarih, (hareket.get(f.tarih) ?? 0n) + t);
  }
  const dilimler: AdatDilimi[] = [];
  const degisimler = [...hareket.keys()].sort();
  let bas = g.bas;
  const kapat = (bit: string) => { if (bit >= bas) { const gun = gunSay(bas, bit); const b = bakiye > 0n ? bakiye : 0n; dilimler.push({ bas, bit, gun, bakiye: b, adat: b * BigInt(gun) }); } };
  for (const t of degisimler) {
    // Hareket günü, gün sonu bakiyesiyle sayılır: önceki dilim hareketten bir gün önce biter.
    const once = new Date(Date.parse(t) - GUN).toISOString().slice(0, 10);
    kapat(once);
    bakiye += hareket.get(t)!;
    bas = t;
  }
  kapat(g.bit);
  const temiz = dilimler.filter(d => d.gun > 0);
  const toplamAdat = temiz.reduce((a, d) => a + d.adat, 0n);
  const [tam, kesir = ''] = g.yillikOran.split('.');
  const oranPay = BigInt(tam! + kesir), oranPayda = 10n ** BigInt(kesir.length);
  const faiz = oranla(toplamAdat, oranPay, oranPayda * 100n * 365n);
  return { hesap, bas: g.bas, bit: g.bit, yillikOran: g.yillikOran, dilimler: temiz, toplamAdat, faiz,
    aciklama: `${g.bas} – ${g.bit} arası ${hesap} ortak borcu için %${g.yillikOran} yıllık faizle ${tlYaz(faiz)} TL faiz (KDV hariç)` };
}

/**
 * Faiz faturasını ortağa keser: satış faturası, gelir 642 Faiz Gelirleri, KDV %20. Ortağın cari kartı (müşteri) gerekir;
 * alacak o carinin 120 alt hesabına yazılır (131'e aktarım mali müşavir kararı, sorulacaklar listesinde).
 */
export function adatFaturasiKes(depo: TamDepo, defter: Defter, g: { cariKodu: string; tarih: string; adat: AdatSonucu }, kim: Kullanici, simdi = new Date()): FaturaSonucu {
  if (g.adat.faiz <= 0n) throw new DefterHatasi('TUTAR', 'Hesaplanan faiz yok');
  return satisFaturasiKes(depo, defter, { cariKodu: g.cariKodu, tarih: g.tarih, kalemler: [{ aciklama: `Ortak borcu faizi (adat) ${g.adat.bas} – ${g.adat.bit}, %${g.adat.yillikOran}`, miktar: '1', birim: 'C62', birimFiyat: g.adat.faiz, kdvOrani: 20n, hesap: '642', tevkifatIsTuru: '' }], not: g.adat.aciklama }, kim, simdi);
}

