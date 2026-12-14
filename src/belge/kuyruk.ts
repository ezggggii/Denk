import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { aktarilanFaturaVar } from '../gecis/gecis.ts';
import { anaHesap } from '../cekirdek/hesapPlani.ts';
import { VUK_TUTARLARI, kdvOraniGecerliMi } from '../cekirdek/kurallar.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariAc, cariBul } from '../kartlar/cari.ts';
import { vergiKimligi } from '../kartlar/kimlik.ts';
import { alisFaturasiKaydet, faturaOku } from './fatura.ts';
import { ublCoz, karekodCoz, ublOku } from '../ebelge/ubl.ts';
import { merkezOku, satirEtiketle } from '../rapor/masrafMerkezi.ts';
import { firmaKartlari, poslar } from '../banka/krediKarti.ts';

/**
 * Belge kuyruğu (hizmetler: belge.yukle, belge.kanallar, belge.onay, belge.durum, belge.cop).
 *
 * Her kanaldan (yükleme, e-posta, WhatsApp, klasör, QR, gelen e-Fatura) gelen belge aynı kuyruğa düşer:
 * geldi → okundu / okunamadı → onaylandı (fiş yazıldı) | mükerrer | çöpte.
 * - Önce yapılandırılmış veri okunur (UBL XML, karekod JSON); yoksa görüntü okuma (yapay zekâ) sonucu dışarıdan verilir.
 * - Asistan kaydı kesinleştiremez; onay bir kişi ya da mali müşavirin belirlediği otomatik onay limiti içinde "sistem" verir.
 * - Aynı VKN + belge no ikinci kez gelirse mükerrer işaretlenir, kayda alınmaz.
 * - Kullanıcı bir satıcının belgesini hangi gider hesabına onayladıysa sonraki belgelerde o hesap önerilir (öğrenme).
 * - Yalnız taslak silinir; silinen taslak çöp kutusuna gider, süresi (varsayılan 30 gün) dolunca temizlenir. Kesin kayıt çöpe gitmez.
 * - Okunan KDV oranı geçerli oranlardan biri değilse belge onaylanamaz; düzeltilmesi istenir.
 * - Doğrudan gider sınırını aşan demirbaş niteliğindeki alım gider yazılmadan önce uyarılır (VUK 313).
 */
export type Kanal = 'yukleme' | 'eposta' | 'whatsapp' | 'klasor' | 'qr' | 'e-fatura' | 'mobil' | 'api';
export type BelgeTuru = 'alis-faturasi' | 'perakende-fis' | 'z-raporu' | 'dekont' | 'diger';
export type KuyrukDurumu = 'okundu' | 'okunamadi' | 'mukerrer' | 'onaylandi' | 'silindi';

export interface KdvGrubu { oran: bigint; matrah: Kurus; kdv: Kurus }
export interface OkunanBelge {
  tur: BelgeTuru;
  vkn?: string; unvan?: string; no?: string; tarih?: string; ettn?: string;
  kdvGruplari: KdvGrubu[];
  toplam: Kurus;
  /** Alan bazında güven (0-100); okuyucu verir. Yapılandırılmış veride 100. */
  guven: number;
  tevkifat?: Kurus;
  /** TRY dışındaki belge para birimi; kuyruktan onaylanmaz (kur/döviz kaydı alış faturası ekranında). */
  paraBirimi?: string;
  /** İade gibi olağan alış dışındaki fatura tipi; kuyruktan onaylanmaz. */
  faturaTipi?: string;
  /** Perakende fişte ödeme şekli (fişteki NAKİT / KREDİ KARTI satırından) */
  odeme?: 'nakit' | 'kart';
  /** Z raporunda tahsilat dağılımı (raporun NAKİT ve KREDİ KARTI satırlarından); kartlı kısım POS alacağına yazılır */
  zOdeme?: { nakit?: Kurus; kart?: Kurus };
}

