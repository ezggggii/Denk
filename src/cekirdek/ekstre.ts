import type { Fis } from './defter.ts';
import type { Kurus } from './para.ts';

/** Bir hesap kodunun kendisini ve altındaki hesapları kapsar: "120.0001" → "120.0001", "120.0001.01". */
export const hesabaDahil = (kod: string, hesap: string) => kod === hesap || kod.startsWith(`${hesap}.`);

export interface EkstreSatiri {
  tarih: string;
  yevmiyeNo: number;
  aciklama: string;
  kaynakBelge?: string;
  borc: Kurus;
  alacak: Kurus;
  /** Borç - alacak, yürüyen */
  bakiye: Kurus;
  /** Ters kayıtla iptal edilmiş ya da başka fişi iptal eden satır */
  iptal: boolean;
}

export interface Ekstre {
  hesap: string | readonly string[];
  /** Başlangıç tarihinden önceki bakiye (borç - alacak) */
  devir: Kurus;
  satirlar: EkstreSatiri[];
  toplamBorc: Kurus;
  toplamAlacak: Kurus;
  /** Bitiş tarihindeki bakiye (borç - alacak) */
  bakiye: Kurus;
}

/**
 * Hesap ekstresi. Bakiye her zaman defterden hesaplanır, ayrıca tutulmaz; böylece kart ile defter asla ayrışmaz.
 * Sıra: tarih, sonra yevmiye no.
 */
export function hesapEkstresi(fisler: readonly Fis[], hesap: string | readonly string[], bas = '0000-01-01', bit = '9999-12-31'): Ekstre {
  const hesaplar = typeof hesap === 'string' ? [hesap] : hesap;
  let devir = 0n, toplamBorc = 0n, toplamAlacak = 0n;
  const ham: Omit<EkstreSatiri, 'bakiye'>[] = [];
  for (const f of fisler) {
    if (f.tarih > bit) continue;
    for (const s of f.satirlar) {
      if (!hesaplar.some(h => hesabaDahil(s.hesap, h))) continue;
      if (f.tarih < bas) { devir += s.borc - s.alacak; continue; }
      ham.push({
        tarih: f.tarih, yevmiyeNo: f.yevmiyeNo, aciklama: s.aciklama ?? f.aciklama, borc: s.borc, alacak: s.alacak,
        iptal: f.iptalEdenFis !== undefined || f.tersKayitOlduguFis !== undefined,
        ...(f.kaynakBelge !== undefined ? { kaynakBelge: f.kaynakBelge } : {}),
      });
      toplamBorc += s.borc; toplamAlacak += s.alacak;
    }
  }
  ham.sort((a, b) => a.tarih.localeCompare(b.tarih) || a.yevmiyeNo - b.yevmiyeNo);
  let bakiye = devir;
  const satirlar = ham.map(s => ({ ...s, bakiye: (bakiye += s.borc - s.alacak) }));
  return { hesap, devir, satirlar, toplamBorc, toplamAlacak, bakiye };
}

/** Hesabın verilen tarihteki bakiyesi (borç - alacak). */
export function hesapBakiyesi(fisler: readonly Fis[], hesap: string, tarih = '9999-12-31'): Kurus {
  let b = 0n;
  for (const f of fisler) if (f.tarih <= tarih) for (const s of f.satirlar) if (hesabaDahil(s.hesap, hesap)) b += s.borc - s.alacak;
  return b;
}
