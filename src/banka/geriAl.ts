import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar } from '../belge/fatura.ts';
import { kasaEksiyeDusmez, nakitHesaplar } from '../kartlar/nakit.ts';
import { evrakGeriAl, evraklar } from './cekSenet.ts';
import { hareketGeriAl, hareketler } from './hareket.ts';

/**
 * Kasa/banka ekranındaki bir fişi geri alır (hizmet: banka.kasa). Fiş silinmez; ters kayıtla iptal edilir. Fiş bir
 * belgeye bağlıysa o belgenin kendi yolu kullanılır, böylece belge ile defter ayrışmaz:
 *  - onaylanmış banka hareketi → hareketGeriAl (hareket yeniden onay bekler)
 *  - çek/senetin son adımı → evrakGeriAl (evrak önceki durumuna döner); ara adımsa önce sonrakiler geri alınmalı
 *  - fatura fişi → burada geri alınmaz, fatura iptal edilir (e-Fatura ve KDV sonuçları var)
 * Kasada girişin geri alınması kasayı eksiye düşürecekse reddedilir (VUK: kasa eksi bakiye veremez).
 */
export function nakitFisiGeriAl(depo: TamDepo, defter: Defter, yevmiyeNo: number, tarih: string, gerekce: string, kim: Kullanici): { tur: 'banka-hareketi' | 'evrak' | 'fis'; fis?: Fis } {
  const fis = depo.fisler().find(f => f.yevmiyeNo === yevmiyeNo);
  if (!fis) throw new DefterHatasi('BULUNAMADI', `#${yevmiyeNo} yok`);
  const nakit = nakitHesaplar(depo, true).filter(h => fis.satirlar.some(s => hesabaDahil(s.hesap, h.hesap)));
  if (!nakit.length) throw new DefterHatasi('DURUM', `#${yevmiyeNo} kasa ya da banka fişi değil`);
  if (fis.iptalEdenFis) throw new DefterHatasi('ZATEN_IPTAL', `#${yevmiyeNo} zaten #${fis.iptalEdenFis} ile iptal edildi`);
  if (faturalar(depo).some(f => f.yevmiyeNo === yevmiyeNo)) throw new DefterHatasi('FATURA', 'Bu fiş bir faturaya ait; Faturalar ekranından faturayı iptal edin');
  const h = hareketler(depo).find(x => x.durum === 'eslesti' && x.yevmiyeNo === yevmiyeNo);
  if (h) { const f = hareketGeriAl(depo, defter, h.id, tarih, gerekce, kim); return { tur: 'banka-hareketi', ...(f ? { fis: f } : {}) }; }
  const e = evraklar(depo).find(x => x.gecmis.some(g => g.yevmiyeNo === yevmiyeNo));
  if (e) {
    if (e.gecmis.at(-1)!.yevmiyeNo !== yevmiyeNo) throw new DefterHatasi('DURUM', `${e.seriNo} numaralı evrakın sonraki adımları var; önce onları geri alın`);
    return { tur: 'evrak', fis: evrakGeriAl(depo, defter, e.no, tarih, gerekce, kim).fis };
  }
  // Kasaya giren paranın geri alınması kasadan çıkış gibidir: o tarihten sonra kasa eksiye düşmemeli.
  for (const n of nakit.filter(x => x.tur === 'kasa')) {
    const giris = fis.satirlar.filter(s => hesabaDahil(s.hesap, n.hesap)).reduce((a, s) => a + s.borc - s.alacak, 0n);
    if (giris > 0n) kasaEksiyeDusmez(depo.fisler(), n, { tarih, tutar: giris });
  }
  return { tur: 'fis', fis: defter.tersKayit(yevmiyeNo, tarih, gerekce, kim) };
}