/** Kuyruktan doğrudan kaydı engelleyen belge özellikleri (onay reddi ve uyarı için ortak). */
function kuyruktanKaydedilemez(o: OkunanBelge): { kod: string; mesaj: string } | undefined {
  if (o.tevkifat) return { kod: 'TEVKIFAT', mesaj: 'Tevkifatlı belge kuyruktan onaylanamaz; tevkifat türü seçilerek alış faturası olarak girin' };
  if (o.paraBirimi && !TL.has(o.paraBirimi.toUpperCase())) return { kod: 'DOVIZ', mesaj: `${o.paraBirimi} cinsinden belge kuyruktan onaylanamaz; kur girilerek alış faturası olarak girin` };
  if (o.faturaTipi && /IADE/i.test(o.faturaTipi)) return { kod: 'IADE', mesaj: 'İade faturası alış olarak kaydedilemez; iade kaydını yevmiye fişiyle elle girin' };
  return undefined;
}
const TL = new Set(['TRY', 'TL']);

export interface KuyrukBelgesi {
  id: string; kanal: Kanal; geldi: string; dosyaAdi: string; gonderen?: string;
  durum: KuyrukDurumu; okunan?: OkunanBelge; hata?: string;
  oneri?: Oneri;
  mukerrerOlan?: string; yevmiyeNo?: number; onaylayan?: string; silindi?: string; uyarilar: string[];
}

const KART = 'kuyruk', OGRENME = 'kuyruk-ogrenme', AYAR = 'otomatik-onay';
export const kuyrukOku = (depo: TamDepo, id: string) => depo.kart<KuyrukBelgesi>(KART, id);
export const kuyruk = (depo: TamDepo, durum?: KuyrukDurumu) => depo.kartlar<KuyrukBelgesi>(KART).filter(b => !durum || b.durum === durum);

/** XML (UBL) ya da karekod JSON'unu okur; tanımazsa undefined döner (görüntü okumaya bırakılır). */
export function yapilandirilmisOku(icerik: string): OkunanBelge | undefined {
  const s = icerik.trim();
  if (s.startsWith('<')) {
    const o = ublCoz(s);
    const g = new Map<bigint, KdvGrubu>();
    for (const k of o.kalemler) { const x = g.get(k.kdvOrani) ?? { oran: k.kdvOrani, matrah: 0n, kdv: 0n }; x.matrah += k.matrah; x.kdv += k.kdv; g.set(k.kdvOrani, x); }
    return { tur: 'alis-faturasi', vkn: o.satici.vkn, unvan: o.satici.unvan, no: o.no, tarih: o.tarih, ettn: o.ettn, kdvGruplari: [...g.values()], toplam: o.toplam.odenecek, guven: o.uyarilar.length ? 70 : 100, ...(o.toplam.tevkifat ? { tevkifat: o.toplam.tevkifat } : {}),
      ...(o.paraBirimi && !TL.has(o.paraBirimi.toUpperCase()) ? { paraBirimi: o.paraBirimi } : {}), ...(/IADE/i.test(o.tip) ? { faturaTipi: o.tip } : {}) };
  }
  if (s.startsWith('{')) {
    const q = karekodCoz(s);
    // karekodCoz oran bazında matrahı, para birimini ve tipi vermez; ham JSON'dan okunur (karekodCoz JSON'u doğruladı).
    const j = JSON.parse(s) as Record<string, unknown>;
    const matrahlar = new Map<bigint, Kurus>();
    for (const [k, v] of Object.entries(j)) { const m = /^kdvmatrah\((\d+(?:[.,]\d+)?)\)$/.exec(k); if (m) matrahlar.set(BigInt(Math.round(Number(m[1]!.replace(',', '.')))), ublOku(String(v))); }
    const turetilen = new Set<bigint>();
    const kdvGruplari: KdvGrubu[] = [...q.kdvler.entries()].map(([oran, kdv]) => {
      const mq = matrahlar.get(oran);
      if (mq === undefined) turetilen.add(oran);
      return { oran, kdv, matrah: mq ?? (oran ? (kdv * 100n) / oran : 0n) };
    });
    for (const [oran, matrah] of matrahlar) if (!q.kdvler.has(oran)) kdvGruplari.push({ oran, matrah, kdv: 0n });
    // kdvmatrah(X) yoksa bölüştürme KDV'den yapılır; kalan kuruş KDV'den türetilen ilk gruba (karekodun verdiği matrah değişmez).
    const fark = q.matrah - kdvGruplari.reduce((a, x) => a + x.matrah, 0n);
    const hedef = kdvGruplari.find(x => turetilen.has(x.oran));
    if (hedef) hedef.matrah += fark; else if (!kdvGruplari.length) kdvGruplari.push({ oran: 0n, matrah: q.matrah, kdv: 0n });
    const pb = typeof j.parabirimi === 'string' ? j.parabirimi.trim() : '', tip = typeof j.tip === 'string' ? j.tip.trim() : '';
    return { tur: 'alis-faturasi', vkn: q.vkn, no: q.no, tarih: q.tarih, ...(q.ettn ? { ettn: q.ettn } : {}), kdvGruplari, toplam: q.odenecek, guven: 95,
      ...(pb && !TL.has(pb.toUpperCase()) ? { paraBirimi: pb } : {}), ...(/IADE/i.test(tip) ? { faturaTipi: tip } : {}) };
  }
  return undefined;
}

