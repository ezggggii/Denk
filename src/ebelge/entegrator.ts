import { TICARI_FATURA_YANIT } from '../cekirdek/kurallar.ts';
import { randomUUID } from 'node:crypto';
import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturaOku, faturaIptali } from '../belge/fatura.ts';
import { firmaOku } from '../kartlar/firma.ts';
import { cariOku } from '../kartlar/cari.ts';
import { ublUret, ublCoz, type OkunanFatura } from './ubl.ts';

/**
 * e-Belge gönderme ve alma (hizmet: ebelge.gonder-al). GİB'e doğrudan değil, izinli özel entegratör üzerinden
 * (araştırma 7: entegratör seçimi). Program entegratörü bu arayüzle görür. Bağlayıcılar: Nilvera (birincil, nilvera.ts),
 * NES Bilişim (yedek, nes.ts); bağlantı ayarından kurulum entegratorler.ts'de. Geliştirmede TestEntegratoru kullanılır.
 *
 * Kurallar:
 * - Her faturaya bir kez ETTN (UUID) verilir, değişmez; gönderilmiş belge yeniden gönderilmez.
 * - Çift gönderim koruması: göndermeden önce belge "gonderiliyor" olarak işaretlenir (aynı anda ikinci gönderim reddedilir).
 *   Bağlantı koptuğunda ya da cevap gelmediğinde belge "belirsiz" olur: gitmiş de olabilir, gitmemiş de. Belirsiz belge
 *   tekrar gönderilmeden önce entegratöre ETTN ile sorulur; entegratör biliyorsa durumu alınır, bilmiyorsa aynı ETTN ile
 *   yeniden gönderilir. Yeni ETTN hiçbir zaman verilmez, bu yüzden GİB tarafında iki ayrı fatura oluşamaz.
 * - Geçici hatalar (bağlantı, entegratör meşgul) artan aralıklarla otomatik yeniden denenir; kalıcı hatalar (alıcı kayıtlı
 *   değil, belge reddedildi) denenmez, kullanıcıya bildirilir.
 * - Ticari faturada alıcı 8 gün içinde kabul/red yanıtı verebilir (VUK GT 509, doğrulanacak); süre dolunca kabul sayılır.
 * - İptal edilmiş fatura gönderilmez; gönderilmiş e-Fatura iptali GİB portalı/itiraz yoluyla (araştırma 3).
 * - Gelen e-Fatura doğrudan deftere yazılmaz; belge kuyruğuna onay bekleyen olarak düşer.
 */
export type EBelgeDurumu = 'hazir' | 'gonderiliyor' | 'belirsiz' | 'gonderildi' | 'teslim' | 'kabul' | 'red' | 'hata' | 'iptal';

export interface EBelgeKaydi {
  faturaNo: string;
  ettn: string;
  belgeTuru: 'e-fatura' | 'e-arsiv';
  durum: EBelgeDurumu;
  xml: string;
  gecmis: { zaman: string; durum: EBelgeDurumu; aciklama?: string }[];
  /** Gönderim denemesi sayısı ve geçici hatada bir sonraki deneme zamanı */
  deneme?: number;
  sonrakiDeneme?: string;
  /** Hata geçici mi (yeniden denenebilir) */
  geciciHata?: boolean;
}

/** `hata`: belgenin XML'i indirilemedi (xml boş); liste sürer, belge sonraki çekimde yeniden istenir. */
export interface GelenBelge { ettn: string; xml: string; geldi: string; hata?: string }

