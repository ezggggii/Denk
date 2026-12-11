import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { baglantilar } from '../genel/baglanti.ts';
import { CALISAN_ANAHTARI, CALISAN_KARTI, CALISAN_SERILERI, CALISAN_SIR_AMACI, CALISAN_WEB_AMACI, type CalisanAyari, type CalisanDurumu, type CalisanSirri, type WebDurumu, type WebHesapIslemi } from './calisan.ts';
import { WEB_YURURLUK, YURURLUKTE_DEGIL } from '../web/yururluk.ts';
import { GOREVLER, type GorevKodu } from './gorevler.ts';
import { parmakIziAcik, sirSarAcik } from './sifre.ts';
import type { BulutYoneticisi, SirKasasi } from './yonetici.ts';

/**
 * Masaüstünde bulut çalışanının yönetimi (hizmet: ayar.bulut-calisan): "Bilgisayarım kapalıyken de çalışsın" açma ve
 * kapatma, entegratör anahtarını çalışana mühürleyerek verme, çalışanın durumunu sorma ve masaüstünün zamanlanmış
 * işlerinde "bu iş bulutta yapılıyor, atla" kararı.
 *
 * Çalışanla konuşma jetonu bu bilgisayarın kasasında durur (yalnız sahibin bilgisayarı yönetir). Hangi işlerin bulutta
 * yapıldığı eşitlenen `bulut-calisan` kartındadır; müşavir de görür, sır içermez.
 */
const JETON = 'bulut-calisan-baglanti';
const DURUM_ONBELLEK_MS = 10 * 60_000;

export interface CalisanBaglantiSecenegi {
  depo: () => TamDepo | undefined;
  bulut: BulutYoneticisi;
  kasa: SirKasasi;
  /** Bulut çalışanının adresi (https); verilmezse özellik kapalı */
  adres?: string;
  fetch?: typeof fetch;
  saat?: () => Date;
  /** Web ve mobil yürürlükte mi (varsayılan src/web/yururluk.ts); testler seçenekle verir */
  webYururlukte?: boolean;
}

export class BulutCalisaniBaglantisi {
  private readonly s: CalisanBaglantiSecenegi;
  private onbellek: { zaman: number; durum?: CalisanDurumu; hata?: string } | undefined;
  constructor(s: CalisanBaglantiSecenegi) { this.s = s; }

  private get simdi() { return (this.s.saat ?? (() => new Date()))(); }
  private get f() { return this.s.fetch ?? fetch; }
  private depo(): TamDepo { const d = this.s.depo(); if (!d) throw new DefterHatasi('KILITLI', 'Veritabanı kilitli'); return d; }
  ayar(): CalisanAyari | undefined { const d = this.s.depo(); return d?.kart<CalisanAyari>(CALISAN_KARTI, CALISAN_ANAHTARI); }
  get kullanilabilir() { return !!this.s.adres; }