/** `yalnizOnayli`: onay anında yalnız kaydedilmiş belgelere bakılır (bekleyen kopya ilkini kilitlemesin). */
function mukerrerMi(depo: TamDepo, o: OkunanBelge, haric?: string, yalnizOnayli = false): string | undefined {
  if (!o.vkn || !o.no) return undefined;
  // Fatura numarası büyük/küçük harf ve boşluk farkıyla aynı sayılır (alış faturası kaydı da büyük harfe çevirir).
  const no = o.no.trim().toUpperCase();
  const d = kuyruk(depo).find(b => b.id !== haric && b.durum !== 'silindi' && b.durum !== 'mukerrer' && (!yalnizOnayli || b.durum === 'onaylandi') && b.okunan?.vkn === o.vkn && b.okunan?.no?.trim().toUpperCase() === no);
  if (d) return d.id;
  if (faturaOku(depo, `alis:${o.vkn}:${no}`)) return `alis:${o.vkn}:${no}`;
  // Başka programdan geçişte aktarılan geçmiş fatura (genel.gecis): kaydı eski programda yapıldı, tekrar onaya düşmez.
  if (aktarilanFaturaVar(depo, o.vkn, no)) return `gecis:${o.vkn}:${no}`;
  return undefined;
}

/** Satıcı başına öğrenilen seçimler: gider hesabı, masraf merkezi, kartla ödenen fişin karşı hesabı. */
interface Ogrenme { hesap: string; adet: number; merkez?: string; kartHesabi?: string }
export interface Oneri { giderHesabi: string; neden: string; merkez?: string; karsiHesap?: string }

function oneriBul(depo: TamDepo, o: OkunanBelge): Oneri {
  const og = o.vkn ? depo.kart<Ogrenme>(OGRENME, o.vkn) : undefined;
  // Fişte nakit ödeme kasadan; kartla ödemede kartın bağlı olduğu hesap satıcıdan öğrenilmiş olmalı.
  // Tek firma kartı tanımlıysa kartla ödenen fiş ona yazılır.
  const kartlar = o.odeme === 'kart' ? firmaKartlari(depo) : [];
  const karsi = o.tur === 'perakende-fis' ? (o.odeme === 'kart' ? og?.kartHesabi ?? (kartlar.length === 1 ? kartlar[0]!.hesap : undefined) : '100') : undefined;
  const m = og?.merkez ? merkezOku(depo, og.merkez) : undefined;
  const ek = { ...(m && !m.pasif ? { merkez: m.kod } : {}), ...(karsi ? { karsiHesap: karsi } : {}) };
  if (og) return { giderHesabi: og.hesap, neden: `Bu satıcının önceki ${og.adet} belgesi ${og.hesap} hesabına onaylandı`, ...ek };
  if (o.tur === 'z-raporu') return { giderHesabi: '600', neden: 'Z raporu satış hasılatıdır' };
  return { giderHesabi: '770', neden: 'Varsayılan genel yönetim gideri; hesap seçin', ...ek };
}

