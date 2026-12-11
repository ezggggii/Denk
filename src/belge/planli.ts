import { DefterHatasi, type Defter, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariOku } from '../kartlar/cari.ts';
import { satisFaturasiKes, type SatisFaturasiGirdisi } from './fatura.ts';
import { ebelgeGonder, type Entegrator } from '../ebelge/entegrator.ts';

/**
 * İleri tarihli ve tekrarlayan satış faturaları (hizmet: fatura.planli; kullanıcı isteği 2026-12-10 "bilgisayar kapalıyken
 * de çalışsın"). Kira, abonelik, aidat, danışmanlık gibi her ay aynı kesilen faturalar ve belli bir güne bırakılan fatura
 * bir kez tanımlanır; günü gelince program (bulut çalışanı açıksa bulutta, değilse bilgisayarda) faturayı keser ve
 * istenirse e-Fatura/e-Arşiv olarak gönderir.
 *
 * Kurallar:
 *  - Fatura ileri tarihle KESİLMEZ: GİB e-Belge düzenlemesinde fatura düzenlendiği gün tarihlenir; plan yalnız "o gün kes"
 *    talimatıdır. Günü kaçırılırsa (ör. bulut çalışanı ve bilgisayar kapalıydı) ilk fırsatta bugünün tarihiyle kesilir,
 *    geçmişe tarih atılmaz ve gecikme geçmişe yazılır. Bir turda bir plan için en çok bir fatura kesilir (birikmiş aylar
 *    toplu kesilmez; kullanıcı bildirimle görür).
 *  - Ayın 29-31'i seçildiyse kısa aylarda ayın son günü kesilir.
 *  - Kesim hatası planı durdurmaz; hata geçmişe yazılır, sonraki turda yeniden denenir. Cari pasife alınmışsa ya da
 *    alıcı değişmişse fatura kesilmez.
 *  - Bulut çalışanı kendi seri harfleriyle keser (bkz. src/bulut/calisan.ts); bilgisayar firmanın olağan serisiyle.
 */
export type Tekrar = 'yok' | 'haftalik' | 'aylik' | 'uc-aylik' | 'yillik';
export interface PlanliFatura {
  id: string;
  ad: string;
  /** Faturanın kalemleri ve alıcısı; tarih ve seri kesim anında verilir */
  girdi: Omit<SatisFaturasiGirdisi, 'tarih' | 'seri' | 'teslimTarihi'>;
  ilkTarih: string;
  tekrar: Tekrar;
  /** Son kesim günü (dahil); yoksa süresiz */
  bitis?: string;
  /** Kesildikten sonra e-Belge olarak gönderilsin mi */
  gonder: boolean;
  /** Vade: kesimden kaç gün sonra */
  vadeGun?: number;
  sonraki: string;
  durum: 'etkin' | 'durduruldu' | 'bitti';
  /** Ayın 29-31'i için asıl gün (kısa ayda kayan günün geri dönmesi için) */
  gun: number;
  gecmis: { plan: string; kesim?: string; faturaNo?: string; ebelge?: string; hata?: string }[];
  /** Kesim hata verdiyse yeniden denemeden önce beklenecek an (1 sa, 2 sa, 4 sa ... en çok 24 sa) ve ardışık hata sayısı */
  bekle?: string;
  hataSayisi?: number;
  olusturan: string;
  olusturma: string;
}

const KART = 'planli-fatura';
export const planliFaturalar = (depo: TamDepo) => depo.kartlar<PlanliFatura>(KART);
export const planliFatura = (depo: TamDepo, id: string) => depo.kart<PlanliFatura>(KART, id);
const gecerli = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) === t;
const ayinSonGunu = (y: number, a: number) => new Date(Date.UTC(y, a, 0)).getUTCDate();

