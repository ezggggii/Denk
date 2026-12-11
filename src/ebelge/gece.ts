import { Defter, DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { ebelgeGonder, gelenleriCek, durumlariGuncelle, type Entegrator } from './entegrator.ts';
import { kesilecekler, planliKes } from '../belge/planliFatura.ts';
import { ekBelgeleriIsle, type EkBelgeEntegratoru } from './ekbelge.ts';
import { belgeEkle } from '../belge/kuyruk.ts';

/**
 * Gece işleri (hizmet: ebelge.gonder-al, rakip karşılığı R5 "gelen e-Faturaları gece kendiliğinden çekme").
 *
 * Her gece belirlenen saatte (varsayılan 02:30 Türkiye saati) entegratörden:
 *  1. gelen e-Faturalar çekilir (son başarılı çekimden 2 saat geriden başlanır; aynı ETTN ikinci kez yazılmaz) ve
 *     onay için belge kuyruğuna "e-fatura" kanalıyla düşer (deftere kendiliğinden yazılmaz; kullanıcı onaylar),
 *  2. gönderilmiş e-Fatura/e-Arşiv belgelerinin durumu güncellenir,
 *  3. e-İrsaliye, e-SMM, e-MM gönderim ve durumları işlenir,
 *  4. kendiliğinden kesilmesi açık planlı faturaların günü gelenleri kesilip gönderilir (src/belge/planliFatura.ts).
 * Program o saatte kapalıysa (bilgisayar kapalı) açıldıktan kısa süre sonra kaçırılan çekim yapılır. Hata olursa
 * 30 dk, 1 sa, 2 sa, 4 sa arayla yeniden denenir; ertesi gecenin saati gelince olağan sıraya dönülür.
 * Durum `ebelge-gece` kartında saklanır, her çalışma denetim izine yazılır.
 */

export interface GeceAyari {
  /** Türkiye saatiyle çalışma saati ve dakikası */
  saat: number;
  dakika: number;
  /** Kapalı kalınca kaçırılan çekim açılıştan ne kadar sonra yapılır (ms) */
  acilisGecikmesiMs?: number;
}
export const VARSAYILAN_GECE: GeceAyari = { saat: 2, dakika: 30 };

export interface GeceSonucu {
  basladi: string;
  bitti: string;
  gelen: number;
  hataliGelen: { ettn: string; hata: string }[];
  durumGuncellenen: number;
  ekBelgeGuncellenen: number;
  /** Kesilen planlı faturalar */
  planli?: { plan: string; no: string; gonderildi: boolean }[];
  hata?: string;
}

export interface GeceDurumu {
  /** Son deneme (başarılı ya da değil) */
  sonDeneme?: string;
  /** Son başarılı çalışmanın başladığı an: sonraki gelen çekimi buradan (2 saat geriden) başlar */
  sonBasari?: string;
  /** Gelen çekim penceresinin başı, sonBasari'dan eskiyse: XML'i indirilemeyen belge varken pencere ilerlemez. */
  cekimBasi?: string;
  ardisikHata: number;
  son?: GeceSonucu;
}

const KART = 'ebelge-gece', ANAHTAR = 'durum';
/** Türkiye 2016'dan beri yaz saati uygulamıyor: sabit UTC+3 */
const TR_FARK_MS = 3 * 3_600_000;
const SAAT_MS = 3_600_000, GUN_MS = 24 * SAAT_MS;
const ORTUSME_MS = 2 * SAAT_MS;
const TEKRAR_MS = [30 * 60_000, SAAT_MS, 2 * SAAT_MS, 4 * SAAT_MS];
export const SISTEM: Kullanici = { id: 'sistem-gece', ad: 'Gece işleri', rol: 'sistem' };

export const geceDurumu = (depo: TamDepo): GeceDurumu => depo.kart<GeceDurumu>(KART, ANAHTAR) ?? { ardisikHata: 0 };

const ekVarMi = (e: Entegrator): e is Entegrator & EkBelgeEntegratoru => typeof (e as Partial<EkBelgeEntegratoru>).ekBelgeDurumu === 'function';

/** Gece işlerini bir kez çalıştırır. Hata fırlatmaz: sonucu ve hatayı kartta saklar ve döndürür. */
export async function geceIsiCalistir(depo: TamDepo, ent: Entegrator, zaman = new Date(), bitis: () => Date = () => new Date()): Promise<GeceSonucu> {
  const d = geceDurumu(depo);
  const bas = d.cekimBasi ?? d.sonBasari;
  const sonra = bas ? new Date(Date.parse(bas) - ORTUSME_MS).toISOString() : undefined;
  const sonuc: GeceSonucu = { basladi: zaman.toISOString(), bitti: '', gelen: 0, hataliGelen: [], durumGuncellenen: 0, ekBelgeGuncellenen: 0 };
  // Adımlar birbirinden bağımsız: biri hata verse de ötekiler çalışır; hatalar birlikte raporlanır.
  const hatalar: string[] = [];
  const adim = async (ad: string, f: () => Promise<void>) => { try { await f(); } catch (e) { hatalar.push(`${ad}: ${e instanceof Error ? e.message : String(e)}`); } };
  // XML'i indirilemeyen gelen belge varsa çekim penceresi ilerlemez; belge sonraki çalışmada yeniden istenir.
  let tutulacak: string | undefined;
  await adim('Gelen faturalar', async () => {
    const g = await gelenleriCek(depo, ent, sonra, x => belgeEkle(depo, {
      kanal: 'e-fatura', dosyaAdi: `${x.okunan?.no || x.ettn}.xml`, icerik: x.xml, ...(x.okunan ? { gonderen: x.okunan.satici.unvan } : {}),
    }, zaman));
    sonuc.gelen = g.yeni.length;
    sonuc.hataliGelen = [...g.hatali, ...g.indirilemeyen.map(x => ({ ettn: x.ettn, hata: `İndirilemedi, yeniden denenecek: ${x.hata}` }))];
    if (g.indirilemeyen.length) {
      // Pencere en eski indirilemeyen belgenin geliş anına (ya da önceki başa) çekilir; tarih okunamazsa 7 gün geriye.
      const anlar = [...(bas ? [bas] : []), ...g.indirilemeyen.map(x => x.geldi)].map(Date.parse).filter(n => !Number.isNaN(n));
      tutulacak = new Date(anlar.length ? Math.min(...anlar) : zaman.getTime() - 7 * GUN_MS).toISOString();
    }
  });
  await adim('Gönderilen belge durumları', async () => { sonuc.durumGuncellenen = await durumlariGuncelle(depo, ent, zaman); });
  await adim('Planlı faturalar', async () => {
    const bugun = new Date(zaman.getTime() + TR_FARK_MS).toISOString().slice(0, 10);
    const defter = new Defter(depo, () => zaman);
    const kesilen: NonNullable<GeceSonucu['planli']> = [];
    const hata: string[] = [];
    for (const { plan, donemler } of kesilecekler(depo, bugun).filter(k => k.plan.otomatik)) {
      for (let i = 0; i < donemler.length; i++) {
        let no: string;
        try { no = planliKes(depo, defter, plan.kod, bugun, SISTEM, zaman).fatura.no; }
        catch (e) { hata.push(`${plan.kod}: ${e instanceof Error ? e.message : String(e)}`); break; }
        // Kesilen fatura gönderilemezse kesim geri alınmaz; e-Belge yeniden deneme kuyruğunda kalır.
        let gonderildi = true;
        try { await ebelgeGonder(depo, ent, no, SISTEM, zaman); } catch (e) { gonderildi = false; hata.push(`${no} gönderilemedi: ${e instanceof Error ? e.message : String(e)}`); }
        kesilen.push({ plan: plan.kod, no, gonderildi });
      }
    }
    if (kesilen.length) sonuc.planli = kesilen;
    if (hata.length) throw new Error(hata.join('; '));
  });
  if (ekVarMi(ent)) await adim('e-İrsaliye ve diğer belgeler', async () => { sonuc.ekBelgeGuncellenen = (await ekBelgeleriIsle(depo, ent, SISTEM, zaman)).guncellenen; });
  if (hatalar.length) sonuc.hata = hatalar.join(' · ');
  sonuc.bitti = bitis().toISOString();
  const yeni: GeceDurumu = sonuc.hata
    ? { ...d, sonDeneme: sonuc.basladi, ardisikHata: d.ardisikHata + 1, son: sonuc }
    : { sonDeneme: sonuc.basladi, sonBasari: sonuc.basladi, ...(tutulacak ? { cekimBasi: tutulacak } : {}), ardisikHata: 0, son: sonuc };
  depo.kartYaz(KART, ANAHTAR, yeni);
  depo.denetimEkle({
    zaman: sonuc.bitti, kim: `${SISTEM.ad} (sistem)`, islem: sonuc.hata ? 'gece e-belge hatası' : 'gece e-belge',
    ayrinti: (sonuc.hata ? `${sonuc.hata}; ` : '') + `${sonuc.gelen} gelen fatura, ${sonuc.hataliGelen.length} okunamayan${sonuc.hataliGelen.length ? ` (${sonuc.hataliGelen.map(h => h.ettn).join(', ')})` : ''}, ${sonuc.durumGuncellenen} durum, ${sonuc.ekBelgeGuncellenen} ek belge${sonuc.planli?.length ? `, ${sonuc.planli.length} planlı fatura (${sonuc.planli.map(p => p.no).join(', ')})` : ''}`,
  });
  return sonuc;
}

/** `simdi`den sonraki ilk gece saati (Türkiye saatiyle). */
export function sonrakiGeceSaati(simdi: Date, ayar: GeceAyari = VARSAYILAN_GECE): Date {
  const tr = new Date(simdi.getTime() + TR_FARK_MS);
  const hedefTr = Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate(), ayar.saat, ayar.dakika);
  let hedef = hedefTr - TR_FARK_MS;
  if (hedef <= simdi.getTime()) hedef += GUN_MS;
  return new Date(hedef);
}

