import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariBul, cariGuncelle, cariOku } from '../kartlar/cari.ts';
import type { EtiketAdayi } from './rest.ts';
import { baglantilar, type Baglanti } from '../genel/baglanti.ts';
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

export interface KurulumSecenegi {
  fetch?: typeof fetch;
  /** Alıcı posta kutusu seçimi (cariEtiketSecici) */
  etiketSec?: (vkn: string, adaylar: EtiketAdayi[]) => string | undefined;
  /** Deneme firmasıysa canlı ortama bağlanılmaz */
  testFirmasi?: boolean;
}

export function entegratorKur(b: Pick<Baglanti, 'tur' | 'acik' | 'ayarlar'>, anahtarOku: () => string | undefined, secenek: KurulumSecenegi = {}): Entegrator {
  if (b.tur !== 'entegrator') throw new DefterHatasi('BAGLANTI', 'Bu bağlantı bir entegratör bağlantısı değil');
  if (!b.acik) throw new DefterHatasi('BAGLANTI', 'Entegratör bağlantısı kapalı');
  const saglayici = (b.ayarlar.saglayici ?? '') as EntegratorKodu;
  const ortam = b.ayarlar.ortam === 'canli' ? 'canli' : 'test';
  if (saglayici === 'test') return new TestEntegratoru();
  if (ortam === 'canli' && secenek.testFirmasi) throw new DefterHatasi('BAGLANTI', 'Deneme firması canlı entegratöre bağlanamaz; yalnız test ortamı kullanılabilir');
  if (saglayici !== 'nilvera' && saglayici !== 'nes') throw new DefterHatasi('BAGLANTI', `Desteklenmeyen entegratör: "${b.ayarlar.saglayici ?? ''}"`);
  const anahtar = anahtarOku();
  if (!anahtar) throw new DefterHatasi('BAGLANTI', 'Entegratör API anahtarı anahtar zincirinde bulunamadı; Ayarlar > e-Belge\'dan girin');
  const ortak = { anahtar, ortam, ...(secenek.fetch ? { fetch: secenek.fetch } : {}), ...(secenek.etiketSec ? { etiketSec: secenek.etiketSec } : {}) } as const;
  if (saglayici === 'nilvera') return new NilveraEntegratoru(ortak);
  return new NesEntegratoru({ ...ortak, ...(b.ayarlar.gondericiEtiketi ? { gondericiEtiketi: b.ayarlar.gondericiEtiketi } : {}) });
}

/**
 * Cari kartta saklanan posta kutusu seçimini bağlayıcıya verir: alıcının VKN'siyle cari bulunur, kartta seçilmiş
 * e-Fatura ya da e-İrsaliye etiketi adaylar arasındaysa o kullanılır. Seçim yoksa ya da artık geçerli değilse undefined
 * (bağlayıcı tahmin eder; birden çok aday varsa kullanıcıya postaKutusuSec ile seçtirilmeli).
 */
export function cariEtiketSecici(depo: TamDepo) {
  return (vkn: string, adaylar: EtiketAdayi[], tur: 'fatura' | 'irsaliye' = 'fatura'): string | undefined => {
    const c = cariBul(depo, vkn);
    if (!c) return undefined;
    // e-İrsaliye ve e-Fatura posta kutuları ayrıdır: her belge türü yalnız kendi seçimine bakar.
    const e = tur === 'irsaliye' ? c.irsaliyeEtiketi : c.ebelgeEtiketi;
    return e && adaylar.some(a => a.etiket === e) ? e : undefined;
  };
}

/**
 * Alıcının posta kutularını entegratörden sorar. Birden çok aday varsa ve cari kartta seçim yoksa `secimGerekli`
 * döner; arayüz adayları gösterip postaKutusuSec ile kaydeder.
 */
export async function postaKutulari(depo: TamDepo, ent: Entegrator, cariKodu: string) {
  const c = cariOku(depo, cariKodu);
  if (!c?.vergiNo) throw new DefterHatasi('BULUNAMADI', 'Carinin vergi numarası yok');
  const k = await ent.kayitliKullanici(c.vergiNo);
  const adaylar = k.adaylar ?? (k.etiket ? [k.etiket] : []);
  const secili = c.ebelgeEtiketi && adaylar.includes(c.ebelgeEtiketi) ? c.ebelgeEtiketi : undefined;
  return { kayitli: k.kayitli, adaylar, secili, kullanilacak: secili ?? k.etiket, secimGerekli: adaylar.length > 1 && !secili };
}

/** Kullanıcının seçtiği alıcı posta kutusunu cari karta yazar (denetim izine geçer). */
export function postaKutusuSec(depo: TamDepo, cariKodu: string, etiket: string, kim: Kullanici, tur: 'e-fatura' | 'e-irsaliye' = 'e-fatura') {
  return cariGuncelle(depo, cariKodu, tur === 'e-fatura' ? { ebelgeEtiketi: etiket } : { irsaliyeEtiketi: etiket }, kim);
}

/**
 * Programın açık entegratör bağlantısını kurar (gece işleri ve e-belge ekranları için). Bağlantı yoksa undefined.
 * API anahtarı anahtar zincirinden (kasa) bağlantının `gizliAnahtar` adıyla okunur.
 */
export async function acikEntegrator(depo: TamDepo, kasa: { oku(ad: string): Promise<string | undefined> }, secenek: Pick<KurulumSecenegi, 'fetch'> = {}): Promise<Entegrator | undefined> {
  const b = baglantilar(depo).find(x => x.tur === 'entegrator' && x.acik);
  if (!b) return undefined;
  const anahtar = b.gizliAnahtar ? await kasa.oku(b.gizliAnahtar) : undefined;
  const firma = depo.kart<{ testFirmasi?: boolean }>('firma', 'firma');
  return entegratorKur(b, () => anahtar, { ...secenek, etiketSec: cariEtiketSecici(depo), testFirmasi: firma?.testFirmasi === true });
}
