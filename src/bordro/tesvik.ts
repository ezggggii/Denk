import { ASGARI_UCRET_DESTEGI } from '../cekirdek/kurallar.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { bordroHesapla, bordroOnizle, bordrolar, ilaveIstihdamDurumu, type BordroEki } from './bordro.ts';
import { uygunluk6111, uygunlukEngelli, type TesvikDurumu } from './tesvikKurallari.ts';

/**
 * SGK teşvik önerisi (hizmet: bordro.tesvik). Her çalışan için bu ay hangi teşviğin uygun olduğunu, işverene aylık
 * etkisini ve en avantajlı kanun kodunu söyler; firmanın asgari ücret desteğini tahmin eder.
 *
 * Program SGK'ya bağlanmaz: teşviki muhtasar ve prim hizmet beyannamesinde seçilen kanun kodu belirler, tutarı SGK hesaplar.
 * Öneri yalnız öneridir; kişinin kanun kodu Personel ekranında değiştirilince bordroya uygulanır (uygunluk yine denetlenir).
 * Ortak şartlar (beyanname ve primlerin süresinde verilip ödenmesi, SGK'ya borç olmaması ya da yapılandırmanın sürmesi,
 * kayıt dışı işçi tespiti olmaması) programın bilemeyeceği şeylerdir; her öneride hatırlatılır.
 */
export interface TesvikSecenegi {
  kanun: '05510' | '06111' | '14857'; ad: string; durum: TesvikDurumu;
  /** Bu ay işverenin ödemediği prim (81/ı indirimi dahil), kuruş. Uygun değilse yok. */
  aylikEtki?: Kurus; gerekce: string[]; eksik: string[]; bitis?: string;
}
export interface KisiTesvikOnerisi { personel: string; ad: string; secili: string; oneri: TesvikSecenegi['kanun']; secenekler: TesvikSecenegi[]; ekKazanc?: Kurus }
export interface AsgariUcretDestegiTahmini {
  uygulanir: boolean; gun?: number; tutar?: Kurus; gerekce: string[];
}
export interface TesvikRaporu { donem: string; kisiler: KisiTesvikOnerisi[]; asgariUcret: AsgariUcretDestegiTahmini; ortakSartlar: string[] }

export const ORTAK_SARTLAR = [
  'Muhtasar ve prim hizmet beyannamesi süresinde verilmeli, primler süresinde ödenmeli',
  'SGK\'ya prim, idari para cezası ya da gecikme borcu olmamalı (tecil, taksit ya da yapılandırma sürüyorsa engel değil)',
  'Kayıt dışı işçi ya da çalışmayan kişiyi sigortalı gösterme tespiti olmamalı (tespitte teşvikler geri alınır)',
  'Kamu kurumları ve kamu ihalesiyle yapılan alım-yapım işlerinin işyerleri bu teşviklerden yararlanamaz',
] as const;

const ADLAR = { '05510': 'Hazine indirimi (2 puan, imalatta 5)', '06111': 'Genç, kadın ve mesleki belgeli istihdamı (6111)', '14857': 'Engelli istihdamı (14857)' } as const;

export interface TesvikSecenekleri { tis?: boolean; ekler?: Record<string, BordroEki> }

export function tesvikRaporu(depo: TamDepo, donem: string, sec: TesvikSecenekleri = {}): TesvikRaporu {
  const { sonGun, aktif, satirlar } = bordroOnizle(depo, donem, sec.ekler);
  const kisiler: KisiTesvikOnerisi[] = aktif.map(p => {
    const r = satirlar.find(x => x.personel === p.kod)!;
    const gun = r.gun ?? 30;
    const temel = { brut: p.brut, tarih: sonGun, gun, ...(p.imalat ? { imalat: true } : {}), ...(sec.ekler?.[p.kod]?.ek ? { ek: sec.ekler[p.kod]!.ek! } : {}), ...(sec.ekler?.[p.kod]?.yemekNakit ? { yemekNakit: sec.ekler[p.kod]!.yemekNakit! } : {}) };
    const etki = (t?: '06111' | '14857') => { const s = bordroHesapla({ ...temel, ...(t ? { tesvik: t } : {}) }); return s.hazineIndirimi + (s.tesvikIndirimi ?? 0n); };
    const u6 = uygunluk6111(p, sonGun, ilaveIstihdamDurumu(depo, p, aktif.length));
    const ue = uygunlukEngelli(p, sonGun);
    const secenekler: TesvikSecenegi[] = [
      { kanun: '05510', ad: ADLAR['05510'], durum: 'uygun', aylikEtki: etki(), gerekce: ['Özel sektörde 4/a sigortalı; ortak şartlar sağlanırsa'], eksik: [] },
      { kanun: '06111', ad: ADLAR['06111'], durum: u6.durum, ...(u6.durum !== 'uygun-degil' ? { aylikEtki: etki('06111') } : {}), gerekce: u6.gerekce, eksik: u6.eksik, ...(u6.bitis ? { bitis: u6.bitis } : {}) },
      { kanun: '14857', ad: ADLAR['14857'], durum: ue.durum, ...(ue.durum !== 'uygun-degil' ? { aylikEtki: etki('14857') } : {}), gerekce: ue.gerekce, eksik: ue.eksik },
    ];
    // Öneri: yalnız kesin uygun seçenekler arasından en yüksek etki; eşitlikte 05510 (en az şartlı)
    const uygunlar = secenekler.filter(s => s.durum === 'uygun');
    const en = uygunlar.reduce((a, b) => (b.aylikEtki ?? 0n) > (a.aylikEtki ?? 0n) ? b : a);
    const secili = p.kanun ?? '05510';
    const seciliEtki = secenekler.find(s => s.kanun === secili && s.durum === 'uygun')?.aylikEtki ?? secenekler[0]!.aylikEtki!;
    const ek = (en.aylikEtki ?? 0n) - seciliEtki;
    return { personel: p.kod, ad: p.ad, secili, oneri: en.kanun, secenekler, ...(ek > 0n ? { ekKazanc: ek } : {}) };
  });
  return { donem, kisiler, asgariUcret: asgariUcretDestegi(depo, donem, satirlar.map(r => ({ gun: r.gun ?? 30, brut: r.s.brut })), sec.tis ?? false), ortakSartlar: [...ORTAK_SARTLAR] };
}

