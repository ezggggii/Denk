import { createHash } from 'node:crypto';
import type { Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { ebelgeler, yenidenDene, type Entegrator } from '../ebelge/entegrator.ts';
import { geceDurumu, geceIsiCalistir, sonrakiCalisma, VARSAYILAN_GECE, type GeceAyari } from '../ebelge/gece.ts';
import { KurServisi, istanbulTarihi, internettenGetir, type Getirici } from '../kur/tcmb.ts';
import { uyarilariUret } from '../asistan/uyarilar.ts';
import { beratSonGunu, edefterKaydi, onKontrol } from '../edefter/edefter.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { bildir } from '../genel/bildirim.ts';

/**
 * Zamanlanmış işler ve nerede çalıştıkları (hizmet: ayar.bulut-calisan).
 *
 * Kullanıcı kararı (2026-12-10): "Olabildiğince çok iş bilgisayar kapalıyken de yapılsın; özellikle bilgisayar açıkken
 * yapılması gereken işler varsa mecbur öyle olacak." Bu dosya her zamanlanmış işin nerede çalışabildiğini ve cihaz
 * gerektirenlerin nedenini tek listede tutar. Bulut çalışanı açıksa (src/bulut/calisan.ts) aşağıdaki GOREVLER bulutta
 * çalışır; masaüstü aynı işleri yalnız yedek olarak yapar (bulut çalışanına ulaşılamıyorsa).
 */

export interface GorevTanimi {
  kod: GorevKodu;
  ad: string;
  /** Ne yapar, ne sıklıkla */
  aciklama: string;
  hizmet: string;
}

export type GorevKodu = 'ebelge-gece' | 'ebelge-yeniden' | 'kur' | 'uyarilar' | 'edefter-hazirlik';

/** Bilgisayar kapalıyken bulutta yapılabilen, programda kodu olan işler. */
export const GOREVLER: readonly GorevTanimi[] = [
  { kod: 'ebelge-gece', ad: 'Gelen e-Faturaların gece çekimi', hizmet: 'ebelge.gonder-al', aciklama: 'Her gece 02:30 (Türkiye saati) gelen e-Faturalar entegratörden çekilir ve onay kuyruğuna düşer; gönderilmiş e-Fatura, e-Arşiv, e-İrsaliye, e-SMM ve e-MM durumları güncellenir; "kendiliğinden kesilsin" açık planlı faturaların (kira, abonelik...) günü gelenleri kesilip gönderilir. Bulutta kesilen fatura bulut çalışanının kendi serisini alır ve fişi bulut bölgesinde numaralanır; bilgisayarın internetsiz yazdıklarıyla çakışmaz. Hata olursa 30 dk - 4 sa arayla tekrar denenir.' },
  { kod: 'ebelge-yeniden', ad: 'Gönderilemeyen e-Belgelerin yeniden gönderimi', hizmet: 'ebelge.gonder-al', aciklama: 'Gönderim sonucu belirsiz kalan ya da entegratörün geçici hatayla geri çevirdiği belgeler 5 dakikada bir kontrol edilir; zamanı gelen yeniden gönderilir (aynı ETTN ile, çift gönderim olmaz).' },
  { kod: 'kur', ad: 'TCMB döviz kurlarının çekimi', hizmet: 'fatura.dovizli', aciklama: 'Hafta içi 15:35\'ten sonra günün TCMB bülteni çekilir ve saklanır (alınamazsa yarım saatte bir tekrar). Bilgisayar açıldığında kur hazırdır.' },
  { kod: 'edefter-hazirlik', ad: 'e-Defter hazırlığı', hizmet: 'vergi.edefter', aciklama: 'Her sabah 07:00\'den sonra beratı alınmamış son dört ayın e-Defter ön kontrolü yapılır (dönem kilidi, denge, hesap planı, kaynak belge); sonuç e-Defter ekranında hazır olur. Kontrol geçtiyse ve son gün yaklaştıysa "mali mühürü takıp imzalayın", hata varsa ne düzeltileceği bildirilir. İmza mali mühür kartıyla bilgisayarda atılır.' },
  { kod: 'uyarilar', ad: 'Süre ve mevzuat hatırlatmaları', hizmet: 'asistan.mevzuat-uyari', aciklama: 'Her sabah 06:00\'dan sonra vergi günleri, çek-senet vadeleri, faturalanmamış irsaliyeler, kritik stok, e-Belge hataları, sözleşme tarihleri ve KVKK süreleri bildirim kutusuna yazılır.' },
];

/** Buluta taşınması planlanan, henüz kodu ya da ön koşulu eksik işler. */
export const BULUTA_TASINACAK: readonly { ad: string; engel: string; hizmet: string }[] = [
  { ad: 'Hatırlatmaların e-posta / WhatsApp ile gönderilmesi', hizmet: 'genel.bildirim', engel: 'Bildirimler bulutta üretiliyor; tahsilat hatırlatması şimdilik kullanıcının kendi e-posta/WhatsApp uygulamasında taslak olarak açılıyor. Bulutun kendiliğinden göndermesi için firmanın e-posta / WhatsApp Business hesabı ve müşteriye otomatik mesaj gönderme kararı gerekli (SORULACAKLAR).' },
  { ad: 'Açık bankacılıktan hareket çekimi', hizmet: 'banka.hareket', engel: 'Açık bankacılık bağlantısı henüz yok; geldiğinde gece işi olarak bulutta çalışır.' },
];

/** Zorunlu olarak kullanıcının bilgisayarında kalan işler ve nedenleri. */
export const CIHAZDA_KALANLAR: readonly { ad: string; neden: string; hizmet: string }[] = [
  { ad: 'Mali mühürle imza (e-Defter beratı ve parçaları)', hizmet: 'vergi.edefter', neden: 'Mali mühür USB kart/token içindeki gizli anahtarla imzalar; anahtar karttan çıkmaz. Kart takılı bilgisayar açık olmalı.' },
  { ad: 'Islak imzalı belgeler', hizmet: 'belge.diger', neden: 'Kâğıda atılan imza; tarama/fotoğraf yükleme kullanıcının elinde. (Ayrıntısı kullanıcıyla ayrıca konuşulacak.)' },
  { ad: 'Yeni cihaz onayı ve erişim kaldırma (parmak izi karşılaştırma)', hizmet: 'ayar.bulut', neden: 'Güvenlik gereği firma anahtarını yalnız işletme sahibinin bilgisayarı verir; bulut sunucusu bu kararı veremez.' },
  { ad: 'Kurtarma anahtarı üretme ve gösterme', hizmet: 'ayar.guvenlik', neden: 'Kurtarma anahtarı yalnız sahibin ekranında görünür; buluta açık hâli hiç gitmez.' },
  { ad: 'Bulut çalışanını açma, kapatma ve entegratör anahtarını ona verme', hizmet: 'ayar.bulut-calisan', neden: 'Entegratör API anahtarı bilgisayarın kasasındadır; buluta yalnız sahibin onayıyla, bulut çalışanına mühürlenerek gider.' },
  { ad: 'Yapay zekâ uygulamasına (MCP) veri verme', hizmet: 'asistan.mcp', neden: 'MCP köprüsü kullanıcının bilgisayarındaki yapay zekâ uygulamasıyla konuşur; salt okunur ve yerel.' },
  { ad: 'Belge fotoğrafı ve PDF okuma (OCR)', hizmet: 'belge.yukle', neden: 'Kişisel veri bilgisayardan çıkmasın diye (KVKK) yerelde yapılıyor. Belgeyi yükleyen kullanıcı zaten bilgisayar başında olduğu için bulut gerekmez.' },
];

// ── Çalıştırma ──

export interface GorevBaglami {
  depo: TamDepo;
  /** Açık entegratör; bağlantı yoksa undefined */
  entegrator: () => Promise<Entegrator | undefined>;
  kim: Kullanici;
  simdi: Date;
  getir?: Getirici;
  gece?: GeceAyari;
}
export interface GorevKaydi { sonDeneme?: string; sonBasari?: string; ozet?: string; hata?: string; yer?: 'bulut' | 'cihaz' }

const DAKIKA = 60_000;
/** Bu süredir "gönderiliyor"da kalan belge yarıda kalmış sayılır (o an süren gönderime dokunulmaz). */
const TAKILI_MS = 10 * DAKIKA;
/** TSİ saat:dakika (Türkiye 2016'dan beri sabit UTC+3) */
const trSaat = (an: Date) => { const d = new Date(an.getTime() + 3 * 3_600_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const trHaftaIci = (an: Date) => { const g = new Date(an.getTime() + 3 * 3_600_000).getUTCDay(); return g !== 0 && g !== 6; };
const gecti = (k: GorevKaydi, ms: number, simdi: Date) => !k.sonDeneme || simdi.getTime() - Date.parse(k.sonDeneme) >= ms;

/** İşin zamanı geldi mi. `k` bu cihazın son çalışma kaydı (bellekte; program yeniden açılınca boş başlar). */
export function zamaniGeldi(kod: GorevKodu, depo: TamDepo, k: GorevKaydi, simdi: Date, gece: GeceAyari = VARSAYILAN_GECE): boolean {
  switch (kod) {
    case 'ebelge-gece':
      // Durum kartı eşitlenir: bulutta yapılan çekimi bilgisayar da görür, ikinci kez yapmaz.
      return sonrakiCalisma(simdi, geceDurumu(depo), { ...gece, acilisGecikmesiMs: 0 }).getTime() <= simdi.getTime();
    case 'ebelge-yeniden':
      if (!gecti(k, 5 * DAKIKA, simdi)) return false;
      return ebelgeler(depo, 'belirsiz').length > 0
        || ebelgeler(depo, 'gonderiliyor').some(b => simdi.getTime() - Date.parse(b.gecmis.at(-1)?.zaman ?? '1970-01-01') >= TAKILI_MS)
        || ebelgeler(depo, 'hata').some(b => b.geciciHata && b.sonrakiDeneme && b.sonrakiDeneme <= simdi.toISOString());
    case 'kur':
      if (!trHaftaIci(simdi) || trSaat(simdi) < 15 * 60 + 35) return false;
      if (depo.kart('kur-bulteni', istanbulTarihi(simdi))) return false;
      return gecti(k, 30 * DAKIKA, simdi);
    case 'edefter-hazirlik':
      return trSaat(simdi) >= 7 * 60 && !!firmaOku(depo)?.eDefter && (!k.sonBasari || istanbulTarihi(new Date(k.sonBasari)) !== istanbulTarihi(simdi));
    case 'uyarilar':
      return trSaat(simdi) >= 6 * 60 && (!k.sonBasari || istanbulTarihi(new Date(k.sonBasari)) !== istanbulTarihi(simdi));
  }
}

/** İşi bir kez çalıştırır; kısa özet döndürür. Hata fırlatabilir (planlayıcı yakalar). */
export async function gorevCalistir(kod: GorevKodu, b: GorevBaglami): Promise<string> {
  switch (kod) {
    case 'ebelge-gece': {
      const ent = await b.entegrator();
      if (!ent) return 'entegratör bağlantısı yok; atlandı';
      const s = await geceIsiCalistir(b.depo, ent, b.simdi, () => b.simdi);
      if (s.hata) throw new Error(s.hata);
      return `${s.gelen} gelen fatura, ${s.durumGuncellenen} durum, ${s.ekBelgeGuncellenen} ek belge`;
    }
    case 'ebelge-yeniden': {
      const ent = await b.entegrator();
      if (!ent) return 'entegratör bağlantısı yok; atlandı';
      const r = await yenidenDene(b.depo, ent, b.kim, b.simdi, TAKILI_MS);
      return `${r.denenen} belge denendi, ${r.basarili} gönderildi`;
    }
    case 'kur': {
      const r = await new KurServisi(b.depo, b.getir ?? internettenGetir, () => b.simdi).guncel();
      if (!r.canli) throw new Error('TCMB\'ye ulaşılamadı');
      return `${r.bulten.tarih} bülteni (${r.bulten.bultenNo})`;
    }
    case 'edefter-hazirlik': {
      const r = edefterHazirla(b.depo, b.simdi);
      return `${r.donem} dönem kontrol edildi, ${r.hazir} imzaya hazır, ${r.hatali} hatalı`;
    }
    case 'uyarilar': {
      const r = uyarilariUret(b.depo, istanbulTarihi(b.simdi));
      return `${r.uretilen} yeni bildirim`;
    }
  }
}

export interface EDefterHazirlik { donem: string; zaman: string; gecti: boolean; hatalar: string[]; uyarilar: string[]; fisSayisi: number; sonGun?: string }
export const edefterHazirligi = (depo: TamDepo, donem: string) => depo.kart<EDefterHazirlik>('edefter-hazirlik', donem);

/**
 * e-Defter hazırlığı (bulutta ya da bilgisayarda): beratı alınmamış son dört kapanmış ayın ön kontrolünü yapar ve sonucu
 * `edefter-hazirlik` kartına yazar (yalnız sonuç değiştiyse; her gün eşitleme paketi üretmesin). İmzaya hazır dönemin son
 * günü 10 gün içindeyse ya da hata varsa bildirim üretir. Dosyaların kendisi imza anında bilgisayarda üretilir
 * (edefterGonder): imza mali mühür kartı ister, kart bilgisayarda.
 */
export function edefterHazirla(depo: TamDepo, simdi: Date): { donem: number; hazir: number; hatali: number } {
  const f = firmaOku(depo);
  const s = { donem: 0, hazir: 0, hatali: 0 };
  if (!f?.eDefter) return s;
  const bugun = istanbulTarihi(simdi);
  const [y, a] = bugun.split('-').map(Number) as [number, number];
  for (let i = 4; i >= 1; i--) {
    const t = y * 12 + (a - 1) - i, donem = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
    if (edefterKaydi(depo, donem)?.durum === 'berat-alindi') continue;
    s.donem++;
    const k = onKontrol(depo, donem);
    let sonGun: string | undefined;
    try { sonGun = beratSonGunu(f, donem); } catch { /* takvim yoksa son gün gösterilmez */ }
    const fisSayisi = depo.fisler().filter(x => x.tarih.startsWith(donem)).length;
    const yeni: EDefterHazirlik = { donem, zaman: simdi.toISOString(), gecti: k.gecti, hatalar: k.hatalar, uyarilar: k.uyarilar, fisSayisi, ...(sonGun ? { sonGun } : {}) };
    const eski = edefterHazirligi(depo, donem);
    const ayni = eski && JSON.stringify({ ...eski, zaman: '' }) === JSON.stringify({ ...yeni, zaman: '' });
    if (!ayni) depo.kartYaz('edefter-hazirlik', donem, yeni);
    if (k.gecti) {
      s.hazir++;
      const kalan = sonGun ? Math.round((Date.parse(sonGun) - Date.parse(bugun)) / 86_400_000) : undefined;
      if (kalan !== undefined && kalan <= 10) bildir(depo, { anahtar: `edefter:${donem}:imza`, tur: 'e-defter', baslik: `${donem} e-Defteri imzaya hazır`, metin: `Mali mühür kartını takıp e-Defter ekranından imzalayın; son gün ${sonGun}`, onem: kalan <= 3 ? 'kritik' : 'uyari', tarih: bugun, hizmet: 'vergi.edefter', sonTarih: sonGun! });
    } else if (fisSayisi > 0) {
      s.hatali++;
      // Yalnız ay kilitlenmemişse ve son gün uzaksa uyarmak gürültü olur: son 15 gün ya da gerçek hata (kilit dışı) bildirilir.
      const kilitDisi = k.hatalar.filter(h => !/kilitlenmeden/.test(h));
      const kalan = sonGun ? Math.round((Date.parse(sonGun) - Date.parse(bugun)) / 86_400_000) : 99;
      if (kilitDisi.length || kalan <= 15) bildir(depo, { anahtar: `edefter:${donem}:hata:${createHash('sha256').update(k.hatalar.join('|')).digest('hex').slice(0, 8)}`, tur: 'e-defter', baslik: `${donem} e-Defteri hazır değil`, metin: k.hatalar.slice(0, 3).join('; '), onem: kalan <= 7 ? 'kritik' : 'uyari', tarih: bugun, hizmet: 'vergi.edefter', ...(sonGun ? { sonTarih: sonGun } : {}) });
    }
  }
  return s;
}

export interface PlanlayiciSecenegi {
  depo: () => TamDepo | undefined;
  /** Bu planlayıcının sorumlu olduğu işler (her turda yeniden sorulur) */
  gorevler: () => readonly GorevKodu[];
  entegrator: () => Promise<Entegrator | undefined>;
  kim: Kullanici;
  yer: 'bulut' | 'cihaz';
  /** İş bulutta yapılıyorsa true: bu cihaz o işi atlar (masaüstünde bulut çalışanı açık ve ulaşılabilirken) */
  atla?: (kod: GorevKodu) => Promise<boolean>;
  /** İşlerden önce (bulut çalışanında: eşitle, en güncel veriyle çalışılsın) */
  once?: () => Promise<void>;
  /** En az bir iş çalıştıktan sonra (eşitle: sonuç diğer cihazlara gitsin) */
  sonra?: () => Promise<void> | void;
  saat?: () => Date;
  getir?: Getirici;
  gece?: GeceAyari;
  /** Tur aralığı (varsayılan 60 sn) */
  aralikMs?: number;
}

/**
 * Zamanlanmış işleri dakikada bir kontrol edip zamanı gelenleri çalıştırır. Aynı anda iki tur olmaz; bir işin hatası
 * diğerlerini durdurmaz. Hem masaüstünde hem bulut çalışanında aynı kod çalışır.
 */
export class GorevPlanlayici {
  private readonly s: PlanlayiciSecenegi;
  private readonly kayit = new Map<GorevKodu, GorevKaydi>();
  private zaman: ReturnType<typeof setInterval> | undefined;
  private calisiyor: Promise<GorevKodu[]> | undefined;

  constructor(s: PlanlayiciSecenegi) { this.s = s; }
  private get simdi() { return (this.s.saat ?? (() => new Date()))(); }

  baslat() {
    if (this.zaman) return;
    this.zaman = setInterval(() => { void this.tur().catch(() => undefined); }, this.s.aralikMs ?? DAKIKA);
    this.zaman.unref?.();
    void this.tur().catch(() => undefined);
  }
  durdur() { if (this.zaman) clearInterval(this.zaman); this.zaman = undefined; }

  durum(): Record<string, GorevKaydi> { return Object.fromEntries(this.kayit); }

  /** Bir tur: çalıştırılan işlerin kodları. */
  tur(): Promise<GorevKodu[]> {
    this.calisiyor ??= this.calistir().finally(() => { this.calisiyor = undefined; });
    return this.calisiyor;
  }

  private async calistir(): Promise<GorevKodu[]> {
    const depo0 = this.s.depo();
    if (!depo0) return [];
    const adaylar: GorevKodu[] = [];
    for (const kod of this.s.gorevler()) {
      if (!zamaniGeldi(kod, depo0, this.kayit.get(kod) ?? {}, this.simdi, this.s.gece)) continue;
      if (this.s.atla && await this.s.atla(kod)) continue;
      adaylar.push(kod);
    }
    if (!adaylar.length) return [];
    if (this.s.once) await this.s.once().catch(() => undefined);
    const yapilan: GorevKodu[] = [];
    for (const kod of adaylar) {
      const depo = this.s.depo();
      if (!depo) break;
      const simdi = this.simdi;
      // Eşitlemeden sonra (başka cihaz yapmış olabilir) tekrar bakılır.
      if (!zamaniGeldi(kod, depo, this.kayit.get(kod) ?? {}, simdi, this.s.gece)) continue;
      const k: GorevKaydi = { ...this.kayit.get(kod), sonDeneme: simdi.toISOString(), yer: this.s.yer };
      try {
        k.ozet = await gorevCalistir(kod, {
          depo, entegrator: this.s.entegrator, kim: this.s.kim, simdi,
          ...(this.s.getir ? { getir: this.s.getir } : {}), ...(this.s.gece ? { gece: this.s.gece } : {}),
        });
        k.sonBasari = simdi.toISOString(); delete k.hata;
      } catch (e) { k.hata = e instanceof Error ? e.message : String(e); }
      this.kayit.set(kod, k);
      yapilan.push(kod);
    }
    if (yapilan.length && this.s.sonra) await Promise.resolve(this.s.sonra()).catch(() => undefined);
    return yapilan;
  }
}