/** Özel entegratör bağlantı arayüzü. */
export interface Entegrator {
  readonly ad: string;
  /** VKN/TCKN GİB e-Fatura kayıtlı kullanıcısı mı? Seçilen posta kutusu etiketi ve birden çoksa bütün adaylar (kullanıcıya seçtirmek için). */
  /** unvan: GİB kayıtlı kullanıcı listesindeki ad (entegratör veriyorsa) */
  kayitliKullanici(vkn: string): Promise<{ kayitli: boolean; etiket?: string; adaylar?: string[]; unvan?: string }>;
  /** Bağlantı hatasında istisna fırlatır. `gecici`: entegratör meşgul gibi tekrar denenebilecek ret. `mukerrer`: bu ETTN zaten alınmış. */
  gonder(xml: string, ettn: string, tur: 'e-fatura' | 'e-arsiv'): Promise<{ basarili: boolean; mesaj?: string; gecici?: boolean; mukerrer?: boolean }>;
  /** ETTN entegratörde yoksa undefined */
  durum(ettn: string): Promise<EBelgeDurumu | undefined>;
  gelenler(sonra?: string): Promise<GelenBelge[]>;
  yanit(ettn: string, kabul: boolean, gerekce?: string): Promise<void>;
}

/** Test ve geliştirme entegratörü: bellekte çalışır, hiçbir yere göndermez. */
export class TestEntegratoru implements Entegrator {
  readonly ad = 'Test (gönderim yapmaz)';
  readonly giden = new Map<string, { xml: string; durum: EBelgeDurumu }>();
  readonly gelen: GelenBelge[] = [];
  readonly kayitli = new Set<string>();
  /** Testte kayıtlı kullanıcının unvanı */
  unvanlar = new Map<string, string>();
  async kayitliKullanici(vkn: string) { return this.kayitli.has(vkn) ? { kayitli: true, etiket: `urn:mail:defaultpk@${vkn}`, ...(this.unvanlar.has(vkn) ? { unvan: this.unvanlar.get(vkn)! } : {}) } : { kayitli: false }; }
  /** Testte bağlantı sorunu taklidi: 'kopuk' gitmeden düşer, 'cevapsiz' gider ama cevap gelmez, 'mesgul' geçici ret */
  ariza: 'kopuk' | 'cevapsiz' | 'mesgul' | undefined;
  gonderimSayisi = 0;
  async gonder(xml: string, ettn: string) {
    this.gonderimSayisi++;
    if (this.ariza === 'kopuk') throw new Error('Bağlantı kurulamadı');
    if (this.ariza === 'mesgul') return { basarili: false, gecici: true, mesaj: 'Entegratör meşgul' };
    if (this.giden.has(ettn)) return { basarili: false, mukerrer: true, mesaj: 'ETTN zaten gönderildi' };
    this.giden.set(ettn, { xml, durum: 'teslim' });
    if (this.ariza === 'cevapsiz') throw new Error('Zaman aşımı');
    return { basarili: true };
  }
  async durum(ettn: string) { return this.giden.get(ettn)?.durum; }
  async gelenler(sonra?: string) { return this.gelen.filter(g => !sonra || g.geldi > sonra); }
  async yanit() {}
  // e-İrsaliye, e-SMM, e-MM (ekbelge.ts)
  readonly irsaliyeKullanicilari = new Set<string>();
  readonly ekGiden = new Map<string, { tur: string; xml: string; etiket?: string | undefined; durum: EBelgeDurumu }>();
  async irsaliyeKayitli(vkn: string) { return this.irsaliyeKullanicilari.has(vkn) ? { kayitli: true, etiket: `urn:mail:irsaliyepk@${vkn}` } : { kayitli: false }; }
  async ekBelgeGonder(tur: string, xml: string, ettn: string, etiket?: string) {
    this.gonderimSayisi++;
    if (this.ariza === 'kopuk') throw new Error('Bağlantı kurulamadı');
    if (this.ariza === 'mesgul') return { basarili: false, gecici: true, mesaj: 'Entegratör meşgul' };
    if (this.ekGiden.has(ettn)) return { basarili: false, mukerrer: true, mesaj: 'ETTN zaten gönderildi' };
    this.ekGiden.set(ettn, { tur, xml, etiket, durum: tur === 'e-irsaliye' ? 'teslim' : 'gonderildi' });
    if (this.ariza === 'cevapsiz') throw new Error('Zaman aşımı');
    return { basarili: true };
  }
  async ekBelgeDurumu(_tur: string, ettn: string) { return this.ekGiden.get(ettn)?.durum; }
}