/**
 * Bir sonraki çalışma zamanı: hata sonrası geri çekilerek tekrar, kaçırılan gece için açılıştan kısa süre sonra,
 * yoksa sıradaki gece saati. Hiçbiri gece saatinden sonraya kalmaz.
 */
export function sonrakiCalisma(simdi: Date, d: GeceDurumu, ayar: GeceAyari = VARSAYILAN_GECE): Date {
  const gece = sonrakiGeceSaati(simdi, ayar);
  const t = simdi.getTime();
  if (d.ardisikHata > 0 && d.sonDeneme) {
    const tekrar = Date.parse(d.sonDeneme) + TEKRAR_MS[Math.min(d.ardisikHata, TEKRAR_MS.length) - 1]!;
    return new Date(Math.min(Math.max(tekrar, t), gece.getTime()));
  }
  // Son başarılı çalışma, en son geçmiş gece saatinden önceyse o gece kaçırılmıştır.
  const gecenGece = gece.getTime() - GUN_MS;
  if (!d.sonBasari || Date.parse(d.sonBasari) < gecenGece) return new Date(t + (ayar.acilisGecikmesiMs ?? 2 * 60_000));
  return gece;
}

export interface GeceZamanlayiciSecenegi {
  depo: () => TamDepo | undefined;
  /**
   * Açık entegratör bağlantısı. Bağlantı hiç kurulmamışsa undefined: gece işi sessizce atlanır. Kurulmuş ama
   * açılamıyorsa (anahtar yok) hata fırlatır; hata durum kartına yazılır ve ekranda görünür.
   */
  entegrator: () => Entegrator | undefined | Promise<Entegrator | undefined>;
  ayar?: GeceAyari;
  saat?: () => Date;
  /**
   * Gece işi bulut çalışanında yapılıyorsa true (src/bulut/calisanBaglanti.ts): zamanlanmış çalışma atlanır, sonuç
   * eşitlemeyle gelir. Bulut çalışanına ulaşılamazsa false döner ve iş bu bilgisayarda yapılır. "Şimdi çek" etkilenmez.
   */
  bulutta?: () => Promise<boolean>;
}

