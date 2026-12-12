import { Defter } from '../cekirdek/defter.ts';
import { hesapBakiyesi, hesapEkstresi } from '../cekirdek/ekstre.ts';
import { FATURA_SURESI, VUK_TUTARLARI } from '../cekirdek/kurallar.ts';
import { bakiyeleriCikar } from '../cekirdek/bakiyeler.ts';
import { tlYaz } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar } from '../belge/fatura.ts';
import { kuyruk } from '../belge/kuyruk.ts';
import { cariler, cariBakiyesi } from '../kartlar/cari.ts';
import { nakitHesaplar } from '../kartlar/nakit.ts';
import { stoklar, stokDurumu, envanterYontemi } from '../stok/stok.ts';
import { faturalanmamisIrsaliyeler } from '../satis/siparis.ts';
import { tevsikIhlalleri, tevsikMetni } from '../vergi/tevsik.ts';

/**
 * Dijital denetim (hizmet: rapor.dijital-denetim). Vergi incelemesinde ilk bakılan noktaları program kendisi tarar ve
 * mali müşavire liste verir. Hiçbir düzeltmeyi kendisi yapmaz.
 */
export type Seviye = 'kritik' | 'uyari' | 'bilgi';
export interface Bulgu { kod: string; seviye: Seviye; baslik: string; ayrinti: string; hizmet: string }