/**
 * Asgari ücret desteği tahmini (5510 geç. 109 / 112). Gün sınırı: önceki yılın aynı ayında günlük prime esas kazancı sınırın
 * altında bildirilenlerin toplam günü. Önceki yılın en az bildirimli ayının sigortalı sayısının altına düşülen ayda uygulanmaz.
 * Önceki yılın bordrosu Denk'te yoksa: firma bu yıl ilk bordrosunu yazdıysa (yeni işyeri) bütün günler, değilse SGK hesaplar.
 */
export function asgariUcretDestegi(depo: TamDepo, donem: string, buAy: { gun: number; brut: Kurus }[], tis: boolean): AsgariUcretDestegiTahmini {
  const yil = Number(donem.slice(0, 4)), tarih = `${donem}-01`;
  const kural = ASGARI_UCRET_DESTEGI.tumu().find(k => k.baslangic <= tarih && (!k.bitis || tarih <= k.bitis));
  if (!kural) return { uygulanir: false, gerekce: [`${yil} yılı için asgari ücret desteği kuralı yok (kanunla her yıl ayrıca veriliyor)`] };
  const k = kural.deger, sinir = tis ? k.tisSiniri : k.pekSiniri;
  const gerekce: string[] = [];
  const buGun = buAy.reduce((t, x) => t + x.gun, 0), buSayi = buAy.filter(x => x.gun > 0).length;
  const hepsi = bordrolar(depo);
  const oncekiYil = hepsi.filter(b => b.donem.startsWith(`${yil - 1}-`));
  const ilkBordro = hepsi.map(b => b.donem).sort()[0];
  let gun: number;
  if (!oncekiYil.length) {
    if (ilkBordro && ilkBordro < `${yil}-01`) return { uygulanir: false, gerekce: ['Önceki yılın bordrosu Denk\'te eksik; destek günü SGK tarafından hesaplanır'] };
    gun = buGun;
    gerekce.push(`${yil} yılında ilk kez sigortalı bildiren işyeri sayıldı (önceki yıl bordrosu yok): bütün günler. İşyeri daha önce SGK'da kayıtlıysa doğru değildir`);
  } else {
    const ayni = oncekiYil.find(b => b.donem === `${yil - 1}-${donem.slice(5)}`);
    if (!ayni) return { uygulanir: false, gerekce: [`${yil - 1} yılının aynı ayının bordrosu Denk'te yok; SGK bildirim yapılan ilk izleyen ayı esas alır, tutarı SGK hesaplar`] };
    const sinirAlti = ayni.satirlar.filter(r => { const g = r.gun ?? 30; return g > 0 && r.s.sgkMatrahi <= sinir * BigInt(g); }).reduce((t, r) => t + (r.gun ?? 30), 0);
    gun = Math.min(buGun, sinirAlti);
    gerekce.push(`${yil - 1} aynı ayında günlük kazancı ${Number(sinir) / 100} TL ve altı bildirilenlerin günü ${sinirAlti}; bu ay ${buGun} gün`);
    if (oncekiYil.length === 12) {
      const enAz = Math.min(...oncekiYil.map(b => b.satirlar.filter(r => (r.gun ?? 30) > 0).length));
      if (buSayi < enAz) return { uygulanir: false, gerekce: [...gerekce, `Bu ay ${buSayi} kişi, ${yil - 1} yılının en az bildirimli ayında ${enAz} kişi: bu ay destek yok`] };
    } else gerekce.push(`${yil - 1} yılının 12 ayının bordrosu Denk'te yok; "en az bildirimli ayın altına düşmeme" şartını SGK denetler`);
  }
  if (!gun) return { uygulanir: false, gun: 0, gerekce };
  const tutar = k.gunluk * BigInt(gun);
  gerekce.push(`${gun} gün × ${Number(k.gunluk) / 100} TL; primlerden mahsup edilir, tutarı SGK hesaplar`);
  return { uygulanir: true, gun, tutar, gerekce };
}

/** Kişinin teşvik bilgileri eksikse ekranda sorulacak sorular. */
export function tesvikSorulari(r: TesvikRaporu): string[] {
  const s = new Set<string>();
  for (const k of r.kisiler) for (const x of k.secenekler) for (const e of x.eksik) s.add(`${k.ad}: ${e}`);
  return [...s];
}

