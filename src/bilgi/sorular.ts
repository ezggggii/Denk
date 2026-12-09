import { KURAL_TABLOLARI } from '../cekirdek/kurallar.ts';
import { ARASTIRMA_KUYRUGU } from './arastirma.ts';
import { URUN } from '../urun.ts';

/**
 * Kullanıcıya sorulacaklar ve onay bekleyenler. Gece boyu tamamlanan fazlarda kuşkulu noktalarda en makul varsayımla
 * ilerlendi; her varsayım burada, neyin değişeceği ve hangi hizmeti etkilediğiyle yazılı. SMMM incelemesi tek seferlik,
 * altyapı ve arayüz bitince yapılır; o incelemeye gidecek maddeler 'smmm' türündedir ve süreci bekletmez.
 */
export type SoruTuru = 'karar' | 'onay' | 'erisim' | 'smmm';
export interface Soru { kimlik: string; tur: SoruTuru; soru: string; varsayim: string; hizmetler: readonly string[] }

export const SORULAR: readonly Soru[] = [
  // ── Kullanıcı kararları ──
  { kimlik: 'kvkk-yurt-disi', tur: 'karar', soru: 'Yurt dışındaki yapay zekâya veri aktarımının yasal dayanağı: 2024 KVKK 9 değişikliğinden sonra sürekli aktarımda açık rıza yetmiyor; standart sözleşme (5 iş günü içinde Kurum\'a bildirim), aydınlatma metni ve kullanıcılarla veri işleme sözleşmesi KVKK avukatıyla hazırlanacak.', varsayim: 'Satışa kadar gönderim kapalı; işletme sahibinin onayı ve maskeleme (TCKN, IBAN, e-posta, telefon) kilit olarak duruyor ama tek başına yasal dayanak sayılmıyor.', hizmetler: ['asistan.sohbet', 'ayar.guvenlik'] },
  { kimlik: 'entegrator', tur: 'erisim', soru: 'Özel entegratör seçildi (kullanıcı, 2026-12-06): birincil Nilvera, yedek NES Bilişim. İkisinden yazılım ortaklığı teklifi (bayi fiyatı, SLA, arşiv dışa aktarma, e-Defter dosya kabulü) ve test ortamı API anahtarı alınacak.', varsayim: 'İki bağlayıcı yazıldı (src/ebelge/nilvera.ts, nes.ts). NES 2026-12-09 gerçek test ortamında uçtan uca sınandı ve düzeltildi (e-Arşiv SEND_TYPE, mükerrer 422-15, alıcı posta kutusu seçimi). Nilvera gerçek test hesabı yok. Arayüzde yapılacak: alıcının birden çok posta kutusu varsa kullanıcıya seçtirip cari kartta saklamak; entegratör test hesaplarının VKN\'leri (1234567801 gibi) kontrol hanesini tutmadığı için test modunda bu denetimi esnetmek. Karşılaştırma: https://claude.ai/artifact/1CMtuHQsG34k1Tcu64ATNr', hizmetler: ['ebelge.gonder-al', 'vergi.edefter'] },
  { kimlik: 'edefter-uyumluluk', tur: 'erisim', soru: 'e-Defter için GİB yazılım uyumluluk onayı ZORUNLU. Başvuruyu kim, hangi adla yapacak (dilekçe, taahhütname, tanıtım raporu; adres GİB Dışkapı/Ankara)? Şirket kurulmadan şahıs olarak başvurulabilir mi?', varsayim: 'Kod onay olmadan e-Defter göndermiyor (EDEFTER_UYUMLULUK.onayli = false). Başvuru belgeleri hazırlanabilir; onaydan sonra uygtest.edefter.gov.tr test senaryoları (yevmiye, kebir, envanter) tamamlanacak. Her yeni sürümde test tekrarlanır. e-Defter satışa çıkana kadar müşteriler e-Defteri entegratör ya da mevcut programla yükleyebilir.', hizmetler: ['vergi.edefter'] },
  { kimlik: 'edefter-paketi', tur: 'onay', soru: 'GİB\'in resmî e-Defter Paketi (şemalar, örnek dosyalar) edefter.gov.tr\'den indirilsin mi? Bulut ortamı siteye erişemiyor; sizin bilgisayarınızdaki tarayıcıyla indirip programa koymam gerekiyor.', varsayim: 'İndirilmedi; XML biçimi basitleştirilmiş, gibOnayli false.', hizmetler: ['vergi.edefter'] },
  { kimlik: 'mali-muhur', tur: 'erisim', soru: 'e-Defter için mali mühür (ya da e-imza) ve GİB e-Defter test ortamı erişimi nasıl sağlanacak?', varsayim: 'Mühür ve berat yükleme arayüzle soyutlandı; XBRL GL üretimi ve ön kontroller hazır.', hizmetler: ['vergi.edefter'] },
  { kimlik: 'okc', tur: 'karar', soru: 'Z raporu ve ÖKC (yeni nesil yazar kasa) bağlantısı için hangi markalarla başlansın?', varsayim: 'Z raporu belge kuyruğundan elle/okuyucuyla giriliyor.', hizmetler: ['belge.yukle', 'belge.kanallar'] },
  { kimlik: 'kanallar', tur: 'karar', soru: 'WhatsApp Business ve belge e-posta adresi (belge.denk.app) için hesap ve alan adı açılsın mı?', varsayim: 'Kanal etiketleri kuyrukta var; gerçek WhatsApp/e-posta bağlantısı yapılmadı (tek "demoda" kalan hizmet).', hizmetler: ['belge.kanallar'] },
  { kimlik: 'bulut', tur: 'erisim', soru: 'Bulut sağlayıcı seçildi (kullanıcı, 2026-12-07): Huawei Cloud Türkiye, İstanbul, RDS for PostgreSQL. Hesap ne zaman açılsın, veri işleyen sözleşmesi (KVKK) avukata ne zaman gönderilsin?', varsayim: 'Bulut katmanı yazıldı (src/bulut: uçtan uca şifreli eşitleme, müşavir daveti, anlık görüntü, kurtarma; yerel PostgreSQL 16 ile sınandı). Şimdilik hesap ve ödeme yok; hesap, eşitleme ya da müşavir erişimi canlıya çıkarken açılacak (2 çekirdek/4 GB/40 GB yedekli ≈ 110 USD/ay + destek; saatlik ödeme mümkün). Ankara bölgesine günlük yedek; yalnız standart PostgreSQL, taşınabilir.', hizmetler: ['ayar.bulut', 'musavir.panel', 'ayar.guvenlik'] },
  { kimlik: 'bordro-kapsam', tur: 'karar', soru: 'Bordro programda kalsın mı (SGK bildirgesi, teşvikler, e-Bildirge dahil genişletilsin mi)?', varsayim: 'Hesap motoru, tahakkuk fişi ve muhtasar kaydı yazıldı; SGK bildirge dosyası ve teşvikler yok.', hizmetler: ['genel.bordro'] },
  { kimlik: 'deneme-suresi', tur: 'karar', soru: 'Deneme süresi kaç gün, belge kotası ne olsun? Paket fiyatları (en sona bırakıldı).', varsayim: 'Abonelik iskeleti fiyatsız; süre parametre; süre bitince veri silinmiyor, yalnız yeni kayıt kapanıyor.', hizmetler: ['ayar.abonelik', 'genel.deneme'] },
  { kimlik: 'api-disari', tur: 'karar', soru: 'Geliştirici API\'si yalnız bilgisayarın içinde (127.0.0.1) açık. İnternete açılsın mı?', varsayim: 'Dışarı açılmadı.', hizmetler: ['genel.api'] },
  { kimlik: 'urun-adi', tur: 'karar', soru: `Ürün adı "${URUN.ad}" kesinleşsin mi? TÜRKPATENT sorgusu yapılmadı.`, varsayim: 'Ad tek yerden (src/urun.ts) değişiyor.', hizmetler: ['ayar.firma'] },

  // ── SMMM incelemesine gidecek varsayımlar ──
  { kimlik: 'serbest-meslek-gider', tur: 'smmm', soru: 'Serbest meslek kazanç defterinde giderler ödeme esasıyla mı yazılmalı?', varsayim: 'Tahsil esası uygulanıyor, ödenmemiş giderler için uyarı veriliyor (araştırma 22).', hizmetler: ['defter.isletme'] },
  { kimlik: 'istisna-350', tur: 'smmm', soru: 'KDV\'si %0 alış faturası onaylanırken istisna kodu 350 (diğer) varsayılabilir mi?', varsayim: 'Kod 350 yazılıyor ve uyarı veriliyor (araştırma 17).', hizmetler: ['belge.onay'] },
  { kimlik: 'tevkifat-kodlari', tur: 'smmm', soru: 'UBL tevkifat kodları (601-627) eşleşmesi doğru mu?', varsayim: 'İkincil kaynaktan; doğrulanmadı (araştırma 17).', hizmetler: ['fatura.tevkifat'] },
  { kimlik: 'babs-ebelge', tur: 'smmm', soru: 'Ba-Bs\'ye e-Fatura ve e-Arşiv belgeleri dahil mi, sınır KDV hariç mi?', varsayim: 'Hepsi dahil, KDV hariç toplam üzerinden (araştırma 19).', hizmetler: ['vergi.babs'] },
  { kimlik: 'gecikme-zammi', tur: 'smmm', soru: 'Gecikme zammı: oran geçmişi (%3,5, 21.05.2024\'ten %4,5, 13.11.2025\'ten %3,7, 27.11.2026\'dan %3,2) ve ay içinde oran değişince o ayın tamamına eski oran, gün kesirlerine günün oranı uygulaması doğru mu?', varsayim: 'Tablo 2026-12-06\'da ikincil kaynaklardan düzeltildi (önceki kayıt %4,5\'i 15.05.2024\'ten süresiz sayıyordu); resmî metinle doğrulanmadı (araştırma 20).', hizmetler: ['vergi.hesaplayici'] },
  { kimlik: 'tatiller', tur: 'smmm', soru: '2026-2027 resmî tatil ve bayram günleri, arife yarım günleri vergi süresini kaydırır mı?', varsayim: 'Tam gün tatiller kaydırıyor, arifeler kaydırmıyor (araştırma 21).', hizmetler: ['vergi.takvim'] },
  { kimlik: 'stok-irsaliye', tur: 'smmm', soru: 'İrsaliyeli satışta stok çıkışı irsaliye (fiili sevk) gününde mi yapılmalı? Önerimiz teslim günü; onaylanırsa varsayılan "irsaliye" yapılacak.', varsayim: 'İki yöntem de kodda (Ayarlar > Stok çıkış günü, stok.ts irsaliyeStokGunu). Varsayılan şimdilik "fatura" (eski davranış); "irsaliye" seçilince stok ve sürekli envanterde satılan mal maliyeti sevk gününde düşer, fatura tekrar düşürmez, faturalanmamış irsaliye iptal edilebilir (araştırma 28).', hizmetler: ['satis.siparis-irsaliye', 'stok.kart'] },
  { kimlik: 'kur-turu', tur: 'smmm', soru: 'Döviz değerlemesinde ve dövizli faturada hangi TCMB kuru (alış/efektif) ve hangi gün kullanılmalı?', varsayim: 'Döviz alış kuru, işlem gününden önceki iş günü bülteni (araştırma 15).', hizmetler: ['banka.degerleme', 'fatura.dovizli'] },
  { kimlik: 'binek-kist', tur: 'smmm', soru: 'Binek otomobilde kıst amortisman ve gider sınırının ÖTV-KDV dahil/haric uygulaması doğru mu?', varsayim: 'Binekte alış ayından itibaren kıst; sınır aşan oran KKEG (araştırma 23).', hizmetler: ['defter.sabit-kiymet'] },
  { kimlik: 'finansman-gider', tur: 'smmm', soru: 'Finansman gider kısıtlaması %10 oranı ve hesaplama yöntemi güncel mi?', varsayim: '%10, yabancı kaynağın öz kaynağı aşan kısmına isabet eden gider üzerinden.', hizmetler: ['vergi.hesaplayici'] },
  { kimlik: 'asgari-kv', tur: 'smmm', soru: 'Asgari kurumlar vergisi: düşülebilen istisna listesi, ilk üç yıl muafiyeti ve teşvik indirimi doğru uygulanıyor mu?', varsayim: 'GİB Yurt İçi Asgari KV Rehberi (Nisan 2026) ve KV GT 23\'e göre: matrah ticari kâr + KKEG − yalnız izinli 12 istisna/indirim (iştirak kazancı, Ar-Ge, serbest bölge, teknokent vb.); geçmiş yıl zararı düşülmez; ilk üç hesap dönemi (devirle kurulanlar hariç) kapsam dışı; 02.08.2024 öncesi teşvik belgesi ve indirimli oran nedeniyle alınmayan vergi asgari vergiden düşülür (mali müşavir girer). Geçici vergi dönemlerine de uygulanır; geçici taslakta istisna girişi henüz yok (araştırma 24 kapandı).', hizmetler: ['vergi.beyanname'] },
  { kimlik: 'vuk-179-180', tur: 'smmm', soru: 'Defter sınıfı değiştirme: sınır %20\'den fazla aşılırsa ya da iki yıl üst üste aşılırsa ertesi yıl bilanço; %20\'den fazla altında kalınırsa ya da üç yıl üst üste altında kalınırsa işletme esasına dönüş hakkı. Doğru mu?', varsayim: 'Kodda böyle (firma.ts defterTuruUyarisi). 2025 (GT 577) ve 2026 (GT 588) sınırları girildi: 2026 alış 2,5 M, satış 3,5 M, hizmet 1,2 M, karma 2,5 M TL. Kanun metni ikincil kaynaklardan; çiftçi işletme defteri sınırları hâlâ boş (araştırma 14).', hizmetler: ['ayar.firma', 'defter.isletme'] },
  { kimlik: 'gecici-pesin', tur: 'smmm', soru: 'Geçici vergiden mahsup edilecek peşin vergiler (193) ile ödenen geçici vergilerin ayrımı doğru mu?', varsayim: 'Ayrım hesapla yapılıyor: 193.01 ödenen geçici vergi (mahsup beyan kayıtlarından), 193.02 kesinti yoluyla ödenen vergi (mahsup edilir); alt hesabı belirtilmemiş 193 mahsup edilmez, uyarılır.', hizmetler: ['vergi.beyanname'] },
  { kimlik: 'bordro-yemek', tur: 'smmm', soru: 'Nakit yemek bedeli istisnasını aşan kısım SGK primine de tabi mi; bordro hesapları örnek bordrolarla tutuyor mu?', varsayim: '2026 asgari ücret neti 28.075,50 TL testte tutuyor; aşan yemek bedeli hem SGK hem vergiye ekleniyor (araştırma 25).', hizmetler: ['genel.bordro'] },
  { kimlik: 'edefter-sema', tur: 'smmm', soru: 'e-Defter XBRL GL paketi GİB şema doğrulayıcısından geçiyor mu?', varsayim: 'Basitleştirilmiş şema. Berat süreleri 2026-12-09\'da Tebliğ 5 kuralına göre düzeltildi: aylıkta dördüncü ayın 10\'u (gelir) ya da 14\'ü (kurum), geçici vergi tercihinde dönem sonunu izleyen üçüncü ay, Aralıkta yıllık beyan ayını izleyen ay. Kebir dosyası GİB\'e yüklenmiyor (2025). Resmî e-Defter Paketi (şemalar, schematron) indirilip karşılaştırılacak (araştırma 9 ve 26).', hizmetler: ['vergi.edefter'] },
  { kimlik: 'aktarim-format', tur: 'smmm', soru: 'Luca, Zirve, Logo, Mikro, ETA fiş aktarma şablonları gerçek dosyalarla tutuyor mu?', varsayim: 'Genel şablonlara göre yazıldı (araştırma 12); ilk aktarımda birkaç fişle denenecek.', hizmetler: ['musavir.aktarim'] },
  { kimlik: 'dbs-format', tur: 'smmm', soru: 'DBS (Defter Beyan Sistemi) toplu yükleme biçimi.', varsayim: 'Okunur döküm üretiliyor; resmî biçim araştırma 18.', hizmetler: ['defter.isletme'] },
  { kimlik: 'ornek-islem', tur: 'smmm', soru: 'Program, mali müşavirin hazırlayacağı örnek işlem setinden kuruşu kuruşuna geçmeli (yayın öncesi şart).', varsayim: 'Sınav düzeni hazır (ornek-set/BENI-OKU.md). Mali müşavirden 3-5 gerçekçi ay bekleniyor: satış, alış, iade, tevkifat, bordro, KDV mahsubu ve elle hesaplanmış sonuçlar. Şimdilik yalnız bizim elle hesapladığımız basit set var.', hizmetler: ['defter.kural-motoru'] },
];