/** Planın bir sonraki günü. `gun`: ay bazlı tekrarlarda asıl gün (31 → Şubat'ta 28/29, Mart'ta 31). */
export function sonrakiGun(tarih: string, tekrar: Tekrar, gun: number): string | undefined {
  const [y, a, g] = tarih.split('-').map(Number) as [number, number, number];
  if (tekrar === 'yok') return undefined;
  if (tekrar === 'haftalik') return new Date(Date.UTC(y, a - 1, g + 7)).toISOString().slice(0, 10);
  const ekle = tekrar === 'aylik' ? 1 : tekrar === 'uc-aylik' ? 3 : 12;
  const t = new Date(Date.UTC(y, a - 1 + ekle, 1));
  const yy = t.getUTCFullYear(), aa = t.getUTCMonth() + 1;
  return `${yy}-${String(aa).padStart(2, '0')}-${String(Math.min(gun, ayinSonGunu(yy, aa))).padStart(2, '0')}`;
}

const YAZABILIR = new Set(['sahip', 'calisan', 'mali-musavir']);

export function planliFaturaEkle(depo: TamDepo, g: Pick<PlanliFatura, 'ad' | 'girdi' | 'ilkTarih' | 'tekrar' | 'gonder'> & { bitis?: string; vadeGun?: number }, kim: Kullanici, bugun: string, zaman = new Date()): PlanliFatura {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} planlı fatura tanımlayamaz`);
  if (!g.ad.trim()) throw new DefterHatasi('GIRDI', 'Plana bir ad verin (ör. "Dükkân kirası")');
  if (!gecerli(g.ilkTarih)) throw new DefterHatasi('TARIH', `Geçersiz tarih: ${g.ilkTarih}`);
  if (g.ilkTarih < bugun) throw new DefterHatasi('TARIH', 'İlk kesim günü bugünden önce olamaz; geçmiş tarihli fatura planlanmaz');
  if (g.bitis !== undefined && (!gecerli(g.bitis) || g.bitis < g.ilkTarih)) throw new DefterHatasi('TARIH', 'Bitiş günü ilk kesim gününden önce olamaz');
  if (!['yok', 'haftalik', 'aylik', 'uc-aylik', 'yillik'].includes(g.tekrar)) throw new DefterHatasi('GIRDI', `Geçersiz tekrar: ${g.tekrar}`);
  const cari = cariOku(depo, g.girdi.cariKodu);
  if (!cari) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${g.girdi.cariKodu}`);
  if (!g.girdi.kalemler.length) throw new DefterHatasi('GIRDI', 'En az bir kalem gerekli');
  if (g.vadeGun !== undefined && (!Number.isInteger(g.vadeGun) || g.vadeGun < 0 || g.vadeGun > 365)) throw new DefterHatasi('GIRDI', 'Vade 0-365 gün olmalı');
  const id = `PF${String(depo.seriSonraki('planli-fatura')).padStart(5, '0')}`;
  const p: PlanliFatura = {
    id, ad: g.ad.trim(), girdi: g.girdi, ilkTarih: g.ilkTarih, tekrar: g.tekrar, gonder: g.gonder, sonraki: g.ilkTarih, durum: 'etkin',
    gun: Number(g.ilkTarih.slice(8)), gecmis: [], olusturan: kim.ad, olusturma: zaman.toISOString(),
    ...(g.bitis ? { bitis: g.bitis } : {}), ...(g.vadeGun !== undefined ? { vadeGun: g.vadeGun } : {}),
  };
  depo.kartYaz(KART, id, p);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'planlı fatura', ayrinti: `${id} ${p.ad} · ${p.tekrar} · ilk ${p.ilkTarih}` });
  return p;
}

export function planliFaturaDurdur(depo: TamDepo, id: string, kim: Kullanici, zaman = new Date(), devam = false): PlanliFatura {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', `${kim.rol} planlı faturayı değiştiremez`);
  const p = planliFatura(depo, id);
  if (!p) throw new DefterHatasi('BULUNAMADI', `Planlı fatura yok: ${id}`);
  if (p.durum === 'bitti') throw new DefterHatasi('BITTI', 'Bu planın süresi bitti');
  const y: PlanliFatura = { ...p, durum: devam ? 'etkin' : 'durduruldu' };
  depo.kartYaz(KART, id, y);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: devam ? 'planlı fatura devam' : 'planlı fatura durduruldu', ayrinti: `${id} ${p.ad}` });
  return y;
}

