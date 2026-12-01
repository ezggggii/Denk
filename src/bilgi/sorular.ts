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
  { kimlik: 'pr-birlestir', tur: 'onay', soru: 'Gece yapılan işler claude/project-thread-sfshcf dalında (PR #2). main dalına birleştireyim mi? PR #1 (TCMB kur doğrulaması) da açık.', varsayim: 'Birleştirmedim; main değişmedi.', hizmetler: ['defter.yevmiye'] },
  { kimlik: 'anthropic-sdk', tur: 'onay', soru: 'Asistanın yapay zekâ bağlantısı için resmî Anthropic SDK\'sı (@anthropic-ai/sdk) projeye bağımlılık olarak eklensin mi? Model claude-opus-5-5 varsayıldı.', varsayim: 'Bağımlılık eklenmedi; asistan arayüzle soyutlandı, yerel cevaplar internetsiz çalışıyor.', hizmetler: ['asistan.sohbet', 'belge.yukle'] },
  { kimlik: 'kvkk-yurt-disi', tur: 'karar', soru: 'Kişisel veriler maskelenerek yurt dışındaki yapay zekâya gönderilebilir mi; aydınlatma metni ve açık rıza metnini kim hazırlayacak?', varsayim: 'İşletme sahibinin açık onayı olmadan hiçbir şey gönderilmiyor; TCKN, IBAN, e-posta, telefon maskeleniyor.', hizmetler: ['asistan.sohbet', 'ayar.guvenlik'] },
  { kimlik: 'entegrator', tur: 'karar', soru: 'Hangi özel entegratörle çalışılacak (e-Fatura, e-Arşiv, e-İrsaliye, e-SMM, e-Defter)? Sözleşme ve test hesabı gerekiyor.', varsayim: 'Entegratör arayüzü ve test entegratörü yazıldı; gerçek bağlayıcı seçimden sonra.', hizmetler: ['ebelge.gonder-al', 'vergi.edefter'] },
  { kimlik: 'mali-muhur', tur: 'erisim', soru: 'e-Defter için mali mühür (ya da e-imza) ve GİB e-Defter test ortamı erişimi nasıl sağlanacak?', varsayim: 'Mühür ve berat yükleme arayüzle soyutlandı; XBRL GL üretimi ve ön kontroller hazır.', hizmetler: ['vergi.edefter'] },
  { kimlik: 'okc', tur: 'karar', soru: 'Z raporu ve ÖKC (yeni nesil yazar kasa) bağlantısı için hangi markalarla başlansın?', varsayim: 'Z raporu belge kuyruğundan elle/okuyucuyla giriliyor.', hizmetler: ['belge.yukle', 'belge.kanallar'] },
  { kimlik: 'kanallar', tur: 'karar', soru: 'WhatsApp Business ve belge e-posta adresi (belge.nizam.app) için hesap ve alan adı açılsın mı?', varsayim: 'Kanal etiketleri kuyrukta var; gerçek WhatsApp/e-posta bağlantısı yapılmadı (tek "demoda" kalan hizmet).', hizmetler: ['belge.kanallar'] },
  { kimlik: 'bulut', tur: 'karar', soru: 'Bulut (PostgreSQL) eşitleme ve barındırma: hangi sağlayıcı ve bölge (KVKK için Türkiye içi mi)?', varsayim: 'Her şey yerel SQLite dosyasında; müşavir paneli mükellef dosyalarını ayrı ayrı açıyor. Bulut katmanı yazılmadı.', hizmetler: ['musavir.panel', 'ayar.guvenlik'] },
  { kimlik: 'arayuz', tur: 'karar', soru: 'Masaüstü arayüze (Tauri) şimdi mi başlanmalı? Rust ve Tauri araç zinciri gerekiyor.', varsayim: 'Altyapı ve iş kuralları tamamlandı, testli; ekranlar demo (mizan-demo) üzerinde.', hizmetler: ['genel.kisayol'] },
  { kimlik: 'tcmb', tur: 'erisim', soru: 'TCMB kur bülteni bulut ortamından açılmıyor (403). Bağlantıyı kendi bilgisayarınızda "npm run kur" ile dener misiniz?', varsayim: 'Kur okuyucu ve doğrulama testli; gerçek bülten indirilemedi.', hizmetler: ['fatura.dovizli', 'banka.degerleme'] },
  { kimlik: 'bordro-kapsam', tur: 'karar', soru: 'Bordro programda kalsın mı (SGK bildirgesi, teşvikler, e-Bildirge dahil genişletilsin mi)?', varsayim: 'Hesap motoru, tahakkuk fişi ve muhtasar kaydı yazıldı; SGK bildirge dosyası ve teşvikler yok.', hizmetler: ['genel.bordro'] },
  { kimlik: 'deneme-suresi', tur: 'karar', soru: 'Deneme süresi kaç gün, belge kotası ne olsun? Paket fiyatları (en sona bırakıldı).', varsayim: 'Abonelik iskeleti fiyatsız; süre parametre; süre bitince veri silinmiyor, yalnız yeni kayıt kapanıyor.', hizmetler: ['ayar.abonelik', 'genel.deneme'] },
  { kimlik: 'api-disari', tur: 'karar', soru: 'Geliştirici API\'si yalnız bilgisayarın içinde (127.0.0.1) açık. İnternete açılsın mı?', varsayim: 'Dışarı açılmadı.', hizmetler: ['genel.api'] },
  { kimlik: 'veritabani-sifre', tur: 'karar', soru: 'Veritabanı dosyasının kendisi de şifrelensin mi (SQLCipher, ek bağımlılık)? Şu an yedekler AES-256 ile şifreli.', varsayim: 'Disk şifrelemesi işletim sistemine bırakıldı; yedekler şifreli.', hizmetler: ['ayar.guvenlik'] },
  { kimlik: 'urun-adi', tur: 'karar', soru: `Ürün adı "${URUN.ad}" kesinleşsin mi? TÜRKPATENT sorgusu yapılmadı.`, varsayim: 'Ad tek yerden (src/urun.ts) değişiyor.', hizmetler: ['ayar.firma'] },
  { kimlik: 'gereksinimler', tur: 'onay', soru: 'Gece eklenen kararlar (fatura, banka, stok, vergi, bordro) mizan-demo GEREKSINIMLER.md dosyasına işlensin ve demo ekranları buna göre güncellensin mi?', varsayim: 'Kararlar nizam reposunda kod, test ve bilgi katmanında; demo reposuna dokunulmadı.', hizmetler: ['genel.destek'] },

  // ── SMMM incelemesine gidecek varsayımlar ──
  { kimlik: 'serbest-meslek-gider', tur: 'smmm', soru: 'Serbest meslek kazanç defterinde giderler ödeme esasıyla mı yazılmalı?', varsayim: 'Tahsil esası uygulanıyor, ödenmemiş giderler için uyarı veriliyor (araştırma 22).', hizmetler: ['defter.isletme'] },
  { kimlik: 'istisna-350', tur: 'smmm', soru: 'KDV\'si %0 alış faturası onaylanırken istisna kodu 350 (diğer) varsayılabilir mi?', varsayim: 'Kod 350 yazılıyor ve uyarı veriliyor (araştırma 17).', hizmetler: ['belge.onay'] },
  { kimlik: 'tevkifat-kodlari', tur: 'smmm', soru: 'UBL tevkifat kodları (601-627) eşleşmesi doğru mu?', varsayim: 'İkincil kaynaktan; doğrulanmadı (araştırma 17).', hizmetler: ['fatura.tevkifat'] },
  { kimlik: 'babs-ebelge', tur: 'smmm', soru: 'Ba-Bs\'ye e-Fatura ve e-Arşiv belgeleri dahil mi, sınır KDV hariç mi?', varsayim: 'Hepsi dahil, KDV hariç toplam üzerinden (araştırma 19).', hizmetler: ['vergi.babs'] },
  { kimlik: 'gecikme-zammi', tur: 'smmm', soru: 'Gecikme zammı aylık %4,5 ve gün bazında kıst hesap doğru mu?', varsayim: 'Kural tablosunda %4,5, doğrulanmadı (araştırma 20).', hizmetler: ['vergi.hesaplayici'] },
  { kimlik: 'tatiller', tur: 'smmm', soru: '2026-2027 resmî tatil ve bayram günleri, arife yarım günleri vergi süresini kaydırır mı?', varsayim: 'Tam gün tatiller kaydırıyor, arifeler kaydırmıyor (araştırma 21).', hizmetler: ['vergi.takvim'] },
  { kimlik: 'stok-irsaliye', tur: 'smmm', soru: 'İrsaliyeli satışta stok çıkışı irsaliye tarihinde mi yapılmalı?', varsayim: 'Stok çıkışı fatura anında; faturalanmamış irsaliye 7 günde uyarı (araştırma 28).', hizmetler: ['satis.siparis-irsaliye', 'stok.kart'] },
  { kimlik: 'kur-turu', tur: 'smmm', soru: 'Döviz değerlemesinde ve dövizli faturada hangi TCMB kuru (alış/efektif) ve hangi gün kullanılmalı?', varsayim: 'Döviz alış kuru, işlem gününden önceki iş günü bülteni (araştırma 15).', hizmetler: ['banka.degerleme', 'fatura.dovizli'] },
  { kimlik: 'binek-kist', tur: 'smmm', soru: 'Binek otomobilde kıst amortisman ve gider sınırının ÖTV-KDV dahil/haric uygulaması doğru mu?', varsayim: 'Binekte alış ayından itibaren kıst; sınır aşan oran KKEG (araştırma 23).', hizmetler: ['defter.sabit-kiymet'] },
  { kimlik: 'finansman-gider', tur: 'smmm', soru: 'Finansman gider kısıtlaması %10 oranı ve hesaplama yöntemi güncel mi?', varsayim: '%10, yabancı kaynağın öz kaynağı aşan kısmına isabet eden gider üzerinden.', hizmetler: ['vergi.hesaplayici'] },
  { kimlik: 'asgari-kv', tur: 'smmm', soru: 'Asgari kurumlar vergisinin matrahı (ticari kâr + KKEG) ve düşülebilecek istisnalar doğru mu?', varsayim: 'Ticari kâr + KKEG üzerinden %10; istisnalar düşülmeden (araştırma 24).', hizmetler: ['vergi.beyanname'] },
  { kimlik: 'gecici-pesin', tur: 'smmm', soru: 'Geçici vergiden mahsup edilecek peşin vergiler (193) ile ödenen geçici vergilerin ayrımı doğru mu?', varsayim: 'Açıklamasında "geçici" geçen 193 kayıtları geçici vergi ödemesi sayılıyor, gerisi stopaj.', hizmetler: ['vergi.beyanname'] },
  { kimlik: 'bordro-yemek', tur: 'smmm', soru: 'Nakit yemek bedeli istisnasını aşan kısım SGK primine de tabi mi; bordro hesapları örnek bordrolarla tutuyor mu?', varsayim: '2026 asgari ücret neti 28.075,50 TL testte tutuyor; aşan yemek bedeli hem SGK hem vergiye ekleniyor (araştırma 25).', hizmetler: ['genel.bordro'] },
  { kimlik: 'edefter-sema', tur: 'smmm', soru: 'e-Defter XBRL GL paketi GİB şema doğrulayıcısından geçiyor mu; berat süreleri (Aralık istisnası) doğru mu?', varsayim: 'Basitleştirilmiş şema, üç ay sonu kuralı (araştırma 9 ve 26).', hizmetler: ['vergi.edefter'] },
  { kimlik: 'aktarim-format', tur: 'smmm', soru: 'Luca, Zirve, Logo, Mikro, ETA fiş aktarma şablonları gerçek dosyalarla tutuyor mu?', varsayim: 'Genel şablonlara göre yazıldı (araştırma 12); ilk aktarımda birkaç fişle denenecek.', hizmetler: ['musavir.aktarim'] },
  { kimlik: 'dbs-format', tur: 'smmm', soru: 'DBS (Defter Beyan Sistemi) toplu yükleme biçimi.', varsayim: 'Okunur döküm üretiliyor; resmî biçim araştırma 18.', hizmetler: ['defter.isletme'] },
  { kimlik: 'ornek-islem', tur: 'smmm', soru: 'Program, mali müşavirin hazırlayacağı örnek işlem setinden kuruşu kuruşuna geçmeli (yayın öncesi şart).', varsayim: 'Örnek set bekleniyor; testler şimdilik bizim hesapladığımız örneklerle.', hizmetler: ['defter.kural-motoru'] },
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
