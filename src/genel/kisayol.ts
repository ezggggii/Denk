/**
 * Klavye kısayolları ve hızlı giriş (hizmet: genel.kisayol). Logo, Luca, Mikro ve Zirve kullanıcılarının alıştığı tuşlar
 * korunur (araştırma 11'de menü ağaçları kesinleşecek). Masaüstü arayüzü bu tabloyu okur; aynı tuş iki işe atanamaz (test).
 */
export interface Kisayol { tus: string; islem: string; ekran: string; hizmet: string }

export const KISAYOLLAR: readonly Kisayol[] = [
  { tus: 'F2', islem: 'Yeni satış faturası', ekran: 'Faturalar > Yeni fatura', hizmet: 'fatura.satis' },
  { tus: 'F3', islem: 'Yeni alış faturası', ekran: 'Faturalar > Alış', hizmet: 'fatura.alis' },
  { tus: 'F4', islem: 'Cari ara', ekran: 'Cari Hesaplar', hizmet: 'cari.hesap' },
  { tus: 'F5', islem: 'Listeyi yenile', ekran: 'Her liste', hizmet: 'genel.kisayol' },
  { tus: 'F6', islem: 'Stok ara', ekran: 'Stok', hizmet: 'stok.kart' },
  { tus: 'F7', islem: 'Kasa tahsil/tediye fişi', ekran: 'Kasa ve Banka', hizmet: 'banka.hesap' },
  { tus: 'F8', islem: 'Banka hareketleri', ekran: 'Kasa ve Banka > Hareketler', hizmet: 'banka.hareket' },
  { tus: 'F9', islem: 'Mahsup fişi', ekran: 'Muhasebe > Fiş', hizmet: 'defter.yevmiye' },
  { tus: 'F10', islem: 'Kaydet', ekran: 'Her form', hizmet: 'genel.kisayol' },
  { tus: 'F12', islem: 'Asistanı aç', ekran: 'Sağ panel', hizmet: 'asistan.sohbet' },
  { tus: 'Ctrl+U', islem: 'Belge yükle', ekran: 'Giderler ve Fişler > Belge yükle', hizmet: 'belge.yukle' },
  { tus: 'Ctrl+O', islem: 'Onay bekleyenler', ekran: 'Giderler ve Fişler > Onay bekleyen', hizmet: 'belge.onay' },
  { tus: 'Ctrl+M', islem: 'Hesap bakiyeleri', ekran: 'Raporlar > Muhasebe', hizmet: 'rapor.mali-tablolar' },
  { tus: 'Ctrl+E', islem: 'Excel\'e aktar', ekran: 'Her liste', hizmet: 'genel.excel' },
  { tus: 'Ctrl+P', islem: 'Yazdır / PDF', ekran: 'Her belge', hizmet: 'genel.kisayol' },
  { tus: 'Ctrl+K', islem: 'Komut ara (her ekrana ve işleme hızlı geçiş)', ekran: 'Her ekran', hizmet: 'genel.kisayol' },
  { tus: 'Esc', islem: 'Vazgeç / kapat', ekran: 'Her form', hizmet: 'genel.kisayol' },
];
