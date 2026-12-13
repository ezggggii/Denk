import { EBELGE_ESIKLERI } from '../cekirdek/kurallar.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { Fis } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { pazaryeriPaketleri } from '../pazaryeri/pazaryeri.ts';

/**
 * e-Fatura ve e-Defter'e geçiş bekçisi (hizmet: ebelge.tur-kontrolu; VUK GT 509).
 * Bir yılın brüt satış hasılatı eşiği (genel 3 milyon TL; internetten satışta 500 bin TL) aşarsa izleyen yılın 1 Temmuz'undan
 * e-Fatura, ondan sonraki yılbaşından e-Defter zorunludur. Hasılat defterden okunur (60 brüt satışlar, kapanış hariç);
 * firma beyan ederse beyan kullanılır. Pazaryeri bağlantısı varsa internetten satış eşiği uygulanır.
 * Eşiğin %90'ına gelindiğinde "yaklaşıyor" uyarısı verilir.
 */
export type GecisDurumu = 'gerekmez' | 'yaklasiyor' | 'gelecek-yil' | 'zorunlu';
export interface EFaturaGecisi { durum: GecisDurumu; neden: string; esik: Kurus; hasilat: { oncekiYil: Kurus; buYil: Kurus }; eFaturaBaslangic?: string; eDefterBaslangic?: string }

export function brutSatisHasilati(fisler: readonly Fis[], yil: number, bit?: string): Kurus {
  return fisler.filter(f => f.tarih.startsWith(String(yil)) && (!bit || f.tarih <= bit) && !f.kaynakBelge?.startsWith('KAPANIS-'))
    .flatMap(f => f.satirlar).filter(s => /^60[012]/.test(s.hesap)).reduce((a, s) => a + s.alacak - s.borc, 0n);
}

export function eFaturaGecisi(depo: TamDepo, tarih: string, beyan: { oncekiYilHasilat?: Kurus; internettenSatis?: boolean } = {}): EFaturaGecisi {
  const f = firmaOku(depo);
  const e = EBELGE_ESIKLERI.gecerli(tarih).deger;
  const internet = beyan.internettenSatis ?? pazaryeriPaketleri(depo).length > 0;
  const esik = internet ? e.eTicaretHasilat : e.eFaturaHasilat;
  const yil = Number(tarih.slice(0, 4));
  const fisler = depo.fisler();
  const hasilat = { oncekiYil: beyan.oncekiYilHasilat ?? brutSatisHasilati(fisler, yil - 1), buYil: brutSatisHasilati(fisler, yil, tarih) };
  const ay = String(e.eFaturaGecisAyi).padStart(2, '0');
  const tur = internet ? 'internetten satış eşiği' : 'eşik';
  if (f?.eFatura) return { durum: 'gerekmez', neden: 'Firma e-Fatura kullanıcısı', esik, hasilat };
  if (hasilat.oncekiYil >= esik) {
    const bas = `${yil}-${ay}-01`;
    return { durum: 'zorunlu', neden: `${yil - 1} brüt satışı ${tlYaz(hasilat.oncekiYil)} TL, ${tur} ${tlYaz(esik)} TL'yi aştı: ${bas} gününden itibaren e-Fatura, ${yil + 1}-01-01'den e-Defter zorunlu${tarih < bas ? '; başvuruyu şimdiden yapın' : ''}`,
      esik, hasilat, eFaturaBaslangic: bas, eDefterBaslangic: `${yil + 1}-01-01` };
  }
  if (hasilat.buYil >= esik) return { durum: 'gelecek-yil', neden: `${yil} brüt satışı ${tlYaz(hasilat.buYil)} TL ile ${tur} ${tlYaz(esik)} TL'yi aştı: ${yil + 1}-${ay}-01'den e-Fatura, ${yil + 2}-01-01'den e-Defter zorunlu olacak`,
    esik, hasilat, eFaturaBaslangic: `${yil + 1}-${ay}-01`, eDefterBaslangic: `${yil + 2}-01-01` };
  if (hasilat.buYil * 10n >= esik * 9n) return { durum: 'yaklasiyor', neden: `${yil} brüt satışı ${tlYaz(hasilat.buYil)} TL, e-Fatura ${tur} ${tlYaz(esik)} TL'ye yaklaştı`, esik, hasilat };
  return { durum: 'gerekmez', neden: 'Eşik altında', esik, hasilat };
}