const KART = 'ebelge', GELEN = 'ebelge-gelen';
export const ebelgeOku = (depo: TamDepo, faturaNo: string) => depo.kart<EBelgeKaydi>(KART, faturaNo);
export const ebelgeler = (depo: TamDepo, durum?: EBelgeDurumu) => depo.kartlar<EBelgeKaydi>(KART).filter(b => !durum || b.durum === durum);

/** Kesinleşmiş satış faturası için UBL üretir ve ETTN verir (bir kez). */
/** Belge saati Türkiye saatiyle (UTC+3, yaz saati uygulaması yok); UTC yazılırsa faturada saat 3 saat geri görünür. */
export function turkiyeSaati(an: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(an);
}

export function ebelgeHazirla(depo: TamDepo, faturaNo: string, kim: Kullanici, zaman = new Date()): EBelgeKaydi {
  const var_ = ebelgeOku(depo, faturaNo);
  if (var_) return var_;
  const f = faturaOku(depo, faturaNo);
  if (!f || f.tur !== 'satis' || !f.belgeTuru) throw new DefterHatasi('BULUNAMADI', `Satış faturası yok: ${faturaNo}`);
  if (faturaIptali(depo, faturaNo)) throw new DefterHatasi('IPTAL', `${faturaNo} iptal edilmiş; gönderilemez`);
  const firma = firmaOku(depo);
  if (!firma) throw new DefterHatasi('FIRMA', 'Firma bilgileri girilmeden e-belge üretilemez');
  if (f.belgeTuru === 'e-fatura' && !firma.eFatura) throw new DefterHatasi('FIRMA', 'Firma e-Fatura mükellefi olarak tanımlı değil');
  const alici = cariOku(depo, f.cariKodu)!;
  const ettn = randomUUID();
  const kayit: EBelgeKaydi = { faturaNo, ettn, belgeTuru: f.belgeTuru, durum: 'hazir', xml: ublUret(f, firma, alici, { ettn, saat: turkiyeSaati(zaman), ...(f.senaryo ? { senaryo: f.senaryo } : {}) }), gecmis: [{ zaman: zaman.toISOString(), durum: 'hazir' }] };
  depo.kartYaz(KART, faturaNo, kayit);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'e-belge hazırlandı', ayrinti: `${faturaNo} · ETTN ${ettn}` });
  return kayit;
}

function durumYaz(depo: TamDepo, k: EBelgeKaydi, durum: EBelgeDurumu, zaman: Date, aciklama?: string) {
  const yeni: EBelgeKaydi = { ...k, durum, gecmis: [...k.gecmis, { zaman: zaman.toISOString(), durum, ...(aciklama ? { aciklama } : {}) }] };
  // Eski geçici hata işaretleri yalnız 'hata' durumunda anlamlı; kalırlarsa sonradan gelen kalıcı hata her gece yeniden gönderilir.
  if (durum !== 'hata') { delete yeni.geciciHata; delete yeni.sonrakiDeneme; }
  depo.kartYaz(KART, k.faturaNo, yeni);
  return yeni;
}

/** Geçici hatada bekleme (dakika): 1., 2., 3. ... denemeden sonra. Son adımdan sonra otomatik deneme durur, kullanıcıya bildirilir. */
export const YENIDEN_DENEME_DAKIKA = [1, 5, 30, 120, 720] as const;

function hataYaz(depo: TamDepo, k: EBelgeKaydi, zaman: Date, aciklama: string, gecici: boolean): EBelgeKaydi {
  const deneme = k.deneme ?? 1;
  const bekle = gecici ? YENIDEN_DENEME_DAKIKA[deneme - 1] : undefined;
  const y = durumYaz(depo, k, 'hata', zaman, aciklama);
  const son: EBelgeKaydi = { ...y, geciciHata: gecici };
  if (bekle !== undefined) son.sonrakiDeneme = new Date(zaman.getTime() + bekle * 60_000).toISOString(); else delete son.sonrakiDeneme;
  depo.kartYaz(KART, k.faturaNo, son);
  return son;
}