/** Programın açık kaldığı sürece gece işlerini zamanlar. Motor açılınca `baslat`, kapanınca `durdur` çağrılır. */
export class GeceZamanlayici {
  private zaman: ReturnType<typeof setTimeout> | undefined;
  private calisiyor: Promise<GeceSonucu> | undefined;
  private readonly saat: () => Date;
  private readonly secenek: GeceZamanlayiciSecenegi;
  constructor(secenek: GeceZamanlayiciSecenegi) { this.secenek = secenek; this.saat = secenek.saat ?? (() => new Date()); }

  get ayar(): GeceAyari { return this.secenek.ayar ?? VARSAYILAN_GECE; }

  baslat() { this.kur(); }
  durdur() { if (this.zaman) clearTimeout(this.zaman); this.zaman = undefined; }

  /** Ekrandaki "Şimdi çek" düğmesi de bunu çağırır; aynı anda iki çalışma olmaz. */
  async simdiCalistir(): Promise<GeceSonucu> {
    const s = await this.calistir();
    if (!s) throw new DefterHatasi('BAGLANTI', 'Açık bir entegratör bağlantısı yok; Ayarlar > e-Belge\'dan kurun');
    return s;
  }

  /** Entegratör bağlantısı hiç yoksa undefined (zamanlanmış çalışmada sessizce atlanır). */
  private async calistir(zamanli = false): Promise<GeceSonucu | undefined> {
    if (this.calisiyor) return this.calisiyor;
    const depo = this.secenek.depo();
    if (!depo) throw new DefterHatasi('KILITLI', 'Veritabanı kilitli; gece işleri çalışamaz');
    let bos = false;
    this.calisiyor = (async () => {
      if (zamanli && this.secenek.bulutta && await this.secenek.bulutta().catch(() => false)) { bos = true; return undefined as unknown as GeceSonucu; }
      let ent: Entegrator | undefined;
      try { ent = await this.secenek.entegrator(); } catch (e) { ent = hataliEntegrator(e instanceof Error ? e.message : String(e)); }
      if (!ent) { bos = true; return undefined as unknown as GeceSonucu; }
      return geceIsiCalistir(depo, ent, this.saat(), this.saat);
    })();
    try { const s = await this.calisiyor; return bos ? undefined : s; } finally { this.calisiyor = undefined; this.kur(bos); }
  }