export interface BelgeGirdisi { kanal: Kanal; dosyaAdi: string; icerik?: string; gonderen?: string; /** Görüntü okuyucunun (yapay zekâ) sonucu */ okunan?: OkunanBelge }

/** Belgeyi kuyruğa alır, okur, mükerrer kontrolü yapar ve hesap önerir. */
export function belgeEkle(depo: TamDepo, g: BelgeGirdisi, zaman = new Date()): KuyrukBelgesi {
  const id = `B${String(depo.seriSonraki('kuyruk')).padStart(7, '0')}`;
  const b: KuyrukBelgesi = { id, kanal: g.kanal, geldi: zaman.toISOString(), dosyaAdi: g.dosyaAdi, ...(g.gonderen ? { gonderen: g.gonderen } : {}), durum: 'okunamadi', uyarilar: [] };
  try {
    const o = g.okunan ?? (g.icerik ? yapilandirilmisOku(g.icerik) : undefined);
    if (!o) b.hata = 'Belge okunamadı; daha net bir fotoğraf ya da e-belgenin XML\'ini gönderin';
    else {
      b.okunan = o; b.durum = 'okundu'; b.oneri = oneriBul(depo, o);
      const m = mukerrerMi(depo, o, id);
      if (m) { b.durum = 'mukerrer'; b.mukerrerOlan = m; b.uyarilar.push(`Aynı belge daha önce geldi: ${m}`); }
      for (const x of o.kdvGruplari) if (o.tarih && !kdvOraniGecerliMi(o.tarih, x.oran)) b.uyarilar.push(`%${x.oran} KDV oranı ${o.tarih} tarihinde geçerli değil; okuma hatası olabilir`);
      if (o.vkn && !vergiKimligi(o.vkn)) b.uyarilar.push(`Satıcı vergi numarası geçersiz görünüyor: ${o.vkn}`);
      const t = o.kdvGruplari.reduce((a, x) => a + x.matrah + x.kdv, 0n) - (o.tevkifat ?? 0n);
      if (t !== o.toplam) b.uyarilar.push(`KDV grupları toplamı (${tlYaz(t)}) belge toplamıyla (${tlYaz(o.toplam)}) tutmuyor`);
      if (o.guven < 80) b.uyarilar.push(`Okuma güveni düşük (%${o.guven}); alanları kontrol edin`);
      const engel = kuyruktanKaydedilemez(o);
      if (engel) b.uyarilar.push(engel.mesaj);
    }
  } catch (e) { b.hata = (e as Error).message; }
  depo.kartYaz(KART, id, b);
  return b;
}

