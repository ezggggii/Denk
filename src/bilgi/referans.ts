import type { KuralTablosuAdi } from '../cekirdek/kurallar.ts';

/**
 * Sisteme yüklenecek referans veriler (programın "bilgisi"). Her biri tarih aralığıyla geçerli, sürümlü tablo
 * olarak tutulur ve güncelleme program kurulumundan bağımsız gelir. İlk sürümden önce hepsi resmî kaynağından indirilmeli.
 * Kaynak: Muhasebe Altyapı Rehberi, "Sisteme yüklenecek referans veriler".
 */
export interface ReferansVeri {
  kimlik: string;
  ad: string;
  icerik: string;
  resmiKaynak: string;
  /** KAYNAKLAR tablosundaki resmî kaynak kimliği. */
  kaynak: string;
  guncelleme: string;
  /** Şu anki durumu: kodda kısmi tablo var mı? */
  durum: 'kismi' | 'yuklenmedi';
  kuralTablosu?: KuralTablosuAdi;
  hizmetler: readonly string[];
}

export const REFERANS_VERILER: readonly ReferansVeri[] = [
  { kimlik: 'hesap-plani', ad: 'Tekdüzen Hesap Planı', icerik: '100 Kasa\'dan 900\'lere ana ve alt hesaplar, işleyiş kuralları', resmiKaynak: 'Muhasebe Sistemi Uygulama Genel Tebliği (MSUGT)', kaynak: 'gib-mevzuat', guncelleme: 'Nadiren', durum: 'kismi', hizmetler: ['defter.hesap-plani'] },
  { kimlik: 'kdv-oranlari', ad: 'KDV oranları ve istisnalar', icerik: '%1, %10, %20 oranları, mal ve hizmet listeleri, istisna kodları', resmiKaynak: 'KDV Kanunu, Cumhurbaşkanı kararları, KDV GUT', kaynak: 'resmi-gazete', guncelleme: 'Yılda birkaç kez', durum: 'kismi', kuralTablosu: 'KDV_ORANLARI', hizmetler: ['fatura.satis', 'fatura.alis', 'vergi.kdv'] },
  { kimlik: 'tevkifat', ad: 'Tevkifat tablosu', icerik: 'Kod, iş türü, oran (2/10 ... 9/10), belirlenmiş alıcılar', resmiKaynak: 'KDV GUT I/C-2.1.3', kaynak: 'gib-mevzuat', guncelleme: 'Yılda birkaç kez', durum: 'kismi', kuralTablosu: 'TEVKIFAT_ORANLARI', hizmetler: ['fatura.tevkifat'] },
  { kimlik: 'stopaj', ad: 'Stopaj oranları', icerik: 'Kira, serbest meslek, hakediş vb.', resmiKaynak: 'GVK 94, KVK 15 ve kararlar', kaynak: 'gib-mevzuat', guncelleme: 'Yıllık', durum: 'yuklenmedi', hizmetler: ['vergi.muhtasar', 'belge.sablon'] },
  { kimlik: 'had-tutar', ad: 'Had ve tutarlar', icerik: 'Fatura sınırı, demirbaş sınırı, bilanço sınırları, cezalar', resmiKaynak: 'VUK genel tebliği (2026 için Sıra 588)', kaynak: 'resmi-gazete', guncelleme: 'Yıllık, ocak', durum: 'kismi', kuralTablosu: 'VUK_TUTARLARI', hizmetler: ['fatura.satis', 'defter.sabit-kiymet', 'ayar.firma'] },
  { kimlik: 'ubl-tr', ad: 'UBL-TR paketi ve kod listeleri', icerik: 'XML şeması, fatura tipleri, senaryolar, istisna ve işlem kodları (555 dahil)', resmiKaynak: 'ebelge.gib.gov.tr', kaynak: 'gib-ebelge', guncelleme: 'Yılda birkaç kez', durum: 'yuklenmedi', hizmetler: ['ebelge.gonder-al'] },
  { kimlik: 'e-defter-paketi', ad: 'e-Defter paketi', icerik: 'XBRL GL şeması, berat kılavuzu, envanter kılavuzu', resmiKaynak: 'edefter.gov.tr', kaynak: 'gib-edefter', guncelleme: 'Yıllık', durum: 'yuklenmedi', hizmetler: ['vergi.edefter'] },
  { kimlik: 'vergi-takvimi', ad: 'Vergi takvimi', icerik: 'KDV, muhtasar ve prim hizmet, geçici vergi, berat yükleme tarihleri ve uzatmalar', resmiKaynak: 'GİB duyuruları ve sirkülerler', kaynak: 'gib-mevzuat', guncelleme: 'Aylık kontrol', durum: 'yuklenmedi', hizmetler: ['vergi.takvim', 'asistan.mevzuat-uyari'] },
  { kimlik: 'doviz', ad: 'Döviz kurları', icerik: 'TCMB günlük alış, satış, efektif', resmiKaynak: 'TCMB XML servisi', kaynak: 'tcmb-kur', guncelleme: 'Günlük, hafta içi 15:30 (src/kur/tcmb.ts canlı çeker ve saklar)', durum: 'kismi', hizmetler: ['fatura.dovizli', 'banka.virman', 'banka.hesap'] },
  { kimlik: 'kod-listeleri', ad: 'Vergi daireleri, il/ilçe, ülke kodları', icerik: 'Kod listeleri', resmiKaynak: 'GİB', kaynak: 'gib-ebelge', guncelleme: 'Nadiren', durum: 'yuklenmedi', hizmetler: ['ayar.firma', 'cari.hesap'] },
  { kimlik: 'nace', ad: 'NACE faaliyet kodları', icerik: 'KDV oranı kontrolü için', resmiKaynak: 'GİB / TÜİK', kaynak: 'tuik', guncelleme: 'Nadiren', durum: 'yuklenmedi', hizmetler: ['ayar.firma', 'rapor.dijital-denetim'] },
  { kimlik: 'efatura-mukellef', ad: 'e-Fatura mükellef listesi', icerik: 'Alıcı e-Fatura mükellefi mi (e-Fatura mı e-Arşiv mi)', resmiKaynak: 'Entegratör üzerinden GİB sorgusu', kaynak: 'gib-ebelge', guncelleme: 'Anlık', durum: 'yuklenmedi', hizmetler: ['fatura.satis', 'ebelge.gonder-al'] },
  { kimlik: 'enflasyon', ad: 'Enflasyon düzeltmesi katsayıları', icerik: 'Yİ-ÜFE endeksleri', resmiKaynak: 'TÜİK, VUK mükerrer 298', kaynak: 'tuik', guncelleme: 'Aylık', durum: 'yuklenmedi', hizmetler: ['defter.enflasyon'] },
  { kimlik: 'asgari-ucret', ad: 'Asgari ücret, SGK tavan ve taban', icerik: 'Bordro yapılırsa', resmiKaynak: 'ÇSGB, SGK', kaynak: 'resmi-gazete', guncelleme: 'Yılda 1-2 kez', durum: 'yuklenmedi', hizmetler: ['genel.bordro'] },
  { kimlik: 'saklama', ad: 'Saklama süreleri', icerik: 'VUK 5 yıl, TTK ve SGK 10 yıl, amortisman sonrası 5 yıl', resmiKaynak: 'VUK 253, TTK 82, 5510', kaynak: 'mevzuat-gov', guncelleme: 'Nadiren', durum: 'kismi', kuralTablosu: 'SAKLAMA_SURELERI', hizmetler: ['ayar.guvenlik', 'belge.diger'] },
];