/**
 * Hazır belgeyi entegratöre gönderir. Gönderilmiş belge tekrar gönderilmez; hatalı ya da belirsiz belge yeniden denenebilir.
 * Belirsiz belgede önce entegratöre sorulur, ancak entegratör bilmiyorsa aynı ETTN ile yeniden gönderilir.
 */
export async function ebelgeGonder(depo: TamDepo, ent: Entegrator, faturaNo: string, kim: Kullanici, zaman = new Date()): Promise<EBelgeKaydi> {
  let k = ebelgeHazirla(depo, faturaNo, kim, zaman);
  if (k.durum === 'gonderiliyor') throw new DefterHatasi('GONDERILIYOR', `${faturaNo} şu anda gönderiliyor; sonucu bekleyin`);
  if (k.durum !== 'hazir' && k.durum !== 'hata' && k.durum !== 'belirsiz') throw new DefterHatasi('GONDERILDI', `${faturaNo} zaten gönderildi (${k.durum})`);
  const oncekiBelirsiz = k.durum === 'belirsiz' || (k.durum === 'hata' && k.gecmis.some(g => g.durum === 'belirsiz'));
  // Kilit: await'ten önce, eşzamanlı ikinci çağrı GONDERILIYOR görür.
  k = { ...durumYaz(depo, k, 'gonderiliyor', zaman), deneme: (k.deneme ?? 0) + 1 };
  depo.kartYaz(KART, faturaNo, k);
  try {
    if (oncekiBelirsiz) {
      const d = await ent.durum(k.ettn);
      if (d) return durumYaz(depo, k, d, zaman, 'Önceki gönderim entegratöre ulaşmış; yeniden gönderilmedi');
    }
    // Belge hazırlandıktan sonra fatura iptal edildiyse yeni gönderim yapılmaz (belirsizse önce yukarıda entegratöre soruldu).
    if (faturaIptali(depo, faturaNo)) {
      durumYaz(depo, k, 'iptal', zaman, 'Fatura iptal edildi; e-belge gönderilmedi');
      throw new DefterHatasi('IPTAL', `${faturaNo} iptal edilmiş; gönderilemez`);
    }
    const f = faturaOku(depo, faturaNo)!;
    if (f.belgeTuru === 'e-fatura' && f.cariVergiNo) {
      const ku = await ent.kayitliKullanici(f.cariVergiNo);
      if (!ku.kayitli) return hataYaz(depo, k, zaman, 'Alıcı e-Fatura kayıtlı kullanıcısı değil; cari kartı e-Arşiv olarak düzeltilip yeni fatura kesilmeli', false);
    }
    // e-Fatura kullanıcısına e-Arşiv kesilirse fatura düzenlenmemiş sayılır ve iki tarafa özel usulsüzlük cezası doğar (VUK 353/1).
    // Alıcı faturayı kestikten sonra e-Fatura'ya geçmiş olabilir: göndermeden hemen önce yeniden sorulur (hizmet: ebelge.tur-kontrolu).
    if (f.belgeTuru === 'e-arsiv' && f.cariVergiNo) {
      let kayitli = false;
      try { kayitli = (await ent.kayitliKullanici(f.cariVergiNo)).kayitli; } catch { /* sorgu yapılamazsa gönderim cari kartındaki bilgiyle sürer */ }
      if (kayitli) {
        const c = cariOku(depo, f.cariKodu);
        if (c && !c.eFatura) depo.kartYaz('cari', c.kod, { ...c, eFatura: true });
        return hataYaz(depo, k, zaman, 'Alıcı artık e-Fatura kayıtlı kullanıcısı: e-Arşiv gönderilmedi (gönderilseydi fatura düzenlenmemiş sayılır, iki tarafa ceza). Cari kartı e-Fatura olarak güncellendi; bu faturayı iptal edip yeniden kesin.', false);
      }
    }
    let r;
    try { r = await ent.gonder(k.xml, k.ettn, k.belgeTuru); }
    catch (e) { return durumYaz(depo, k, 'belirsiz', zaman, `Gönderim sonucu alınamadı (${(e as Error).message}); yeniden denemeden önce entegratöre sorulacak`); }
    if (r.basarili) return durumYaz(depo, k, 'gonderildi', zaman, r.mesaj);
    if (r.mukerrer) {
      const d = await ent.durum(k.ettn);
      return durumYaz(depo, k, d ?? 'gonderildi', zaman, 'Entegratör bu ETTN\'yi zaten almış');
    }
    return hataYaz(depo, k, zaman, r.mesaj ?? 'Entegratör belgeyi kabul etmedi', !!r.gecici);
  } catch (e) {
    // Sorgu sırasında bağlantı koptu: gönderim yapılıp yapılmadığı bilinmiyor.
    if (ebelgeOku(depo, faturaNo)?.durum === 'gonderiliyor') durumYaz(depo, k, 'belirsiz', zaman, `Bağlantı hatası: ${(e as Error).message}`);
    throw e;
  }
}