  durum() {
    const depo = this.secenek.depo();
    const d = depo ? geceDurumu(depo) : { ardisikHata: 0 };
    return { ...d, ayar: this.ayar, sonraki: depo ? sonrakiCalisma(this.saat(), d, this.ayar).toISOString() : undefined, calisiyor: !!this.calisiyor };
  }

  /** `geceye`: bağlantı yoksa kaçırılan-çekim kuralı yerine doğrudan sıradaki gece saatine kurulur (döngü olmasın). */
  private kur(geceye = false) {
    this.durdur();
    const depo = this.secenek.depo();
    // Kilitliyse bir saat sonra yeniden bakılır.
    const hedef = !depo ? this.saat().getTime() + SAAT_MS
      : geceye ? sonrakiGeceSaati(this.saat(), this.ayar).getTime()
      : sonrakiCalisma(this.saat(), geceDurumu(depo), this.ayar).getTime();
    const bekle = Math.max(0, Math.min(hedef - this.saat().getTime(), 2 ** 31 - 1));
    this.zaman = setTimeout(() => { if (this.secenek.depo()) void this.calistir(true).catch(() => this.kur(true)); else this.kur(); }, bekle);
    this.zaman.unref?.();
  }
}

/** Bağlantı kurulamadığında hatayı gece sonucuna taşıyan yer tutucu. */
function hataliEntegrator(mesaj: string): Entegrator {
  const at = () => { throw new DefterHatasi('BAGLANTI', mesaj); };
  return { ad: 'bağlantı yok', kayitliKullanici: at, gonder: at, durum: at, gelenler: async () => at(), yanit: at };
}
