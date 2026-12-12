import type { Fis } from '../cekirdek/defter.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { nakitHesaplar } from '../kartlar/nakit.ts';
import { evraklar } from '../banka/cekSenet.ts';
import { faturalar, faturaIptali } from '../belge/fatura.ts';
import { acikFaturalar } from '../kartlar/tahsilat.ts';

/**
 * Gelir-gider özeti ve nakit akışı (hizmet: rapor.ozet). İşletme sahibinin "bu ay ne kazandım, kasada ne var, önümüzdeki
 * günlerde ne girecek ne çıkacak" sorularına defterden cevap verir.
 */
export interface AylikOzet { ay: string; gelir: Kurus; gider: Kurus; fark: Kurus }

export function gelirGiderOzeti(fisler: readonly Fis[], yil: number): AylikOzet[] {
  const m = new Map<string, AylikOzet>();
  for (let a = 1; a <= 12; a++) { const ay = `${yil}-${String(a).padStart(2, '0')}`; m.set(ay, { ay, gelir: 0n, gider: 0n, fark: 0n }); }
  for (const f of fisler) {
    const o = m.get(f.tarih.slice(0, 7));
    if (!o || f.kaynakBelge?.startsWith('KAPANIS-')) continue;
    for (const s of f.satirlar) {
      // Gelir: 60, 64, 67. 61 (indirimler), 62, 63 (faaliyet giderleri), 65, 66, 68 ve 7/A gider tarafında.
      if (/^(60|64|67)/.test(s.hesap)) o.gelir += s.alacak - s.borc;
      else if (/^(6[1-3]|6[5-6]|68|7)/.test(s.hesap)) o.gider += s.borc - s.alacak;
    }
  }
  return [...m.values()].map(o => ({ ...o, fark: o.gelir - o.gider }));
}

export interface NakitAkisi { bugunkuNakit: Kurus; beklenenGiris: { tarih: string; aciklama: string; tutar: Kurus }[]; beklenenCikis: { tarih: string; aciklama: string; tutar: Kurus }[]; gunluk: { tarih: string; bakiye: Kurus }[] }

/** Önümüzdeki gün sayısı için nakit tahmini: açık satış faturası vadeleri, alış vadeleri, çek-senet vadeleri. */
export function nakitAkisi(depo: TamDepo, bugun: string, gun = 30): NakitAkisi {
  const fisler = depo.fisler();
  const nakitH = nakitHesaplar(depo).map(h => h.hesap);
  let bugunkuNakit = 0n;
  for (const f of fisler) if (f.tarih <= bugun) for (const s of f.satirlar) if (nakitH.some(h => s.hesap === h || s.hesap.startsWith(`${h}.`))) bugunkuNakit += s.borc - s.alacak;
  const son = new Date(Date.parse(bugun) + gun * 86_400_000).toISOString().slice(0, 10);
  const giris: NakitAkisi['beklenenGiris'] = [], cikis: NakitAkisi['beklenenCikis'] = [];
  // Faturanın tahsil edilmiş ya da ödenmiş kısmı beklenen giriş/çıkış değildir: cari bakiyesinden (FIFO) kalan açık tutar alınır.
  const acik = new Map<string, Map<string, Kurus>>();
  const acikTutar = (taraf: 'alacak' | 'borc', cariKodu: string, no: string) => {
    const k = `${taraf}|${cariKodu}`;
    if (!acik.has(k)) acik.set(k, new Map(acikFaturalar(depo, cariKodu, bugun, taraf).map(a => [a.no, a.acik])));
    return acik.get(k)!.get(no) ?? 0n;
  };
  for (const f of faturalar(depo)) {
    if (!f.vadeTarihi || f.vadeTarihi <= bugun || f.vadeTarihi > son) continue;
    if (faturaIptali(depo, f.tur === 'satis' ? f.no : `alis:${f.cariVergiNo ?? f.cariKodu}:${f.no}`)) continue;
    // İleri tarihli fatura henüz cari bakiyesinde yok; tamamı beklenir.
    const tutar = f.tarih <= bugun ? acikTutar(f.tur === 'satis' ? 'alacak' : 'borc', f.cariKodu, f.no) : f.toplam.odenecekTL;
    if (tutar <= 0n) continue;
    (f.tur === 'satis' ? giris : cikis).push({ tarih: f.vadeTarihi, aciklama: `${f.no} ${f.cariUnvan}`, tutar });
  }
  for (const e of evraklar(depo)) {
    if (e.vade <= bugun || e.vade > son) continue;
    if (['portfoy', 'tahsilde'].includes(e.durum)) giris.push({ tarih: e.vade, aciklama: `Çek/senet ${e.seriNo}`, tutar: e.tutar });
    if (e.durum === 'verildi') cikis.push({ tarih: e.vade, aciklama: `Verilen çek/senet ${e.seriNo}`, tutar: e.tutar });
  }
  const gunluk: NakitAkisi['gunluk'] = [];
  let b = bugunkuNakit;
  for (let i = 1; i <= gun; i++) {
    const t = new Date(Date.parse(bugun) + i * 86_400_000).toISOString().slice(0, 10);
    b += giris.filter(x => x.tarih === t).reduce((a, x) => a + x.tutar, 0n) - cikis.filter(x => x.tarih === t).reduce((a, x) => a + x.tutar, 0n);
    gunluk.push({ tarih: t, bakiye: b });
  }
  return { bugunkuNakit, beklenenGiris: giris.sort((a, c) => a.tarih.localeCompare(c.tarih)), beklenenCikis: cikis.sort((a, c) => a.tarih.localeCompare(c.tarih)), gunluk };
}
