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
  { no: 1, konu: 'KDV oranları (%1, %10, %20) ve mal/hizmet listelerini Resmî Gazete\'deki güncel karar metninden indirmek. 2026-12-10: oranlar CBK 7346 (RG 07.07.2023) metniyle karşılaştırıldı ve tuttu; mal/hizmet listeleri (2007/13033 BKK ekleri) açık', durum: 'devam', hizmetler: ['fatura.satis', 'fatura.alis', 'vergi.kdv'] },
  { no: 2, konu: 'Güncel KDV tevkifat tablosu: elimizdeki 2020 tarihli, KDV GUT\'un güncel metniyle karşılaştırmak. 2026-12-10: hizmetler (I/C-2.1.3.2, 15 tür) mevzuat.gov.tr birleştirilmiş GUT metniyle tabloya işlendi; kalan teslimler (I/C-2.1.3.3) ve yeni türlerin GİB e-Fatura tevkifat kodları (kod listesi)', durum: 'devam', hizmetler: ['fatura.tevkifat'] },
  { no: 3, konu: 'Fatura iptal ve itiraz kuralları (e-Fatura, e-Arşiv), e-Arşiv raporlama süreleri, 7 gün sayma yöntemi için GİB görüşü', durum: 'acik', hizmetler: ['fatura.satis', 'defter.ters-kayit', 'ebelge.gonder-al'] },
  { no: 4, konu: '01.01.2027 e-belge zorunluluğunun kesin metni ve 2027 e-Defter kapsamı. 2026-12-10: VUK GT 573 ve 589 metni okundu (basit usul ve işletme esasında 3 Bin TL sınırı 31.12.2026\'ya kadar, 1.1.2027\'den tutarsız e-Arşiv); VUK GT 598 (RG 24.11.2026) 1.1.2027\'den e-Arşiv\'e dahil olmayanlara GMÖ, taksi mali cihaz ve YN ÖKC üzerinden e-Arşiv yolu açıyor, ÖKC fatura bilgi fişini kaldırıyor. 2027 e-Defter kapsamı açık', durum: 'devam', hizmetler: ['ebelge.gonder-al', 'vergi.edefter'] },
  { no: 5, konu: 'VUK 353 ceza basamaklarının doğru eşleşmesi ve 110.000 TL\'lik maddenin 352 mi 353 mü olduğu. 2026-12-10: VUK GT 588 eki listeden (RG 31.12.2025) okundu: 110.000 TL VUK 353 bent 6; 352 ve 353 basamakları tabloda', durum: 'kapandi', hizmetler: ['defter.hesap-plani'] },
  { no: 6, konu: 'Tekdüzen Hesap Planı ve MSUGT tam metni; enflasyon düzeltmesi (VUK mük. 298) 2026 uygulaması', durum: 'acik', hizmetler: ['defter.hesap-plani', 'defter.enflasyon'] },
  { no: 7, konu: 'Özel entegratör seçimi: API\'si açık, yazılım firması işbirliği yapan 3 entegratörün fiyat ve teknik kılavuzu. 2026-12-06: 7 entegratör karşılaştırıldı, Nilvera + NES seçildi ve bağlayıcıları yazıldı. 2026-12-09: NES gerçek test ortamında uçtan uca sınandı (sorgu, e-Fatura, e-Arşiv, durum, gelen, kabul). NES ortaklığı vergi levhası istiyor (şirket yok); Nilvera ortaklık formu bekliyor; fiyat paylaşılmadı', durum: 'devam', hizmetler: ['ebelge.gonder-al'] },
  { no: 8, konu: 'Stopaj oranları ve muhtasar ve prim hizmet beyannamesine aktarılacak alanlar', durum: 'acik', hizmetler: ['vergi.muhtasar'] },
  { no: 9, konu: 'e-Defter XBRL GL teknik kılavuzu ve berat akışı. 2026-12-09: GİB e-Defter Paketi okundu; yevmiye, kebir, envanter belgeleri resmî örnek ve schematron kurallarına göre üretiliyor; berat dosyaları açık', durum: 'devam', hizmetler: ['vergi.edefter'] },
  { no: 10, konu: 'KVKK: muhasebe verisinin yurt dışı yapay zekâ servisine gönderilmesi şartları (açık rıza, maskeleme, yurt dışı aktarım)', durum: 'acik', hizmetler: ['asistan.sohbet', 'belge.yukle', 'ayar.guvenlik'] },
  { no: 11, konu: 'Zirve, Mikro ve ETA\'nın demo sürümlerini açıp menü ağacını çıkarmak', durum: 'acik', hizmetler: ['genel.kisayol'] },
  { no: 12, konu: 'Mali müşavir programlarının (Luca, Zirve, Logo) içe aktarma formatları', durum: 'acik', hizmetler: ['musavir.aktarim'] },
  { no: 13, konu: 'Bordro kapsamda mı: SGK, asgari ücret, AGİ istisnası', durum: 'acik', hizmetler: ['genel.bordro'] },
  { no: 14, konu: 'VUK 177 ve 178-179: 2026 hizmet (gayrisafi iş hasılatı) sınırı, karma faaliyet hesabı, sınıf değiştirme şartları (kaç yıl üst üste sınırın altında/üstünde) ve çiftçi işletme defteri sınırları; GT 588 metninden. 2026-12-09: 2025 ve 2026 sınırları (GT 577, 588), karma sınırı ve 179-180 sınıf değiştirme kodlandı; çiftçi sınırları ve kanun metni açık', durum: 'devam', hizmetler: ['ayar.firma', 'defter.isletme'] },
  { no: 15, konu: 'Dövizli işlemde hangi günün ve hangi TCMB kurunun (döviz alış / satış) kullanılacağı: fatura, tahsilat-ödeme ve dönem sonu değerleme için ayrı ayrı (VUK 280, KDVK 24 ve GİB e-Fatura kılavuzu)', durum: 'acik', hizmetler: ['fatura.dovizli', 'banka.hesap', 'banka.virman'] },
  { no: 16, konu: 'VUK 274 stok maliyet yöntemleri (ağırlıklı ortalama, FIFO), yöntem seçimi ve değiştirme şartı; aralıklı ve sürekli envanterin hangi işletmede kullanılacağı', durum: 'acik', hizmetler: ['stok.kart'] },
  { no: 17, konu: 'Tevkifat kodları (601-627 vb.) ve KDV istisna kodları (301, 350, 351...) listesini GİB e-Fatura kod listesinden indirmek; 0 KDV\'li alışta 350 kodunun doğruluğu', durum: 'acik', hizmetler: ['fatura.tevkifat', 'belge.onay', 'ebelge.gonder-al'] },
  { no: 18, konu: 'DBS (Defter Beyan Sistemi) toplu yükleme dosya biçimi ve işletme hesabı özeti alanları', durum: 'acik', hizmetler: ['defter.isletme'] },
  { no: 19, konu: 'Ba-Bs: e-Fatura ve e-Arşiv belgelerinin 2026\'da bildirime dahil olup olmadığı ve sınırın KDV hariç mi olduğu. 2026-12-10: VUK GT 565 (RG 25.09.2024/32673) okundu: Ba-Bs Eylül 2024 ve sonraki dönemler için kaldırıldı; program bu dönemler için liste üretmiyor', durum: 'kapandi', hizmetler: ['vergi.babs'] },
  { no: 20, konu: 'Gecikme zammı aylık oranı (Cumhurbaşkanı kararı) ve gecikme faizi ile farkı; güncel oranı Resmî Gazete\'den. 2026-12-10: dört karar (7782, 8484, 10556, 12028) Resmî Gazete\'den okundu, tarih ve oranlar tuttu; gecikme faizi farkı SMMM sorusunda', durum: 'kapandi', hizmetler: ['vergi.hesaplayici'] },
  { no: 21, konu: '2026 ve 2027 resmî tatil ve dini bayram günleri (arife yarım günü vergi süresini etkiler mi); Diyanet ve 2429 sayılı Kanun. 2026-12-10: 2429 s.K. güncel metni okundu, sabit tatiller tuttu; arife 13.00\'ten tatil. 2026 dini bayramları Diyanet dini günler listesiyle tuttu; Diyanet 2027 listesini henüz yayımlamadı (2027 ikincil kaynaktan, yayımlanınca karşılaştırılacak); arife yarım gününün VUK 18 süresine etkisi açık', durum: 'devam', hizmetler: ['vergi.takvim', 'asistan.mevzuat-uyari'] },
  { no: 22, konu: 'Serbest meslek kazancında giderlerin ödeme esası (GVK 68) ve işletme defterinde tahakkuk/tahsil ayrımı', durum: 'acik', hizmetler: ['defter.isletme', 'belge.smm'] },
  { no: 23, konu: 'Binek otomobil amortismanında kıst amortisman ve sınırın ÖTV-KDV dahil/haric seçimi; finansman gider kısıtlaması oranı (%10) güncelliği. 2026-12-10: 2026 binek oto tutarları GVK GT 332 metniyle tuttu; kıst amortisman ve %10 oranı açık', durum: 'devam', hizmetler: ['defter.sabit-kiymet', 'vergi.hesaplayici'] },
  { no: 24, konu: 'Asgari kurumlar vergisi (KVK 32/C): matraha eklenecek ve düşülebilecek kalemler, istisnalar. 2026-12-09: GİB Yurt İçi Asgari KV Rehberi (Nisan 2026) ile kodlandı; SMMM son incelemesinde', durum: 'kapandi', hizmetler: ['vergi.beyanname'] },
  { no: 25, konu: 'Nakit yemek bedeli istisnasının SGK tarafı, bordroda SGK teşvikleri (5510 dışı) ve eksik gün kodları', durum: 'acik', hizmetler: ['genel.bordro'] },
  { no: 26, konu: 'e-Defter berat süreleri: kurumlar için geçici vergi dönemli yükleme seçeneği ve Aralık beratı istisnası; e-Defter paket şeması (XBRL GL) doğrulayıcısı. 2026-12-09: berat süreleri Tebliğ 5 kuralıyla kodlandı; berat yapısı ve imza GİB paketine göre kodlandı (YB/KB/EB, vergi detayı, XAdES); GİB Uyumluluk Test Aracı ile tam şema denetimi açık', durum: 'devam', hizmetler: ['vergi.edefter'] },
  { no: 27, konu: 'Enflasyon düzeltmesinde 7571 ertelemesinin geçici vergi dönemlerini de kapsadığı ve uzatma yetkisi; düzeltmeye tabi kalem listesi (VUK GT 555)', durum: 'acik', hizmetler: ['defter.enflasyon'] },
  { no: 28, konu: 'Stokta irsaliyeli satışta stok çıkışının irsaliye tarihinde mi fatura tarihinde mi yapılacağı (envanter ve maliyet etkisi). 2026-12-09: iki yöntem de kodda, varsayılan fatura günü; karar SMMM son incelemesinde', durum: 'devam', hizmetler: ['satis.siparis-irsaliye', 'stok.kart'] },
  { no: 29, konu: 'e-Defter hazırlayan yazılımlar için GİB uyumluluk/onay şartı var mı; varsa başvuru ve test adımları (e-Defter Uygulama Kılavuzu). 2026-12-09: EVET, zorunlu (edefter.gov.tr Yazılım Uyumluluk Başvurusu sayfası); başvuru kullanıcı sorularında', durum: 'kapandi', hizmetler: ['vergi.edefter'] },
  { no: 30, konu: 'NACE KDV kontrolü: GİB ertelemesinin (27.03.2026) son durumu, resmî NACE → oran eşleşmesi yayımlanacak mı, 555 kodunun UBL-TR içindeki yeri (Kod Listeleri Kılavuzu) ve kontrolün red mi uyarı mı olacağı', durum: 'acik', hizmetler: ['fatura.satis', 'ebelge.gonder-al'] },
];