/** Doğrulanmamış kural tablosu değerleri: her biri resmî metinle karşılaştırılmalı. */
export function dogrulanacakKurallar(): { tablo: string; baslangic: string; kaynak: string }[] {
  return Object.values(KURAL_TABLOLARI).flatMap(t => (t.tumu() as readonly { baslangic: string; kaynak: string; dogrulandi: boolean }[]).filter(k => !k.dogrulandi).map(k => ({ tablo: t.ad, baslangic: k.baslangic, kaynak: k.kaynak })));
}

const TURLER: Record<SoruTuru, string> = { onay: 'Onayınızı bekleyenler', karar: 'Sizin kararınız', erisim: 'Erişim ve hesap gerekenler', smmm: 'SMMM incelemesine gidecekler (süreci bekletmez)' };

export function sorularMarkdown(): string {
  const out = [`# ${URUN.ad}: Sorulacaklar ve onay bekleyenler`, '', 'Bu dosya `src/bilgi/sorular.ts` içeriğinden üretilir (`npm run katalog`).', ''];
  for (const tur of ['onay', 'karar', 'erisim', 'smmm'] as const) {
    out.push(`## ${TURLER[tur]}`, '');
    for (const s of SORULAR.filter(x => x.tur === tur)) out.push(`- **${s.soru}** Şimdiki varsayım: ${s.varsayim}`);
    out.push('');
  }
  out.push('## Doğrulanmamış kural değerleri', '', '| Tablo | Geçerlilik | Kaynak |', '|---|---|---|');
  for (const k of dogrulanacakKurallar()) out.push(`| ${k.tablo} | ${k.baslangic} | ${k.kaynak.replace(/\|/g, '/')} |`);
  out.push('', '## Açık araştırma maddeleri', '');
  for (const a of ARASTIRMA_KUYRUGU.filter(x => x.durum !== 'kapandi')) out.push(`${a.no}. ${a.konu}`);
  return out.join('\n') + '\n';
}
