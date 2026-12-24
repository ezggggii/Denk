import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { ANA_HESAPLAR, anaHesap } from '../cekirdek/hesapPlani.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariler } from './cari.ts';
import { nakitHesaplar } from './nakit.ts';

/**
 * Hesap planına elle eklenen alt hesaplar (hizmet: hesap.alt-hesap). Kullanıcı kararı (24 Ara): stok kartı ön muhasebenin
 * takibidir, hesap planına ekleme ayrı bir iştir ve genel muhasebeye destektir. Alt hesap ürün başına değil grup başına
 * açılır (153.01 İçecekler, 153.02 Temizlik); stok kartı bu alt hesaba bağlanır. Kod ana hesabın altında iki haneli sıra
 * alır; elle de verilebilir (ana.xx ya da ana.xx.yyy). Defterde kullanılmış alt hesap silinmez, yalnız pasif yapılır.
 */
export interface AltHesap { kod: string; ad: string; ust: string; aciklama?: string; pasif?: boolean; acan: string; tarih: string }
const KART = 'alt-hesap';
const YAZABILIR = new Set(['sahip', 'mali-musavir', 'musavir-calisani']);
export const altHesaplar = (depo: TamDepo) => depo.kartlar<AltHesap>(KART);

export function altHesapAc(depo: TamDepo, g: { ust: string; ad: string; kod?: string; aciklama?: string }, kim: Kullanici, simdi = new Date()): AltHesap {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', 'Hesap planına işletme sahibi ya da mali müşavir ekler');
  const ust = g.ust.trim(), ad = g.ad.trim();
  if (!ad || ad.length > 120) throw new DefterHatasi('GIRDI', 'Alt hesap adı boş ya da çok uzun');
  const ana = anaHesap(ust);
  if (!ana) throw new DefterHatasi('HESAP', `Hesap planında yok: ${ust}`);
  if (ana.tur === 'nazim') throw new DefterHatasi('HESAP', 'Nazım hesaplara alt hesap buradan açılmaz');
  const kullanilan = kullanilanKodlar(depo);
  return depo.islemde(() => {
    let kod = g.kod?.trim();
    if (kod) {
      if (!kod.startsWith(`${ust}.`) || !/^\d{3}(\.\d{1,4}){1,2}$/.test(kod)) throw new DefterHatasi('HESAP', `Alt hesap kodu ${ust}. ile başlamalı (örn. ${ust}.01)`);
      if (kullanilan.has(kod)) throw new DefterHatasi('TEKRAR', `${kod} kodu kullanılıyor`);
    } else {
      for (;;) {
        const n = depo.seriSonraki(`hesap-grup-${ust}`);
        if (n > 99) throw new DefterHatasi('ALT_HESAP', `${ust} altında iki haneli boş kod kalmadı; kodu elle yazın`);
        kod = `${ust}.${String(n).padStart(2, '0')}`;
        if (!kullanilan.has(kod)) break;
      }
    }
    const h: AltHesap = { kod, ad, ust, ...(g.aciklama?.trim() ? { aciklama: g.aciklama.trim() } : {}), acan: kim.id, tarih: simdi.toISOString() };
    depo.kartYaz(KART, kod, h);
    return h;
  });
}

export function altHesapDurumu(depo: TamDepo, kod: string, pasif: boolean, kim: Kullanici): AltHesap {
  if (!YAZABILIR.has(kim.rol)) throw new DefterHatasi('YETKI', 'Hesap planını işletme sahibi ya da mali müşavir değiştirir');
  const h = depo.kart<AltHesap>(KART, kod); if (!h) throw new DefterHatasi('BULUNAMADI', `Alt hesap yok: ${kod}`);
  const y = { ...h, pasif }; depo.kartYaz(KART, kod, y); return y;
}

function kullanilanKodlar(depo: TamDepo): Set<string> {
  const s = new Set<string>(altHesaplar(depo).map(h => h.kod));
  for (const f of depo.fisler()) for (const x of f.satirlar) s.add(x.hesap);
  for (const c of cariler(depo)) { if (c.alacakHesabi) s.add(c.alacakHesabi); if (c.borcHesabi) s.add(c.borcHesabi); }
  return s;
}

/**
 * Hesap planı ekranı: bütün ana hesaplar sınıf ve grup sırasıyla; altlarında elle açılan alt hesaplar, carilerin ve kasa/banka
 * hesaplarının alt hesapları, defterde kullanılıp adı olmayan kodlar. Her hesabın defterde kullanılıp kullanılmadığı ve bakiyesi.
 */
export function hesapPlaniListesi(depo: TamDepo) {
  const bakiye = new Map<string, bigint>(), hareket = new Set<string>();
  for (const f of depo.fisler()) for (const x of f.satirlar) { bakiye.set(x.hesap, (bakiye.get(x.hesap) ?? 0n) + x.borc - x.alacak); hareket.add(x.hesap); }
  const altlar = new Map<string, { kod: string; ad: string; kaynak: 'elle' | 'cari' | 'kasa-banka' | 'defter'; pasif?: boolean }>();
  for (const h of altHesaplar(depo)) altlar.set(h.kod, { kod: h.kod, ad: h.ad, kaynak: 'elle', ...(h.pasif ? { pasif: true } : {}) });
  for (const c of cariler(depo, true)) for (const k of [c.alacakHesabi, c.borcHesabi]) if (k && !altlar.has(k)) altlar.set(k, { kod: k, ad: c.unvan, kaynak: 'cari' });
  try { for (const n of nakitHesaplar(depo, true)) if (n.hesap && !altlar.has(n.hesap)) altlar.set(n.hesap, { kod: n.hesap, ad: n.ad, kaynak: 'kasa-banka' }); } catch { /* nakit kartı yok */ }
  for (const k of hareket) if (k.includes('.') && !altlar.has(k)) altlar.set(k, { kod: k, ad: '', kaynak: 'defter' });
  const grupAdi = (k: string) => k.slice(0, 2);
  return ANA_HESAPLAR.map(a => {
    const alt = [...altlar.values()].filter(x => x.kod.slice(0, 3) === a.kod).sort((x, y) => x.kod.localeCompare(y.kod, 'tr', { numeric: true }))
      .map(x => ({ ...x, bakiye: bakiye.get(x.kod) ?? 0n, kullanildi: hareket.has(x.kod) }));
    const ust = (bakiye.get(a.kod) ?? 0n) + alt.reduce((t, x) => t + x.bakiye, 0n);
    return { kod: a.kod, ad: a.ad, tur: a.tur, normal: a.normal, sinif: a.kod[0], grup: grupAdi(a.kod), bakiye: ust, kullanildi: hareket.has(a.kod) || alt.some(x => x.kullanildi), alt };
  });
}