/**
 * Otomatik yeniden deneme: belirsiz belgeler ve zamanı gelmiş geçici hatalar. Program açıkken periyodik çalışır.
 * Program gönderim sırasında kapandıysa "gonderiliyor" kalan belge belirsiz sayılır (açılışta çağrılır).
 */
export async function yenidenDene(depo: TamDepo, ent: Entegrator, kim: Kullanici, zaman = new Date(), takiliSureMs?: number): Promise<{ denenen: number; basarili: number }> {
  let denenen = 0, basarili = 0;
  // takiliSureMs verilirse (zamanlanmış iş) yalnız o süredir "gönderiliyor"da kalanlar belirsiz sayılır; o an süren gönderime dokunulmaz.
  for (const b of ebelgeler(depo, 'gonderiliyor').filter(x => takiliSureMs === undefined || zaman.getTime() - Date.parse(x.gecmis.at(-1)?.zaman ?? '1970-01-01') >= takiliSureMs))
    durumYaz(depo, b, 'belirsiz', zaman, 'Program gönderim sırasında kapandı');
  const adaylar = [...ebelgeler(depo, 'belirsiz'), ...ebelgeler(depo, 'hata').filter(b => b.geciciHata && b.sonrakiDeneme && b.sonrakiDeneme <= zaman.toISOString())];
  for (const b of adaylar) {
    denenen++;
    try { const s = await ebelgeGonder(depo, ent, b.faturaNo, kim, zaman); if (s.durum !== 'hata' && s.durum !== 'belirsiz') basarili++; }
    catch { /* belge belirsiz kalır, bir sonraki turda yeniden sorulur */ }
  }
  return { denenen, basarili };
}

/** Gönderilmiş belgelerin durumunu entegratörden günceller. */
export async function durumlariGuncelle(depo: TamDepo, ent: Entegrator, zaman = new Date()): Promise<number> {
  let n = 0;
  for (const k of ebelgeler(depo).filter(b => b.durum === 'gonderildi' || b.durum === 'teslim')) {
    const d = await ent.durum(k.ettn);
    if (d && d !== k.durum) { durumYaz(depo, k, d, zaman); n++; }
  }
  return n;
}

/**
 * Gelen e-Faturaları çeker ve okur; tekrar gelen ETTN atlanır. Kayıt belge kuyruğu modülünce yapılır.
 * `sonra` verilirse yalnız o andan sonra gelenler istenir (gece işleri son başarılı çekimi verir).
 */