/** Okunan alanları kullanıcı düzeltir (onaydan önce). */
export function belgeDuzelt(depo: TamDepo, id: string, okunan: OkunanBelge, kim: Kullanici): KuyrukBelgesi {
  if (kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', 'Salt okunur kullanıcı belge düzeltemez');
  const b = kuyrukOku(depo, id);
  if (!b || (b.durum !== 'okundu' && b.durum !== 'okunamadi')) throw new DefterHatasi('DURUM', `${id} düzeltilebilir durumda değil`);
  const yeni: KuyrukBelgesi = { ...b, okunan: { ...okunan, guven: 100 }, durum: 'okundu', oneri: b.oneri ?? oneriBul(depo, okunan), uyarilar: [] };
  delete yeni.hata;
  const m = mukerrerMi(depo, okunan, id);
  if (m) { yeni.durum = 'mukerrer'; yeni.mukerrerOlan = m; }
  depo.kartYaz(KART, id, yeni);
  return yeni;
}

export interface OnayGirdisi {
  giderHesabi?: string;
  /** Fiş ve Z raporunda ödeme/tahsil hesabı (100, 102.01...) */
  karsiHesap?: string;
  /** Z raporunda kartlı satışların yazılacağı POS (birden çok POS varsa zorunlu) */
  posKodu?: string;
  /** Gider (ya da Z raporunda gelir) satırlarının masraf merkezi; boş metin öğrenilmiş merkezi kullanmaz */
  merkez?: string;
}

/** Belgeyi onaylar ve kaydeder. Asistan onaylayamaz. */
export function belgeOnayla(depo: TamDepo, defter: Defter, id: string, g: OnayGirdisi, kim: Kullanici, simdi = new Date()): { belge: KuyrukBelgesi; fis: Fis; uyarilar: string[] } {
  if (kim.rol === 'asistan' || kim.rol === 'salt-okunur') throw new DefterHatasi('YETKI', 'Asistan ve salt okunur kullanıcı belge onaylayamaz');
  const b = kuyrukOku(depo, id);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${id}`);
  if (b.durum !== 'okundu') throw new DefterHatasi('DURUM', `${id} onaylanamaz: ${b.durum}`);
  // Çöp temizliğinde içeriği silinmiş (eski veride okundu kalmış) belge
  if (!b.okunan) throw new DefterHatasi('ALAN', `${id} belgesinin okunan alanları yok; belgeyi düzeltin ya da yeniden yükleyin`);
  const o = b.okunan;
  const engel = kuyruktanKaydedilemez(o);
  if (engel) throw new DefterHatasi(engel.kod, engel.mesaj);
  const mk = mukerrerMi(depo, o, id, true);
  if (mk) throw new DefterHatasi('MUKERRER', `Aynı belge daha önce kaydedildi: ${mk}`);
  const tarih = o.tarih;
  if (!tarih) throw new DefterHatasi('ALAN', 'Belge tarihi okunmadı; düzeltin');
  for (const x of o.kdvGruplari) if (!kdvOraniGecerliMi(tarih, x.oran)) throw new DefterHatasi('KDV_ORANI', `%${x.oran} KDV oranı geçerli değil; düzeltin`);
  const hesap = g.giderHesabi ?? b.oneri!.giderHesabi;
  if (!anaHesap(hesap)) throw new DefterHatasi('HESAP', `Hesap planında yok: ${hesap}`);
  const uyarilar: string[] = [];
  const sinir = VUK_TUTARLARI.gecerli(tarih).deger.dogrudanGiderSiniri;
  const matrahT = o.kdvGruplari.reduce((a, x) => a + x.matrah, 0n);
  if (hesap.startsWith('7') && matrahT > sinir) uyarilar.push(`Tutar doğrudan gider sınırını (${tlYaz(sinir)} TL) aşıyor; demirbaş ise 255 hesabına alınıp amortismana tabi tutulmalı`);

  return depo.islemde(() => {
    let fis: Fis;
    if (o.tur === 'alis-faturasi') {
      if (!o.vkn || !o.no) throw new DefterHatasi('ALAN', 'Faturada satıcı VKN ve belge no zorunlu');
      const cari = cariBul(depo, o.vkn) ?? cariAc(depo, { tur: 'tedarikci', unvan: o.unvan ?? `Satıcı ${o.vkn}`, vergiNo: o.vkn }, kim, simdi);
      const r = alisFaturasiKaydet(depo, defter, { cariKodu: cari.kod, no: o.no, tarih, kalemler: o.kdvGruplari.filter(x => x.matrah > 0n).map(x => ({
        aciklama: `${b.dosyaAdi} %${x.oran}`, miktar: '1', birim: 'C62', birimFiyat: x.matrah, kdvOrani: x.oran, hesap, ...(x.oran === 0n ? { istisnaKodu: '350' } : {}),
      })) }, kim, simdi);
      uyarilar.push(...r.uyarilar);
      fis = r.fis;
    } else if (o.tur === 'perakende-fis' || o.tur === 'z-raporu') {
      const karsi = g.karsiHesap ?? (o.tur === 'perakende-fis' ? b.oneri?.karsiHesap ?? (o.odeme === 'kart' ? undefined : '100') : '100');
      if (!karsi) throw new DefterHatasi('ALAN', 'Fiş kartla ödenmiş; ödemenin çıktığı hesabı seçin (kredi kartı ya da banka hesabı)');
      if (!anaHesap(karsi.slice(0, 3))) throw new DefterHatasi('HESAP', `Hesap planında yok: ${karsi}`);
      const satis = o.tur === 'z-raporu';
      // Z raporu tahsilatı: kartlı kısım POS alacağına (108.xx), kalanı kasaya. Karşı hesap elle seçildiyse tamamı ona.
      const tahsil: FisSatiri[] = [];
      const kart = satis && g.karsiHesap === undefined ? o.zOdeme?.kart ?? 0n : 0n;
      if (kart > 0n && kart <= o.toplam) {
        const ps = poslar(depo);
        const pos = g.posKodu ? ps.find(x => x.kod === g.posKodu) : ps.length === 1 ? ps[0] : undefined;
        if (!pos) throw new DefterHatasi('ALAN', ps.length ? 'Z raporunda kartlı satış var; hangi POS\'a yazılacağını seçin' : 'Z raporunda kartlı satış var; önce Kasa ve Banka\'da POS tanımlayın ya da tahsil hesabını elle seçin');
        tahsil.push({ hesap: pos.hesap, borc: kart, alacak: 0n, aciklama: `Kartlı satış (${pos.ad})` });
        if (o.toplam > kart) tahsil.push({ hesap: karsi, borc: o.toplam - kart, alacak: 0n, aciklama: 'Nakit satış' });
        const nakit = o.zOdeme?.nakit;
        if (nakit !== undefined && nakit + kart !== o.toplam) uyarilar.push(`Z raporunda nakit (${tlYaz(nakit)}) + kart (${tlYaz(kart)}) toplamı ${tlYaz(o.toplam)} TL etmiyor; fark kasaya yazıldı, kontrol edin.`);
      } else if (kart > o.toplam) uyarilar.push('Z raporundaki kart tutarı toplamdan büyük okundu; tamamı kasaya yazıldı, kontrol edin.');
      const satirlar: FisSatiri[] = [];
      for (const x of o.kdvGruplari) {
        satirlar.push({ hesap: satis ? '600' : hesap, borc: satis ? 0n : x.matrah, alacak: satis ? x.matrah : 0n });
        if (x.kdv) satirlar.push({ hesap: `${satis ? '391' : '191'}.${x.oran.toString().padStart(2, '0')}`, borc: satis ? 0n : x.kdv, alacak: satis ? x.kdv : 0n, kdvMatrahi: x.matrah });
      }
      if (tahsil.length) satirlar.unshift(...tahsil);
      else if (satis) satirlar.unshift({ hesap: karsi, borc: o.toplam, alacak: 0n });
      else satirlar.push({ hesap: karsi, borc: 0n, alacak: o.toplam });
      fis = defter.kaydet({ tarih, aciklama: `${satis ? 'Z raporu' : 'Gider fişi'} ${o.no ?? b.dosyaAdi}`, kaynakBelge: o.no ?? b.id, satirlar, ...(b.okunan!.guven < 100 ? { asistanGuveni: b.okunan!.guven } : {}) }, kim);
    } else throw new DefterHatasi('TUR', `${o.tur} belgesi bu ekrandan kaydedilmez (dekont: Kasa ve Banka > Hareketler)`);
    // Masraf merkezi: gelir tablosu satırlarına (6/7, kapanış 69 hariç) tek merkez olarak yazılır.
    const merkez = g.merkez === undefined ? b.oneri?.merkez : g.merkez || undefined;
    if (merkez) fis.satirlar.forEach((s, i) => { if (/^[67]/.test(s.hesap) && !/^69/.test(s.hesap)) satirEtiketle(depo, fis.yevmiyeNo, i + 1, [{ merkez, pay: 10000 }], kim, simdi); });
    if (o.vkn && (o.tur === 'alis-faturasi' || o.tur === 'perakende-fis')) {
      const og = depo.kart<Ogrenme>(OGRENME, o.vkn);
      const kartHesabi = o.tur === 'perakende-fis' && o.odeme === 'kart' ? (g.karsiHesap ?? b.oneri?.karsiHesap) : og?.kartHesabi;
      depo.kartYaz(OGRENME, o.vkn, {
        hesap, adet: og?.hesap === hesap ? og.adet + 1 : 1,
        ...(merkez ? { merkez } : g.merkez === '' ? {} : og?.merkez ? { merkez: og.merkez } : {}),
        ...(kartHesabi ? { kartHesabi } : {}),
      } satisfies Ogrenme);
    }
    const yeni: KuyrukBelgesi = { ...b, durum: 'onaylandi', yevmiyeNo: fis.yevmiyeNo, onaylayan: kim.id, uyarilar: [...b.uyarilar, ...uyarilar] };
    depo.kartYaz(KART, id, yeni);
    depo.denetimEkle({ zaman: simdi.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'belge onayı', ayrinti: `${id} → #${fis.yevmiyeNo}${hesap !== b.oneri?.giderHesabi ? ` (öneri ${b.oneri?.giderHesabi} değiştirildi: ${hesap})` : ''}` });
    return { belge: yeni, fis, uyarilar };
  });
}