/** Bugün kesilmesi gereken plan var mı (zamanlayıcı için ucuz kontrol). */
export const kesilecekVar = (depo: TamDepo, bugun: string, zaman = new Date()) => planliFaturalar(depo).some(p => p.durum === 'etkin' && p.sonraki <= bugun && (!p.bekle || p.bekle <= zaman.toISOString()));

export interface KesimSonucu { kesilen: number; gonderilen: number; hatali: number }

/**
 * Günü gelen planları keser (ve istenirse gönderir). `seriler`: bulut çalışanının kendi serileri; verilmezse firmanın
 * olağan serisi. `ent` yoksa gönderilecek fatura kesilir, gönderimi e-Belge yeniden deneme işine kalır.
 */
export async function planliFaturalariKes(depo: TamDepo, defter: Defter, kim: Kullanici, bugun: string, ent?: Entegrator, seriler?: { eFatura: string; eArsiv: string }, zaman = new Date()): Promise<KesimSonucu> {
  const s: KesimSonucu = { kesilen: 0, gonderilen: 0, hatali: 0 };
  for (const p0 of planliFaturalar(depo)) {
    if (p0.durum !== 'etkin' || p0.sonraki > bugun || (p0.bekle && p0.bekle > zaman.toISOString())) continue;
    let p = p0;
    const kayit: PlanliFatura['gecmis'][number] = { plan: p.sonraki };
    try {
      const cari = cariOku(depo, p.girdi.cariKodu);
      if (!cari) throw new DefterHatasi('BULUNAMADI', `Cari yok: ${p.girdi.cariKodu}`);
      if (cari.pasif) throw new DefterHatasi('CARI', 'Cari pasife alınmış; fatura kesilmedi');
      const seri = seriler ? (cari.eFatura ? seriler.eFatura : seriler.eArsiv) : undefined;
      const vade = p.vadeGun !== undefined ? new Date(Date.parse(`${bugun}T00:00:00Z`) + p.vadeGun * 86_400_000).toISOString().slice(0, 10) : p.girdi.vadeTarihi;
      const r = satisFaturasiKes(depo, defter, {
        ...p.girdi, tarih: bugun, teslimTarihi: bugun, ...(vade ? { vadeTarihi: vade } : {}), ...(seri ? { seri } : {}),
        not: [p.girdi.not, `Planlı fatura ${p.id}${p.sonraki < bugun ? ` (planlanan gün ${p.sonraki}, gecikmeli kesildi)` : ''}`].filter(Boolean).join(' · '),
      }, kim, zaman);
      kayit.kesim = bugun; kayit.faturaNo = r.fatura.no; s.kesilen++;
      if (p.gonder && ent) {
        try {
          const e = await ebelgeGonder(depo, ent, r.fatura.no, kim, zaman);
          kayit.ebelge = e.durum;
          if (e.durum !== 'hata' && e.durum !== 'belirsiz') s.gonderilen++;
        } catch (e) { kayit.ebelge = `hata: ${(e as Error).message}`; }
      }
      const sonraki = sonrakiGun(p.sonraki, p.tekrar, p.gun);
      // Gecikmeli kesimde birikmiş günler atlanır: sıradaki gün bugünden sonraki ilk plan günü.
      let n = sonraki;
      while (n && n <= bugun) n = sonrakiGun(n, p.tekrar, p.gun);
      const bitti = !n || (p.bitis !== undefined && n > p.bitis);
      p = { ...p, ...(n ? { sonraki: n } : {}), durum: bitti ? 'bitti' : 'etkin' };
      delete p.bekle; delete p.hataSayisi;
    } catch (e) {
      kayit.hata = (e as Error).message; s.hatali++;
      const h = (p.hataSayisi ?? 0) + 1;
      p = { ...p, hataSayisi: h, bekle: new Date(zaman.getTime() + Math.min(2 ** (h - 1), 24) * 3_600_000).toISOString() };
    }
    p = { ...p, gecmis: [...p.gecmis, kayit].slice(-60) };
    depo.kartYaz(KART, p.id, p);
  }
  return s;
}
