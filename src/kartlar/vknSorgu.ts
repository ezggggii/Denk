import { DefterHatasi } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import type { Entegrator } from '../ebelge/entegrator.ts';
import { cariler } from './cari.ts';
import { GIB_TEST_VKN, vergiKimligi, type VergiKimlikTuru } from './kimlik.ts';

/**
 * Vergi numarası sorgulama (hizmet: cari.vkn-sorgu; rakip karşılığı R16: Luca "VKN/TCKN ile otomatik cari kart").
 *
 * Kaynaklar, en güveniliri önce:
 *  1. Kontrol hanesi: numara biçimce geçerli mi (internet gerekmez).
 *  2. Bağlı e-belge entegratörü: GİB'in e-Fatura kayıtlı kullanıcı listesi; kayıtlıysa unvan ve posta kutuları gelir.
 *  3. Kendi cari kartlarımız: aynı numara zaten kayıtlı mı (çift kart açılmasın).
 * GİB'in internet vergi dairesindeki "VKN sorgulama" ekranı robot doğrulaması (CAPTCHA) istediği için program tarafından
 * kullanılmaz; e-Fatura'ya kayıtlı olmayanların unvanı kullanıcı tarafından yazılır.
 */
export interface VknSonucu {
  no: string;
  tur: VergiKimlikTuru | null;
  gecerli: boolean;
  /** Entegratör sorgulandıysa */
  eFatura?: boolean;
  unvan?: string;
  postaKutulari?: string[];
  /** Bu numarayla açılmış cari kart */
  mevcutCari?: { kod: string; unvan: string; pasif?: boolean };
  kaynak: 'kontrol-hanesi' | 'entegrator';
  uyari?: string;
}

export async function vknSorgula(depo: TamDepo, no: string, ent?: Entegrator): Promise<VknSonucu> {
  const n = no.replace(/\s/g, '');
  if (!/^\d{10,11}$/.test(n)) throw new DefterHatasi('VKN', 'Vergi numarası 10, TC kimlik numarası 11 hane olmalı');
  const testFirmasi = depo.kart<{ testFirmasi?: boolean }>('firma', 'firma')?.testFirmasi === true;
  const tur = vergiKimligi(n, { testVkn: testFirmasi });
  // Pasif cariler de aranır: cariAc aynı numarayla yeni kart açmayı reddeder.
  const c = cariler(depo, true).find(x => x.vergiNo === n);
  const pasifUyari = c?.pasif ? `Bu numarayla pasif bir cari var (${c.kod}); aynı numarayla yeni cari açılamaz` : undefined;
  const uyar = (u?: string) => [pasifUyari, u].filter(Boolean).join('; ') || undefined;
  const temel: VknSonucu = { no: n, tur, gecerli: !!tur, kaynak: 'kontrol-hanesi', ...(c ? { mevcutCari: { kod: c.kod, unvan: c.unvan, ...(c.pasif ? { pasif: true } : {}) } } : {}), ...(pasifUyari ? { uyari: pasifUyari } : {}) };
  if (!tur) return { ...temel, uyari: uyar(GIB_TEST_VKN.test(n) ? 'GİB test numarası; yalnız deneme firmasında kabul edilir' : 'Kontrol hanesi tutmuyor; numarayı yeniden kontrol edin')! };
  if (!ent) return temel;
  try {
    const k = await ent.kayitliKullanici(n);
    return { ...temel, kaynak: 'entegrator', eFatura: k.kayitli, ...(k.unvan ? { unvan: k.unvan } : {}), ...(k.adaylar?.length ? { postaKutulari: k.adaylar } : {}),
      ...(!k.kayitli ? { uyari: uyar('e-Fatura kayıtlı kullanıcısı değil: unvanı faturadan yazın, satışta e-Arşiv fatura kesilir')! } : {}) };
  } catch (e) {
    return { ...temel, uyari: uyar(`Entegratöre ulaşılamadı: ${(e as Error).message}`)! };
  }
}