// ── Otomatik onay (hizmet: musavir.ai-onay) ──

export interface OtomatikOnayAyari { acik: boolean; enAzGuven: number; azamiTutar: Kurus; turler: BelgeTuru[]; belirleyen: string; tarih: string }
export const otomatikOnayAyari = (depo: TamDepo) => depo.kart<OtomatikOnayAyari>(AYAR, AYAR);

/** Otomatik onay limitini yalnız mali müşavir belirler. */
export function otomatikOnayAyarla(depo: TamDepo, a: Omit<OtomatikOnayAyari, 'belirleyen' | 'tarih'>, kim: Kullanici, zaman = new Date()) {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Otomatik onay limitini yalnız mali müşavir belirler');
  if (a.enAzGuven < 80 || a.enAzGuven > 100) throw new DefterHatasi('AYAR', 'Güven eşiği 80 ile 100 arasında olmalı');
  if (a.azamiTutar < 0n) throw new DefterHatasi('AYAR', 'Tutar limiti eksi olamaz');
  const k: OtomatikOnayAyari = { ...a, belirleyen: kim.id, tarih: zaman.toISOString() };
  depo.kartYaz(AYAR, AYAR, k);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'otomatik onay ayarı', ayrinti: `${a.acik ? 'açık' : 'kapalı'} · güven ≥ %${a.enAzGuven} · ≤ ${tlYaz(a.azamiTutar)} TL · ${a.turler.join(', ')}` });
}