/**
 * Gelen faturaları çeker. Okunamayan XML kaybolmaz: kartı ve XML'i saklanır, belge kuyruğuna "okunamadı" olarak düşer.
 * XML'i indirilemeyen belge `indirilemeyen`de döner (kart yazılmaz; sonraki çekimde yeniden istenir).
 * `kuyruga`: verilirse her yeni belge, gelen kartıyla aynı işlemde kuyruğa eklenir (yarıda kesilirse ikisi de yazılmaz).
 */
export async function gelenleriCek(depo: TamDepo, ent: Entegrator, sonra?: string, kuyruga?: (g: { ettn: string; xml: string; okunan?: OkunanFatura }) => void): Promise<{ yeni: OkunanFatura[]; hatali: { ettn: string; hata: string }[]; xmller: { ettn: string; xml: string }[]; indirilemeyen: { ettn: string; geldi: string; hata: string }[] }> {
  const yeni: OkunanFatura[] = [], hatali: { ettn: string; hata: string }[] = [], xmller: { ettn: string; xml: string }[] = [];
  const indirilemeyen: { ettn: string; geldi: string; hata: string }[] = [];
  for (const g of await ent.gelenler(sonra)) {
    if (depo.kart(GELEN, g.ettn)) continue;
    if (g.hata !== undefined) { indirilemeyen.push({ ettn: g.ettn, geldi: g.geldi, hata: g.hata }); continue; }
    let o: OkunanFatura | undefined, hata: string | undefined;
    try { o = ublCoz(g.xml); } catch (e) { hata = (e as Error).message; }
    depo.islemde(() => {
      depo.kartYaz(GELEN, g.ettn, { ettn: g.ettn, geldi: g.geldi, xml: g.xml, ...(o ? { okunan: o } : { hata }) });
      kuyruga?.({ ettn: g.ettn, xml: g.xml, ...(o ? { okunan: o } : {}) });
    });
    if (o) { yeni.push(o); xmller.push({ ettn: g.ettn, xml: g.xml }); } else hatali.push({ ettn: g.ettn, hata: hata! });
  }
  return { yeni, hatali, xmller, indirilemeyen };
}

/** Ticari faturaya kabul/red yanıtı (süre TICARI_FATURA_YANIT tablosundan: 8 gün, TTK 21/2). */
export async function ticariYanit(depo: TamDepo, ent: Entegrator, ettn: string, kabul: boolean, gerekce: string | undefined, kim: Kullanici, zaman = new Date(), sureGun?: number) {
  const g = depo.kart<{ ettn: string; geldi: string; okunan?: OkunanFatura; yanit?: string }>(GELEN, ettn);
  if (g?.yanit) throw new DefterHatasi('YANITLANDI', `Bu faturaya zaten yanıt verildi (${g.yanit})`);
  sureGun ??= TICARI_FATURA_YANIT.gecerli(g ? g.geldi.slice(0, 10) : zaman.toISOString().slice(0, 10)).deger.gun;
  if (!g) throw new DefterHatasi('BULUNAMADI', `Gelen belge yok: ${ettn}`);
  if (!g.okunan) throw new DefterHatasi('OKUNAMADI', 'Belgenin XML\'i okunamadı; yanıtı entegratörün ekranından verin');
  if (g.okunan.senaryo !== 'TICARIFATURA') throw new DefterHatasi('SENARYO', 'Yalnız ticari faturaya kabul/red yanıtı verilir');
  if (!kabul && !gerekce?.trim()) throw new DefterHatasi('GEREKCE', 'Red için gerekçe zorunlu');
  const gecen = (zaman.getTime() - Date.parse(g.geldi)) / 86_400_000;
  if (gecen > sureGun) throw new DefterHatasi('SURE', `${sureGun} günlük yanıt süresi geçti; fatura kabul edilmiş sayılır`);
  await ent.yanit(ettn, kabul, gerekce);
  depo.kartYaz(GELEN, ettn, { ...g, yanit: kabul ? 'kabul' : 'red' });
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: kabul ? 'e-fatura kabul' : 'e-fatura red', ayrinti: `${g.okunan.no} · ${gerekce ?? ''}` });
}
