import { DefterHatasi, type Defter, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { satisFaturasiKes, type FaturaKalemi, type FaturaSonucu } from './fatura.ts';

/**
 * Planlı ve tekrarlayan satış faturası (hizmet: fatura.satis; rakiplerde "tekrarlayan fatura", "ileri tarihli fatura").
 *
 * Kira, abonelik, aidat, bakım sözleşmesi gibi her ay (hafta, yıl) aynı kalemlerle kesilen faturalar ya da ileride bir
 * gün bir kez kesilecek fatura bir plan olarak tutulur. Fatura plan günü gelince kesilir; ileri tarihe fatura kesilmez
 * (VUK 231: fatura düzenlendiği gün tarihlenir; e-Belge ileri tarih kabul etmez). Kesim günü kaçırılmışsa (bilgisayar
 * kapalıydı) fatura kesildiği günün tarihini taşır, ait olduğu dönem açıklamaya yazılır. Kaçırılan her dönem için bir
 * fatura kesilir; aynı dönem iki kez kesilmez (plan kartında kesilen dönemler tutulur, kesimle aynı işlemde yazılır).
 *
 *  - otomatik kapalıysa (varsayılan) plan günü gelen fatura "kesilmeyi bekliyor" listesine düşer, kullanıcı tek tıkla keser.
 *  - otomatik açıksa gece işleri keser ve e-Belge olarak gönderir (sahip açar).
 * Yalnız TL faturalar: dövizli planda kesim günü kuru gerekir (şimdilik planlanamaz).
 */
export type Siklik = 'tek' | 'haftalik' | 'aylik' | 'uc-aylik' | 'yillik';

export interface PlanliFatura {
  kod: string;
  ad: string;
  cariKodu: string;
  kalemler: FaturaKalemi[];
  siklik: Siklik;
  /** İlk kesim günü */
  baslangic: string;
  /** Son kesim günü (dahil); yoksa durdurulana kadar */
  bitis?: string;
  /** Sıradaki kesim günü (dönem); bitmişse yok */
  sonraki?: string;
  /** Fatura tarihinden kaç gün sonra vade */
  vadeGun?: number;
  seri?: string;
  not?: string;
  otomatik: boolean;
  aktif: boolean;
  kesilenler: { donem: string; no: string; tarih: string }[];
  olusturan: string;
  olusturma: string;
}

const KART = 'planli-fatura';
const GUN = /^\d{4}-\d{2}-\d{2}$/;
export const planlar = (depo: TamDepo) => depo.kartlar<PlanliFatura>(KART);
export const planOku = (depo: TamDepo, kod: string) => depo.kart<PlanliFatura>(KART, kod);

const ayEkle = (t: string, ay: number, gun: number) => {
  const [y, a] = t.split('-').map(Number) as [number, number];
  const toplam = y * 12 + (a - 1) + ay, yy = Math.floor(toplam / 12), aa = toplam % 12;
  const son = new Date(Date.UTC(yy, aa + 1, 0)).getUTCDate();
  return `${yy}-${String(aa + 1).padStart(2, '0')}-${String(Math.min(gun, son)).padStart(2, '0')}`;
};
const gunEkle = (t: string, n: number) => new Date(Date.parse(`${t}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Planın `donem`den sonraki kesim günü. Aylıkta ayın günü başlangıçtan alınır (31 → ay sonu, sonra yine 31). */
export function sonrakiDonem(p: Pick<PlanliFatura, 'siklik' | 'baslangic' | 'bitis'>, donem: string): string | undefined {
  const gun = Number(p.baslangic.slice(8, 10));
  const s = p.siklik === 'tek' ? undefined
    : p.siklik === 'haftalik' ? gunEkle(donem, 7)
    : ayEkle(donem, p.siklik === 'aylik' ? 1 : p.siklik === 'uc-aylik' ? 3 : 12, gun);
  return s && (!p.bitis || s <= p.bitis) ? s : undefined;
}

export interface PlanGirdisi { ad: string; cariKodu: string; kalemler: FaturaKalemi[]; siklik: Siklik; baslangic: string; bitis?: string; vadeGun?: number; seri?: string; not?: string; otomatik?: boolean }

export function planEkle(depo: TamDepo, g: PlanGirdisi, kim: Kullanici, simdi = new Date()): PlanliFatura {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir' && kim.rol !== 'calisan') throw new DefterHatasi('YETKI', `${kim.rol} rolü fatura planlayamaz`);
  if (g.otomatik && kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Faturanın kendiliğinden kesilip gönderilmesini yalnız işletme sahibi açar');
  if (!g.ad.trim()) throw new DefterHatasi('AD', 'Plan adı zorunlu');
  const c = cariOku(depo, g.cariKodu);
  if (!c?.alacakHesabi) throw new DefterHatasi('CARI_TUR', 'Planlı fatura müşteri carisine kesilir');
  if (!g.kalemler.length) throw new DefterHatasi('KALEM', 'En az bir kalem gerekli');
  if (!['tek', 'haftalik', 'aylik', 'uc-aylik', 'yillik'].includes(g.siklik)) throw new DefterHatasi('SIKLIK', `Bilinmeyen sıklık: ${g.siklik}`);
  if (!GUN.test(g.baslangic) || (g.bitis && (!GUN.test(g.bitis) || g.bitis < g.baslangic))) throw new DefterHatasi('TARIH', 'Başlangıç ve bitiş YYYY-AA-GG olmalı, bitiş başlangıçtan önce olamaz');
  if (g.vadeGun !== undefined && (!Number.isInteger(g.vadeGun) || g.vadeGun < 0 || g.vadeGun > 365)) throw new DefterHatasi('VADE', 'Vade 0-365 gün olmalı');
  const p: PlanliFatura = {
    kod: `PF${String(depo.seriSonraki('planli-fatura')).padStart(5, '0')}`, ad: g.ad.trim(), cariKodu: c.kod, kalemler: g.kalemler, siklik: g.siklik,
    baslangic: g.baslangic, ...(g.bitis ? { bitis: g.bitis } : {}), sonraki: g.baslangic, ...(g.vadeGun !== undefined ? { vadeGun: g.vadeGun } : {}),
    ...(g.seri ? { seri: g.seri } : {}), ...(g.not ? { not: g.not } : {}), otomatik: !!g.otomatik, aktif: true, kesilenler: [],
    olusturan: `${kim.ad} (${kim.rol})`, olusturma: simdi.toISOString(),
  };
  depo.islemde(() => {
    depo.kartYaz(KART, p.kod, p);
    depo.denetimEkle({ zaman: simdi.toISOString(), kim: p.olusturan, islem: 'planlı fatura', ayrinti: `${p.kod} ${p.ad} · ${c.unvan} · ${p.siklik}, ilk ${p.baslangic}${p.otomatik ? ', kendiliğinden kesilir' : ''}` });
  });
  return p;
}

/** Planı durdurur (kesilmiş faturalar yerinde kalır) ya da yeniden başlatır. */
export function planDurumu(depo: TamDepo, kod: string, aktif: boolean, kim: Kullanici, simdi = new Date()): PlanliFatura {
  if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir' && kim.rol !== 'calisan') throw new DefterHatasi('YETKI', `${kim.rol} rolü planı değiştiremez`);
  const p = planOku(depo, kod);
  if (!p) throw new DefterHatasi('BULUNAMADI', `Plan yok: ${kod}`);
  const y = { ...p, aktif };
  depo.islemde(() => {
    depo.kartYaz(KART, kod, y);
    depo.denetimEkle({ zaman: simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: aktif ? 'planlı fatura sürdürüldü' : 'planlı fatura durduruldu', ayrinti: `${kod} ${p.ad}` });
  });
  return y;
}

/** Kesim günü gelmiş (bugün ya da önce) etkin planlar, kaçırılan dönem sayısıyla. */
export function kesilecekler(depo: TamDepo, bugun: string): { plan: PlanliFatura; donemler: string[] }[] {
  return planlar(depo).filter(p => p.aktif && p.sonraki && p.sonraki <= bugun).map(p => {
    const donemler: string[] = [];
    for (let d: string | undefined = p.sonraki; d && d <= bugun && donemler.length < 400; d = sonrakiDonem(p, d)) donemler.push(d);
    return { plan: p, donemler };
  });
}

/**
 * Planın sıradaki dönemini keser (fatura tarihi `bugun`). Kesimle plan kaydı aynı işlemde: fatura kesilir ama plan
 * yazılamazsa ikisi de geri alınır, aynı dönem iki kez kesilmez.
 */
export function planliKes(depo: TamDepo, defter: Defter, kod: string, bugun: string, kim: Kullanici, simdi = new Date()): FaturaSonucu & { donem: string } {
  const p = planOku(depo, kod);
  if (!p) throw new DefterHatasi('BULUNAMADI', `Plan yok: ${kod}`);
  if (!p.aktif) throw new DefterHatasi('DURUM', 'Plan durdurulmuş');
  const donem = p.sonraki;
  if (!donem) throw new DefterHatasi('DURUM', 'Planın kesilecek dönemi kalmadı');
  if (donem > bugun) throw new DefterHatasi('TARIH', `Bu planın sıradaki faturası ${donem} günü kesilir; ileri tarihe fatura kesilmez`);
  if (p.kesilenler.some(k => k.donem === donem)) throw new DefterHatasi('TEKRAR', `${donem} dönemi zaten kesildi`);
  const gecikti = donem < bugun;
  const not = [p.not, gecikti ? `${donem} dönemine aittir` : undefined].filter(Boolean).join(' · ');
  return depo.islemde(() => {
    const r = satisFaturasiKes(depo, defter, {
      cariKodu: p.cariKodu, tarih: bugun, kalemler: p.kalemler,
      ...(p.vadeGun !== undefined ? { vadeTarihi: gunEkle(bugun, p.vadeGun) } : {}), ...(p.seri ? { seri: p.seri } : {}), ...(not ? { not } : {}),
    }, kim, simdi);
    const sonraki = sonrakiDonem(p, donem);
    const { sonraki: _, ...geri } = p;
    depo.kartYaz(KART, kod, { ...geri, ...(sonraki ? { sonraki } : {}), kesilenler: [...p.kesilenler, { donem, no: r.fatura.no, tarih: bugun }] });
    return { ...r, donem };
  });
}
