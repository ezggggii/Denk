/**
 * Araştırma kuyruğu: kesinleşmeden programa "doğrulandı" olarak giremeyecek konular.
 * Sıra, yanlış olursa en çok ceza ve güven kaybı doğuracak konudan başlar. İlk 6 madde Faz 0'ın içeriği.
 * Kaynak: Muhasebe Altyapı Rehberi, "Araştırma kuyruğu". Bir madde kapanınca sonuç rehbere kaynakla eklenir.
 */
export interface ArastirmaMaddesi {
  no: number;
  konu: string;
  durum: 'acik' | 'devam' | 'kapandi';
  /** Kapanınca etkilenecek hizmetler. */
  hizmetler: readonly string[];
}

export const ARASTIRMA_KUYRUGU: readonly ArastirmaMaddesi[] = [
  { no: 1, konu: 'KDV oranları (%1, %10, %20) ve mal/hizmet listelerini Resmî Gazete\'deki güncel karar metninden indirmek', durum: 'acik', hizmetler: ['fatura.satis', 'fatura.alis', 'vergi.kdv'] },
  { no: 2, konu: 'Güncel KDV tevkifat tablosu: elimizdeki 2020 tarihli, KDV GUT\'un güncel metniyle karşılaştırmak', durum: 'acik', hizmetler: ['fatura.tevkifat'] },
  { no: 3, konu: 'Fatura iptal ve itiraz kuralları (e-Fatura, e-Arşiv), e-Arşiv raporlama süreleri, 7 gün sayma yöntemi için GİB görüşü', durum: 'acik', hizmetler: ['fatura.satis', 'defter.ters-kayit', 'ebelge.gonder-al'] },
  { no: 4, konu: '01.01.2027 e-belge zorunluluğunun kesin metni ve 2027 e-Defter kapsamı', durum: 'acik', hizmetler: ['ebelge.gonder-al', 'vergi.edefter'] },
  { no: 5, konu: 'VUK 353 ceza basamaklarının doğru eşleşmesi ve 110.000 TL\'lik maddenin 352 mi 353 mü olduğu', durum: 'acik', hizmetler: ['defter.hesap-plani'] },
  { no: 6, konu: 'Tekdüzen Hesap Planı ve MSUGT tam metni; enflasyon düzeltmesi (VUK mük. 298) 2026 uygulaması', durum: 'acik', hizmetler: ['defter.hesap-plani', 'defter.enflasyon'] },
  { no: 7, konu: 'Özel entegratör seçimi: API\'si açık, yazılım firması işbirliği yapan 3 entegratörün fiyat ve teknik kılavuzu', durum: 'acik', hizmetler: ['ebelge.gonder-al'] },
  { no: 8, konu: 'Stopaj oranları ve muhtasar ve prim hizmet beyannamesine aktarılacak alanlar', durum: 'acik', hizmetler: ['vergi.muhtasar'] },
  { no: 9, konu: 'e-Defter XBRL GL teknik kılavuzu ve berat akışı', durum: 'acik', hizmetler: ['vergi.edefter'] },
  { no: 10, konu: 'KVKK: muhasebe verisinin yurt dışı yapay zekâ servisine gönderilmesi şartları (açık rıza, maskeleme, yurt dışı aktarım)', durum: 'acik', hizmetler: ['asistan.sohbet', 'belge.yukle', 'ayar.guvenlik'] },
  { no: 11, konu: 'Zirve, Mikro ve ETA\'nın demo sürümlerini açıp menü ağacını çıkarmak', durum: 'acik', hizmetler: ['genel.kisayol'] },
  { no: 12, konu: 'Mali müşavir programlarının (Luca, Zirve, Logo) içe aktarma formatları', durum: 'acik', hizmetler: ['musavir.aktarim'] },
  { no: 13, konu: 'Bordro kapsamda mı: SGK, asgari ücret, AGİ istisnası', durum: 'acik', hizmetler: ['genel.bordro'] },
  { no: 14, konu: 'VUK 177 ve 178-179: 2026 hizmet (gayrisafi iş hasılatı) sınırı, karma faaliyet hesabı, sınıf değiştirme şartları (kaç yıl üst üste sınırın altında/üstünde) ve çiftçi işletme defteri sınırları; GT 588 metninden', durum: 'acik', hizmetler: ['ayar.firma', 'defter.isletme'] },
  { no: 15, konu: 'Dövizli işlemde hangi günün ve hangi TCMB kurunun (döviz alış / satış) kullanılacağı: fatura, tahsilat-ödeme ve dönem sonu değerleme için ayrı ayrı (VUK 280, KDVK 24 ve GİB e-Fatura kılavuzu)', durum: 'acik', hizmetler: ['fatura.dovizli', 'banka.hesap', 'banka.virman'] },
  { no: 16, konu: 'VUK 274 stok maliyet yöntemleri (ağırlıklı ortalama, FIFO), yöntem seçimi ve değiştirme şartı; aralıklı ve sürekli envanterin hangi işletmede kullanılacağı', durum: 'acik', hizmetler: ['stok.kart'] },
];
