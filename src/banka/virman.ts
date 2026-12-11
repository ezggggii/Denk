import { DefterHatasi, dovizTL, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { oranla, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { dovizBakiyesi, nakitBakiyesi, nakitHesapOku } from '../kartlar/nakit.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';

/**
 * Virman (hizmet: banka.virman): kendi kasa ve banka hesapları arasında para transferi.
 * Virman gelir veya gider değildir; tek istisna dövizli virmanda doğan kur farkıdır (646 Kambiyo Kârları / 656 Kambiyo Zararları).
 * - Aynı para biriminde (TL→TL, USD→USD) iki uç aynı tutarla yazılır.
 * - Döviz hesabından çıkan dövizin TL'si hesabın defter (ortalama) değeriyle, giren tarafın TL'si işlem kuruyla yazılır; fark kur farkıdır.
 * - Döviz bozdurma/alım (USD→TL, TL→USD) aynı kuralla; kur bankanın uyguladığı kurdur, kaynağı yazılır.
 * - Kasa eksiye düşemez, çıkış hesabında yeterli döviz olmalıdır.
 */
export interface VirmanGirdisi {
  cikisHesabi: string; girisHesabi: string; tarih: string; aciklama: string;
  /** Çıkan tutar: TL hesapta kuruş, döviz hesabında döviz kuruşu (sent) */
  cikisTutari: bigint;
  /** Giren tutar: farklı para biriminde zorunlu; aynı birimde verilmez */
  girisTutari?: bigint;
  /** Dövizli uç için işlem kuru ve kaynağı (TCMB bülteni veya banka dekontu) */
  kur?: { kur: string; kaynak?: string };
}

export function virmanYap(depo: TamDepo, defter: Defter, g: VirmanGirdisi, kim: Kullanici): Fis {
  const c = nakitHesapOku(depo, g.cikisHesabi), gi = nakitHesapOku(depo, g.girisHesabi);
  if (!c || !gi) throw new DefterHatasi('BULUNAMADI', 'Virman hesaplarından biri yok');
  if (c.kod === gi.kod) throw new DefterHatasi('VIRMAN', 'Aynı hesaba virman yapılamaz');
  if (c.pasif || gi.pasif) throw new DefterHatasi('PASIF', 'Pasif hesaba virman yapılamaz');
  if (g.cikisTutari <= 0n) throw new DefterHatasi('TUTAR', 'Tutar pozitif olmalı');
  const ayni = c.paraBirimi === gi.paraBirimi;
  if (ayni && g.girisTutari !== undefined && g.girisTutari !== g.cikisTutari) throw new DefterHatasi('VIRMAN', 'Aynı para biriminde giren ve çıkan tutar eşit olmalı');
  if (!ayni && (g.girisTutari === undefined || g.girisTutari <= 0n)) throw new DefterHatasi('VIRMAN', 'Farklı para biriminde giren tutar zorunlu');
  const dovizli = c.paraBirimi !== 'TRY' || gi.paraBirimi !== 'TRY';
  if (dovizli && !g.kur) throw new DefterHatasi('DOVIZ', 'Dövizli virmanda kur zorunlu');
  const kaynak = g.kur?.kaynak ? { kaynak: g.kur.kaynak } : {};
  const fisler = depo.fisler();

  // Çıkış ucu: TL hesapta tutar; dövizde defter değeri (ortalama TL / döviz)
  let cikisTL: Kurus;
  let cikisKuru: string | undefined;
  if (c.paraBirimi === 'TRY') {
    cikisTL = g.cikisTutari;
    if (c.tur === 'kasa' && nakitBakiyesi(fisler, c, g.tarih).tl < cikisTL) throw new DefterHatasi('KASA_EKSI', `${c.kod} kasasında yeterli para yok`);
  } else {
    const dv = dovizBakiyesi(fisler, c.hesap, g.tarih).get(c.paraBirimi) ?? 0n;
    if (dv < g.cikisTutari) throw new DefterHatasi('KASA_EKSI', `${c.kod} hesabında yeterli ${c.paraBirimi} yok`);
    const tl = hesapBakiyesi(fisler, c.hesap, g.tarih);
    cikisTL = g.cikisTutari === dv ? tl : oranla(tl, g.cikisTutari, dv);
    // Kur 8 ondalıkla sınırlı; büyük tutarda döviz × kur defter değerinden 1 kuruştan fazla sapabilir.
    // O durumda TL, yazılan kurla hesaplanan tutara çekilir (kalan birkaç kuruş değerlemede kapanır).
    cikisKuru = kurYaz(cikisTL, g.cikisTutari, '1', true);
    const hesaplanan = dovizTL({ birim: c.paraBirimi, tutar: g.cikisTutari, kur: cikisKuru });
    if (hesaplanan - cikisTL > 1n || cikisTL - hesaplanan > 1n) cikisTL = hesaplanan;
  }
  // Giriş ucu
  const girisMiktari = ayni ? g.cikisTutari : g.girisTutari!;
  const girisTL = gi.paraBirimi === 'TRY' ? girisMiktari
    : c.paraBirimi === gi.paraBirimi ? cikisTL
    : dovizTL({ birim: gi.paraBirimi, tutar: girisMiktari, kur: g.kur!.kur });

  const satirlar: FisSatiri[] = [
    { hesap: gi.hesap, borc: girisTL, alacak: 0n, ...(gi.paraBirimi !== 'TRY' ? { doviz: { birim: gi.paraBirimi, tutar: girisMiktari, kur: c.paraBirimi === gi.paraBirimi ? cikisKuru! : g.kur!.kur, ...kaynak } } : {}) },
    { hesap: c.hesap, borc: 0n, alacak: cikisTL, ...(c.paraBirimi !== 'TRY' ? { doviz: { birim: c.paraBirimi, tutar: g.cikisTutari, kur: cikisKuru! } } : {}) },
  ];
  const fark = girisTL - cikisTL;
  if (fark > 0n) satirlar.push({ hesap: '646', borc: 0n, alacak: fark, aciklama: 'Kur farkı (virman)' });
  if (fark < 0n) satirlar.push({ hesap: '656', borc: -fark, alacak: 0n, aciklama: 'Kur farkı (virman)' });
  return depo.islemde(() => {
    const no = depo.seriSonraki(`virman-${g.tarih.slice(0, 4)}`);
    return defter.kaydet({ tarih: g.tarih, aciklama: g.aciklama || `Virman ${c.ad} → ${gi.ad}`, kaynakBelge: `VIR-${g.tarih.slice(0, 4)}-${String(no).padStart(6, '0')}`, satirlar }, kim);
  });
}

/**
 * Döviz satırı için defterin kabul edeceği kur metni: TL / döviz, 6 ondalık. Defter döviz × kur ile TL'yi ±1 kuruş tolerans ile
 * karşılaştırdığından ortalama maliyetten gelen TL için türetilmiş kur yazılır; işlem kuru ise aynen yazılır.
 */
function kurYaz(tl: Kurus, doviz: bigint, islemKuru: string, turet: boolean): string {
  if (!turet) return islemKuru;
  const olcek = 100_000_000n;
  const k = (tl * olcek * 2n + doviz) / (doviz * 2n);
  const s = k.toString().padStart(9, '0');
  return `${s.slice(0, -8)}.${s.slice(-8)}`.replace(/\.?0+$/, '') || '0';
}
