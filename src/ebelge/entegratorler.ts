import { DefterHatasi } from '../cekirdek/defter.ts';
import type { Baglanti } from '../genel/baglanti.ts';
import { TestEntegratoru, type Entegrator } from './entegrator.ts';
import { NilveraEntegratoru } from './nilvera.ts';
import { NesEntegratoru } from './nes.ts';

/**
 * Desteklenen özel entegratörler ve bağlantı ayarından entegratör kurma.
 * Seçim (kullanıcı, 2026-12-06): birincil Nilvera, yedek NES Bilişim. Karşılaştırma ve gerekçe:
 * https://claude.ai/artifact/1CMtuHQsG34k1Tcu64ATNr
 * Bağlantı ayarında yalnız `saglayici`, `ortam` ve (NES için) `gondericiEtiketi` durur; API anahtarı anahtar
 * zincirindedir ve `anahtarOku` ile verilir.
 */
export const ENTEGRATORLER = [
  { kod: 'nilvera', ad: 'Nilvera', oncelik: 1, belgeler: ['e-fatura', 'e-arsiv', 'e-irsaliye', 'e-smm', 'e-mm', 'e-defter'], gelistirici: 'https://developer.nilvera.com' },
  { kod: 'nes', ad: 'NES Bilişim', oncelik: 2, belgeler: ['e-fatura', 'e-arsiv', 'e-irsaliye', 'e-smm', 'e-mm', 'e-defter'], gelistirici: 'https://developertest.nes.com.tr/docs' },
  { kod: 'test', ad: 'Test (gönderim yapmaz)', oncelik: 9, belgeler: ['e-fatura', 'e-arsiv'], gelistirici: '' },
] as const;
export type EntegratorKodu = typeof ENTEGRATORLER[number]['kod'];

export function entegratorKur(b: Pick<Baglanti, 'tur' | 'acik' | 'ayarlar'>, anahtarOku: () => string | undefined, secenek: { fetch?: typeof fetch } = {}): Entegrator {
  if (b.tur !== 'entegrator') throw new DefterHatasi('BAGLANTI', 'Bu bağlantı bir entegratör bağlantısı değil');
  if (!b.acik) throw new DefterHatasi('BAGLANTI', 'Entegratör bağlantısı kapalı');
  const saglayici = (b.ayarlar.saglayici ?? '') as EntegratorKodu;
  const ortam = b.ayarlar.ortam === 'canli' ? 'canli' : 'test';
  if (saglayici === 'test') return new TestEntegratoru();
  if (saglayici !== 'nilvera' && saglayici !== 'nes') throw new DefterHatasi('BAGLANTI', `Desteklenmeyen entegratör: "${b.ayarlar.saglayici ?? ''}"`);
  const anahtar = anahtarOku();
  if (!anahtar) throw new DefterHatasi('BAGLANTI', 'Entegratör API anahtarı anahtar zincirinde bulunamadı; Ayarlar > Bağlantılar\'dan girin');
  const ortak = { anahtar, ortam, ...(secenek.fetch ? { fetch: secenek.fetch } : {}) } as const;
  if (saglayici === 'nilvera') return new NilveraEntegratoru(ortak);
  return new NesEntegratoru({ ...ortak, ...(b.ayarlar.gondericiEtiketi ? { gondericiEtiketi: b.ayarlar.gondericiEtiketi } : {}) });
}