/** Ayar içindeki, uyarısız ve öğrenilmiş hesabı olan belgeleri "sistem" adına onaylar. */
export function otomatikOnayla(depo: TamDepo, defter: Defter, simdi = new Date()): { onaylanan: string[]; atlanan: { id: string; neden: string }[] } {
  const a = otomatikOnayAyari(depo);
  const onaylanan: string[] = [], atlanan: { id: string; neden: string }[] = [];
  if (!a?.acik) return { onaylanan, atlanan };
  const sistem: Kullanici = { id: 'sistem', ad: 'Otomatik onay', rol: 'sistem' };
  for (const b of kuyruk(depo, 'okundu')) {
    const o = b.okunan;
    if (!o) { atlanan.push({ id: b.id, neden: 'okunan alan yok' }); continue; }
    const neden = !a.turler.includes(o.tur) ? 'belge türü kapsam dışı'
      : o.guven < a.enAzGuven ? `güven %${o.guven}` : o.toplam > a.azamiTutar ? 'tutar limit üstünde'
      : b.uyarilar.length ? 'uyarı var' : !b.oneri?.neden.startsWith('Bu satıcının') && o.tur !== 'z-raporu' ? 'hesap henüz öğrenilmedi' : undefined;
    if (neden) { atlanan.push({ id: b.id, neden }); continue; }
    try { belgeOnayla(depo, defter, b.id, {}, sistem, simdi); onaylanan.push(b.id); } catch (e) { atlanan.push({ id: b.id, neden: (e as Error).message }); }
  }
  return { onaylanan, atlanan };
}