  private async istek<T>(yontem: string, yol: string, govde?: unknown, jeton?: string, adres = this.s.adres): Promise<T> {
    if (!adres) throw new DefterHatasi('BULUT', 'Bu kurulumda bulut çalışanı adresi yok');
    let r: Response;
    try {
      r = await this.f(`${adres.replace(/\/+$/, '')}${yol}`, {
        method: yontem, signal: AbortSignal.timeout(60_000),
        headers: { 'content-type': 'application/json', ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
        ...(govde === undefined ? {} : { body: JSON.stringify(govde) }),
      });
    } catch (e) { throw new DefterHatasi('BULUT', `Bulut çalışanına ulaşılamadı: ${(e as Error).message}`); }
    const v = await r.json().catch(() => ({})) as T & { hata?: string };
    if (!r.ok) throw new DefterHatasi('BULUT', `Bulut çalışanı: ${v.hata ?? r.status}`);
    return v;
  }
  private async baglanti(): Promise<{ adres: string; jeton: string; acikAnahtar: string } | undefined> {
    const s = await this.s.kasa.oku(JETON);
    return s ? JSON.parse(s) : undefined;
  }

  /**
   * "Bilgisayarım kapalıyken de çalışsın"ı açar. Bulut eşitlemesi açık olmalı ve bu bilgisayar işletme sahibinin olmalı.
   * `gorevler` verilmezse bulutta yapılabilen bütün işler.
   */
  async ac(kim: Kullanici, gorevler: readonly GorevKodu[] = GOREVLER.map(g => g.kod)): Promise<CalisanAyari> {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Bulut çalışanını işletme sahibi açar');
    const b = this.s.bulut.durum();
    if (!b.bagli || b.rol !== 'sahip' || !b.adres) throw new DefterHatasi('BULUT', 'Önce Ayarlar > Bulut\'tan eşitlemeyi açın; bulut çalışanı defteri eşitlemeyle alır');
    if (this.ayar()?.etkin) throw new DefterHatasi('BULUT', 'Bulut çalışanı zaten açık');
    const bilinen = new Set(GOREVLER.map(g => g.kod));
    const isler = [...new Set(gorevler)].filter(k => bilinen.has(k));
    if (!isler.length) throw new DefterHatasi('GIRDI', 'En az bir iş seçin');
    // Çalışan anlık görüntüden başlar: önce güncel veri buluta gitsin.
    await this.s.bulut.esitle();
    const davet = await this.s.bulut.davetOlustur('calisan', kim);
    const r = await this.istek<{ cihazId: string; acikAnahtar: string; parmakIzi: string; jeton: string }>('POST', '/v1/calisan/katil', { adres: b.adres, kod: davet.kod });
    // İki ayrı kanaldan gelen açık anahtar aynı olmalı: eşitleme sunucusu araya kendi anahtarını koyamaz.
    const c = (await this.s.bulut.cihazlar()).find(x => x.id === r.cihazId && !x.iptal);
    if (!c || c.acikAnahtar !== r.acikAnahtar || c.rol !== 'calisan') {
      await this.istek('POST', '/v1/calisan/birak', {}, r.jeton).catch(() => undefined);
      if (c) await this.s.bulut.cihazKaldir(c.id, kim).catch(() => undefined);
      throw new DefterHatasi('BULUT', 'Bulut çalışanının anahtarı eşitleme sunucusundaki kayıtla uyuşmuyor; güvenlik için açılmadı');
    }
    if (!(await this.s.kasa.yaz(JETON, JSON.stringify({ adres: this.s.adres, jeton: r.jeton, acikAnahtar: r.acikAnahtar })))) {
      await this.istek('POST', '/v1/calisan/birak', {}, r.jeton).catch(() => undefined);
      await this.s.bulut.cihazKaldir(r.cihazId, kim).catch(() => undefined);
      throw new DefterHatasi('KASA', 'Bilgisayarın kasasına yazılamadı; bulut çalışanı açılmadı');
    }
    await this.s.bulut.anahtarVer(r.cihazId, parmakIziAcik(r.acikAnahtar), kim);
    await this.sirGonder();
    const depo = this.depo();
    const ayar: CalisanAyari = { etkin: true, cihazId: r.cihazId, adres: this.s.adres!, gorevler: isler, acan: kim.ad, zaman: this.simdi.toISOString(), seriler: this.ayar()?.seriler ?? { ...CALISAN_SERILERI } };
    depo.kartYaz(CALISAN_KARTI, CALISAN_ANAHTARI, ayar);
    depo.denetimEkle({ zaman: ayar.zaman, kim: `${kim.ad} (${kim.rol})`, islem: 'bulut çalışanı açıldı', ayrinti: `${isler.join(', ')} · parmak izi ${r.parmakIzi}` });
    this.onbellek = undefined;
    this.s.bulut.degisti();
    return ayar;
  }

  /** Hangi işlerin bulutta yapılacağını değiştirir (çalışan açıkken). */
  isleriDegistir(gorevler: readonly GorevKodu[], kim: Kullanici): CalisanAyari {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Bulut çalışanını işletme sahibi yönetir');
    const a = this.ayar();
    if (!a?.etkin) throw new DefterHatasi('BULUT', 'Bulut çalışanı açık değil');
    const bilinen = new Set(GOREVLER.map(g => g.kod));
    const yeni: CalisanAyari = { ...a, gorevler: [...new Set(gorevler)].filter(k => bilinen.has(k)), zaman: this.simdi.toISOString() };
    const depo = this.depo();
    depo.kartYaz(CALISAN_KARTI, CALISAN_ANAHTARI, yeni);
    depo.denetimEkle({ zaman: yeni.zaman, kim: `${kim.ad} (${kim.rol})`, islem: 'bulut çalışanı işleri', ayrinti: yeni.gorevler.join(', ') || 'hiçbiri' });
    this.s.bulut.degisti();
    return yeni;
  }

  /**
   * Entegratör bağlantısını ve API anahtarını çalışana mühürleyerek gönderir (açılışta ve bağlantı değişince). Bağlantı
   * yoksa ya da kapalıysa boş sır gider: çalışan e-Belge işlerini atlar.
   */
  async sirGonder(): Promise<void> {
    const k = await this.baglanti();
    if (!k) return;
    const depo = this.depo();
    const b = baglantilar(depo).find(x => x.tur === 'entegrator' && x.acik);
    const sir: CalisanSirri = b ? { baglanti: { tur: b.tur, acik: b.acik, ayarlar: b.ayarlar }, ...(b.gizliAnahtar ? { anahtar: (await this.s.kasa.oku(b.gizliAnahtar)) ?? '' } : {}) } : {};
    const muhurlu = sirSarAcik(Buffer.from(JSON.stringify(sir)), k.acikAnahtar, CALISAN_SIR_AMACI).toString('base64');
    await this.istek('PUT', '/v1/calisan/sir', { muhurlu }, k.jeton, k.adres);
    this.onbellek = undefined;
  }

  /** Kapatır: çalışan kopyasını siler, cihaz erişimi kaldırılır ve yeni firma anahtarına geçilir. */
  async kapat(kim: Kullanici): Promise<void> {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Bulut çalışanını işletme sahibi kapatır');
    const a = this.ayar();
    if (!a?.etkin) throw new DefterHatasi('BULUT', 'Bulut çalışanı açık değil');
    const k = await this.baglanti();
    if (k) await this.istek('POST', '/v1/calisan/birak', {}, k.jeton, k.adres).catch(() => undefined); // ulaşılamasa da erişim aşağıda kesilir
    await this.s.bulut.cihazKaldir(a.cihazId, kim);
    await this.s.kasa.yaz(JETON, '');
    const depo = this.depo();
    const zaman = this.simdi.toISOString();
    depo.kartYaz(CALISAN_KARTI, CALISAN_ANAHTARI, { ...a, etkin: false, zaman });
    depo.denetimEkle({ zaman, kim: `${kim.ad} (${kim.rol})`, islem: 'bulut çalışanı kapatıldı', ayrinti: `cihaz ${a.cihazId}` });
    this.onbellek = undefined;
    this.s.bulut.degisti();
  }

  /** Ekran için: ayar ve (sahibin bilgisayarında) çalışanın canlı durumu. */
  async durum(): Promise<{ kullanilabilir: boolean; ayar?: CalisanAyari; calisan?: CalisanDurumu; hata?: string; gorevler: typeof GOREVLER }> {
    const ayar = this.ayar();
    const o = ayar?.etkin ? await this.canli(true) : undefined;
    return { kullanilabilir: this.kullanilabilir, gorevler: GOREVLER, ...(ayar ? { ayar } : {}), ...(o?.durum ? { calisan: o.durum } : {}), ...(o?.hata ? { hata: o.hata } : {}) };
  }

  private async canli(taze = false) {
    if (!taze && this.onbellek && this.simdi.getTime() - this.onbellek.zaman < DURUM_ONBELLEK_MS) return this.onbellek;
    const k = await this.baglanti();
    if (!k) return (this.onbellek = { zaman: this.simdi.getTime(), hata: 'Bu bilgisayar bulut çalışanını yönetmiyor' });
    try { this.onbellek = { zaman: this.simdi.getTime(), durum: await this.istek<CalisanDurumu>('GET', '/v1/calisan/durum', undefined, k.jeton, k.adres) }; }
    catch (e) { this.onbellek = { zaman: this.simdi.getTime(), hata: (e as Error).message }; }
    return this.onbellek;
  }

  /**
   * Masaüstündeki zamanlanmış iş bu kodu atlasın mı: iş bulut çalışanına verilmiş ve çalışan şu an ayakta, eşitlemesi
   * hazır (e-Belge işlerinde entegratör sırrı da elinde) ise evet. Çalışana ulaşılamazsa masaüstü işi kendisi yapar (yedek).
   */
  async bulutta(kod: GorevKodu): Promise<boolean> {
    const a = this.ayar();
    if (!a?.etkin || !a.gorevler.includes(kod)) return false;
    // Çalışanı bu bilgisayar yönetmiyorsa (ikinci bilgisayar) kart esas alınır; yedek görevi sahibin bilgisayarındadır.
    if (!(await this.baglanti())) return true;
    const o = await this.canli();
    const d = o.durum;
    if (!d || d.bulut.durum !== 'hazir' || !d.isler.includes(kod)) return false;
    if ((kod === 'ebelge-gece' || kod === 'ebelge-yeniden') && !d.sirVar) return false;
    return true;
  }

  // ── Web ve mobil erişim (hizmet: ayar.web-mobil) ──
  // Web ve mobil uygulama bulut çalışanındaki firma kopyası üzerinde çalışır; bu yüzden önce "bilgisayarım kapalıyken de
  // çalışsın" açık olmalı. Hesaplar ve parolalar bu bilgisayardan çalışana mühürlenip gider; eşitleme sunucusu görmez.

  private async webBaglanti(kim: Kullanici) {
    if (kim.rol !== 'sahip') throw new DefterHatasi('YETKI', 'Web ve mobil erişimi işletme sahibi yönetir');
    if (!this.ayar()?.etkin) throw new DefterHatasi('BULUT', 'Önce "bilgisayarım kapalıyken de çalışsın"ı açın; web ve mobil uygulama o sunucudaki kopyayla çalışır');
    const k = await this.baglanti();
    if (!k) throw new DefterHatasi('BULUT', 'Web ve mobil erişimi bulut çalışanını açan bilgisayardan yönetilir');
    return k;
  }

  get webYururlukte() { return this.s.webYururlukte ?? WEB_YURURLUK.yururlukte; }

  async webDurum(kim: Kullanici): Promise<WebDurumu & { yururlukte: boolean }> {
    const k = await this.webBaglanti(kim);
    return { yururlukte: this.webYururlukte, ...(await this.istek<WebDurumu>('GET', '/v1/calisan/web', undefined, k.jeton, k.adres)) };
  }

  /** Açar ve firma kodunu döndürür. Kullanıcı "yürürlüğe geçir" diyene kadar açılmaz (src/web/yururluk.ts). */
  async webAc(kim: Kullanici): Promise<WebDurumu> {
    if (!this.webYururlukte) throw new DefterHatasi('YURURLUK', YURURLUKTE_DEGIL);
    const k = await this.webBaglanti(kim);
    const d = await this.istek<WebDurumu>('POST', '/v1/calisan/web/ac', {}, k.jeton, k.adres);
    this.depo().denetimEkle({ zaman: this.simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'web ve mobil erişim açıldı', ayrinti: `firma kodu ${d.kod}` });
    return d;
  }

  async webKapat(kim: Kullanici): Promise<WebDurumu> {
    const k = await this.webBaglanti(kim);
    const d = await this.istek<WebDurumu>('POST', '/v1/calisan/web/kapat', {}, k.jeton, k.adres);
    this.depo().denetimEkle({ zaman: this.simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'web ve mobil erişim kapatıldı', ayrinti: '' });
    return d;
  }

  /** Web hesabı ekler ya da rolünü/etkinliğini değiştirir. İşlem (parola dahil) çalışanın anahtarıyla mühürlenir. */
  async webHesap(islem: WebHesapIslemi, kim: Kullanici) {
    const k = await this.webBaglanti(kim);
    const muhurlu = sirSarAcik(Buffer.from(JSON.stringify(islem)), k.acikAnahtar, CALISAN_WEB_AMACI).toString('base64');
    const h = await this.istek<{ id: string; ad: string; rol: string; aktif: boolean }>('PUT', '/v1/calisan/web/hesap', { muhurlu }, k.jeton, k.adres);
    this.depo().denetimEkle({ zaman: this.simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: islem.islem === 'ekle' ? 'web hesabı eklendi' : 'web hesabı güncellendi', ayrinti: `${h.id} · ${h.ad} · ${h.rol} · ${h.aktif ? 'etkin' : 'pasif'}` });
    return h;
  }
}