export function dijitalDenetim(depo: TamDepo, bugun: string): Bulgu[] {
  const b: Bulgu[] = [];
  const ekle = (kod: string, seviye: Seviye, baslik: string, ayrinti: string, hizmet: string) => b.push({ kod, seviye, baslik, ayrinti, hizmet });
  const fisler = depo.fisler();
  const yil = bugun.slice(0, 4);

  const bozuk = new Defter(depo).dogrula();
  if (bozuk !== null) ekle('ZINCIR', 'kritik', 'Defter zinciri bozuk', `#${bozuk} numaralı fişten itibaren kayıtlar değiştirilmiş görünüyor`, 'defter.denetim-izi');
  if (!bakiyeleriCikar(fisler, '0000-01-01', bugun).dengede) ekle('BAKIYE', 'kritik', 'Hesap bakiyeleri dengede değil', 'Borç ve alacak toplamları eşit değil', 'rapor.mali-tablolar');

  for (const h of nakitHesaplar(depo, true).filter(x => x.tur === 'kasa')) {
    const e = hesapEkstresi(fisler, h.hesap);
    // Gün içi kayıt sırası önemsiz (satıştan önce girilen gider); yalnız gün sonu bakiyesine bakılır.
    const eksi = e.satirlar.find((s, i) => s.bakiye < 0n && e.satirlar[i + 1]?.tarih !== s.tarih);
    if (eksi) ekle('KASA_EKSI', 'kritik', `${h.ad} kasası eksiye düşmüş`, `${eksi.tarih} tarihinde ${tlYaz(eksi.bakiye)} TL`, 'banka.hesap');
  }
  const kasa = hesapBakiyesi(fisler, '100', bugun), ortak = hesapBakiyesi(fisler, '131', bugun);
  if (ortak > 0n) ekle('ADAT_131', 'uyari', 'Ortaklardan alacak var', `131 bakiyesi ${tlYaz(ortak)} TL; adat (faiz) hesaplanmazsa örtülü kazanç riski (KVK 13)`, 'rapor.dijital-denetim');
  // Kapanış fişi 600'ü sıfırlar; yıllık satış ondan önceki kayıtlardan okunur.
  const ciro = fisler.filter(f => f.tarih.startsWith(yil) && !f.kaynakBelge?.startsWith('KAPANIS-')).flatMap(f => f.satirlar).filter(s => s.hesap.startsWith('600')).reduce((a, s) => a + s.alacak - s.borc, 0n);
  if (kasa > 0n && ciro > 0n && kasa * 10n > ciro) ekle('KASA_YUKSEK', 'uyari', 'Kasa bakiyesi yüksek', `Kasa ${tlYaz(kasa)} TL, yıllık satışın %10'undan fazla; incelemede gerçek dışı kasa sorgulanır`, 'banka.hesap');

  // Nakit sınırı (VUK GT 459): yılbaşından bugüne kasadan sınırı aşan ya da kasadan ödenen kira
  for (const i of tevsikIhlalleri(depo, { bas: `${yil}-01-01`, bit: bugun, fisler })) ekle('TEVSIK', 'kritik', `${i.tarih} nakit ${i.yon === 'tahsilat' ? 'tahsilat' : 'ödeme'}: ${i.taraf}`, tevsikMetni(i), 'banka.tevsik');

  for (const [hesap, ad] of [['120', 'Alıcılar'], ['320', 'Satıcılar']] as const) {
    for (const c of cariler(depo, true)) {
      const bk = cariBakiyesi(fisler, c, bugun);
      if (hesap === '120' && c.alacakHesabi && bk.alacak < 0n) ekle('TERS_120', 'bilgi', `${c.unvan}: ${ad} alacak bakiyesi`, `Müşteri ${tlYaz(-bk.alacak)} TL avans/fazla ödeme görünüyor; 340 Alınan Sipariş Avansları'na aktarılmalı mı?`, 'cari.hesap');
      if (hesap === '320' && c.borcHesabi && bk.borc < 0n) ekle('TERS_320', 'bilgi', `${c.unvan}: ${ad} borç bakiyesi`, `Tedarikçiye ${tlYaz(-bk.borc)} TL fazla/avans ödeme; 159 Verilen Sipariş Avansları'na aktarılmalı mı?`, 'cari.hesap');
    }
  }

  // Fatura seri boşlukları ve 7 gün
  const seriler = new Map<string, number[]>();
  for (const f of faturalar(depo, 'satis')) { const s = f.no.slice(0, 7); seriler.set(s, [...(seriler.get(s) ?? []), Number(f.no.slice(7))]); }
  for (const [s, n] of seriler) { n.sort((a, c) => a - c); for (let i = 1; i < n.length; i++) if (n[i]! !== n[i - 1]! + 1) ekle('SERI_BOSLUK', 'kritik', `${s} serisinde numara boşluğu`, `${n[i - 1]} ile ${n[i]} arası eksik`, 'fatura.satis'); }
  for (const f of faturalar(depo, 'satis')) {
    if (!f.teslimTarihi) continue;
    const g = Math.round((Date.parse(f.tarih) - Date.parse(f.teslimTarihi)) / 86_400_000);
    if (g > FATURA_SURESI.gecerli(f.tarih).deger.gun) ekle('YEDI_GUN', 'uyari', `${f.no} süresinde kesilmemiş`, `Teslimden ${g} gün sonra (VUK 231/5)`, 'fatura.satis');
  }
  for (const i of faturalanmamisIrsaliyeler(depo, bugun).filter(x => x.durum === 'sure-gecti')) ekle('IRSALIYE', 'uyari', `${i.no} faturalanmadı`, `Sevkten ${i.gecenGun} gün geçti`, 'satis.siparis-irsaliye');

  for (const f of fisler) for (const s of f.satirlar) {
    if (/^(191|391)/.test(s.hesap) && s.kdvMatrahi === undefined) { ekle('KDV_MATRAH', 'bilgi', `#${f.yevmiyeNo} KDV satırında matrah yok`, 'Beyanname tablosunda matrah tahminle hesaplanır', 'vergi.kdv'); break; }
    if (s.hesap.startsWith('7') && s.borc > VUK_TUTARLARI.gecerli(f.tarih).deger.dogrudanGiderSiniri * 3n) { ekle('BUYUK_GIDER', 'bilgi', `#${f.yevmiyeNo} büyük gider kaydı`, `${tlYaz(s.borc)} TL; demirbaş niteliğinde mi kontrol edin (VUK 313)`, 'defter.sabit-kiymet'); break; }
  }

  const kilitli = depo.kilitliDonemler();
  const [by, ba] = bugun.split('-').map(Number);
  for (let i = 2; i <= 13; i++) {
    const d = new Date(Date.UTC(by!, ba! - 1 - i, 1)).toISOString().slice(0, 7);
    if (fisler.some(f => f.tarih.startsWith(d)) && !kilitli.has(d)) { ekle('KILIT', 'uyari', `${d} dönemi kilitli değil`, 'Beyanı verilmiş dönem kilitlenmeli; sonradan kayıt girilebilir', 'defter.donem-kilidi'); }
  }

  const muk = kuyruk(depo, 'mukerrer').length;
  if (muk) ekle('MUKERRER', 'bilgi', `${muk} mükerrer belge yakalandı`, 'Kayda alınmadı; çöpe atılabilir', 'belge.onay');

  if (envanterYontemi(depo) === 'surekli') {
    const kart = stoklar(depo).reduce((a, s) => a + stokDurumu(depo, s.kod, bugun).tutar, 0n);
    const defterStok = ['150', '151', '152', '153', '157'].reduce((a, h) => a + hesapBakiyesi(fisler, h, bugun), 0n);
    if (kart !== defterStok) ekle('STOK_MUTABAKAT', 'uyari', 'Stok kartları ile 15x hesapları tutmuyor', `Kartlar ${tlYaz(kart)} TL, defter ${tlYaz(defterStok)} TL`, 'stok.kart');
  }
  const sira: Record<Seviye, number> = { kritik: 0, uyari: 1, bilgi: 2 };
  return b.sort((x, y) => sira[x.seviye] - sira[y.seviye]);
}