// ── Çöp kutusu ──

export function belgeSil(depo: TamDepo, id: string, kim: Kullanici, zaman = new Date()) {
  const b = kuyrukOku(depo, id);
  if (!b) throw new DefterHatasi('BULUNAMADI', `Belge yok: ${id}`);
  if (b.durum === 'onaylandi') throw new DefterHatasi('KESIN', 'Kaydedilmiş belge silinemez; kaydı ters kayıtla iptal edin');
  if (b.durum === 'silindi') return b;
  const yeni = { ...b, durum: 'silindi' as const, silindi: zaman.toISOString(), onceki: b.durum };
  depo.kartYaz(KART, id, yeni);
  depo.denetimEkle({ zaman: zaman.toISOString(), kim: `${kim.ad} (${kim.rol})`, islem: 'taslak silindi', ayrinti: id });
  return yeni;
}
export function copuGeriAl(depo: TamDepo, id: string) {
  const b = kuyrukOku(depo, id) as (KuyrukBelgesi & { onceki?: KuyrukDurumu }) | undefined;
  if (!b || b.durum !== 'silindi') throw new DefterHatasi('DURUM', `${id} çöpte değil`);
  // İçeriği temizlenmiş belge onaylanabilir durumda geri gelmez; içerik varsa mükerrer kontrolü yeniden yapılır.
  const yeni: KuyrukBelgesi = { ...b, durum: !b.okunan ? 'okunamadi' : b.onceki ?? 'okundu' };
  delete yeni.silindi;
  if (b.okunan && yeni.durum !== 'mukerrer') {
    const m = mukerrerMi(depo, b.okunan, id);
    if (m) { yeni.durum = 'mukerrer'; yeni.mukerrerOlan = m; yeni.uyarilar = [...(b.uyarilar ?? []), `Aynı belge daha önce geldi: ${m}`]; }
  }
  depo.kartYaz(KART, id, yeni);
  return yeni;
}
/** Süresi dolan taslakları kalıcı olarak boşaltır (içerik silinir, iz kalır). */
export function copuTemizle(depo: TamDepo, simdi = new Date(), gun = 30): number {
  let n = 0;
  for (const b of kuyruk(depo, 'silindi')) {
    if (b.okunan && (simdi.getTime() - Date.parse(b.silindi!)) / 86_400_000 >= gun) {
      const yeni = { ...b }; delete yeni.okunan; delete yeni.oneri; depo.kartYaz(KART, b.id, yeni); n++;
    }
  }
  return n;
}

/** İşlem durumu: kanal ve durum bazında sayılar. */
export function kuyrukDurumu(depo: TamDepo) {
  const kanal: Record<string, number> = {}, durum: Record<string, number> = {};
  for (const b of kuyruk(depo)) { kanal[b.kanal] = (kanal[b.kanal] ?? 0) + 1; durum[b.durum] = (durum[b.durum] ?? 0) + 1; }
  return { kanal, durum, okunamayan: kuyruk(depo, 'okunamadi').map(b => ({ id: b.id, dosya: b.dosyaAdi, gonderen: b.gonderen, hata: b.hata })) };
}
