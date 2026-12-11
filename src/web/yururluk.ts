/**
 * Web ve mobil uygulamanın yürürlük anahtarı (hizmet: ayar.web-mobil; yol haritası iş 16, rakip eksiği R3).
 *
 * Kullanıcı kararı (2026-12-11): web ve mobil uygulamanın altyapısı şimdi kurulur; arayüzü ayrıca ayrıntılı konuşulur.
 * Kullanıcı "yürürlüğe geçir" diyene kadar web ve mobil HİÇBİR GERÇEK FİRMAYA açılmaz:
 *  - web kapısı (src/web/kapi.ts) gerçek firma verisine giden her isteğe "henüz açılmadı" der (yalnız sağlık ucu ve
 *    bellekteki deneme verisiyle önizleme çalışır),
 *  - masaüstü programı Ayarlar'da web erişimini açtırmaz (src/bulut/calisanBaglanti.ts webAc).
 *
 * Yürürlüğe geçirmek için yalnız bu dosyadaki iki satır değişir (tarih ve true); başka hiçbir yere dokunulmaz.
 * Testler anahtarı seçenekle verir, bu dosyayı değiştirmez.
 */
export const WEB_YURURLUK = {
  yururlukte: false,
  /** Kullanıcının "yürürlüğe geçir" dediği gün (YYYY-AA-GG) */
  tarih: undefined as string | undefined,
} as const;

export const YURURLUKTE_DEGIL = 'Denk web ve mobil uygulaması henüz kullanıma açılmadı. Şimdilik masaüstü programını kullanın.';
