import { DefterHatasi } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { baglantilar } from '../genel/baglanti.ts';
import { AmazonIstemci } from './amazon.ts';
import { HepsiburadaIstemci } from './hepsiburada.ts';
import { N11Istemci } from './n11.ts';
import type { PaketKaynagi, Pazaryeri } from './pazaryeri.ts';

/**
 * Hepsiburada, n11 ve Amazon bağlantıları. Kimlik bilgileri bilgisayarın anahtar zincirinde (kasa) JSON olarak durur;
 * veritabanında yalnız gizli olmayan ayarlar (satıcı kimliği, entegratör adı, ortam).
 *  - hepsiburada: ayarlar { saticiId, entegratorAdi, ortam }, kasa { servisAnahtari }
 *  - n11: ayarlar { ortam }, kasa { appKey, appSecret }
 *  - amazon: ayarlar { ortam }, kasa { istemciKimligi, istemciSirri, yenilemeBelirteci }
 */
export type DigerPazaryeri = Exclude<Pazaryeri, 'trendyol'>;
export const DIGER_PAZARYERLERI: readonly DigerPazaryeri[] = ['hepsiburada', 'n11', 'amazon'];
export const pazaryeriKasaAdi = (pz: DigerPazaryeri, ortam: 'test' | 'canli') => `${pz}-${ortam}`;

/** Kasadan okunan gizli bilgiyle istemci kurar. */
export function pazaryeriIstemcisi(pz: DigerPazaryeri, ayarlar: Record<string, string>, sir: Record<string, string>, fetchF?: typeof fetch): PaketKaynagi {
  const ortam = ayarlar.ortam === 'canli' ? 'canli' : 'test';
  const f = fetchF ? { fetch: fetchF } : {};
  if (pz === 'hepsiburada') return new HepsiburadaIstemci({ saticiId: ayarlar.saticiId ?? '', entegratorAdi: ayarlar.entegratorAdi ?? '', servisAnahtari: sir.servisAnahtari ?? '', ortam, ...f });
  if (pz === 'n11') return new N11Istemci({ appKey: sir.appKey ?? '', appSecret: sir.appSecret ?? '', ...f });
  return new AmazonIstemci({ istemciKimligi: sir.istemciKimligi ?? '', istemciSirri: sir.istemciSirri ?? '', yenilemeBelirteci: sir.yenilemeBelirteci ?? '', ortam, ...f });
}

export async function acikPazaryeri(depo: TamDepo, pz: DigerPazaryeri, kasa: { oku(ad: string): Promise<string | undefined> } | undefined, fetchF?: typeof fetch): Promise<PaketKaynagi> {
  const b = baglantilar(depo).find(x => x.tur === 'pazaryeri' && x.ayarlar.saglayici === pz && x.acik);
  if (!b?.gizliAnahtar || !kasa) throw new DefterHatasi('BAGLANTI', `${pz} bağlantısı kurulmadı (Ayarlar > Bağlantılar)`);
  const sir = await kasa.oku(b.gizliAnahtar);
  if (!sir) throw new DefterHatasi('BAGLANTI', `${pz} anahtarı anahtar zincirinde bulunamadı; bağlantıyı yeniden kurun`);
  return pazaryeriIstemcisi(pz, b.ayarlar, JSON.parse(sir) as Record<string, string>, fetchF);
}
