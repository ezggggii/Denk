import { X509Certificate, createVerify, randomBytes } from 'node:crypto';
import { DefterHatasi } from '../cekirdek/defter.ts';
import type { MaliMuhur } from './imza.ts';

/**
 * Mali mühür kartı (hizmet: vergi.edefter). Kart masaüstü kabuğunun PKCS#11 bağlantısıyla (masaustu/muhur) konuşulur;
 * motor kabuğa yalnız "listele" ve "imzala" isteği gönderir. Özel anahtar kartı terk etmez, PIN yalnız o imza için
 * kabuğa geçer ve hiçbir yere yazılmaz.
 *
 * Kartı tanımak için bilinen üretici kitaplıkları (AKİS akisp11, SafeNet eToken) kabukta denenir; listede olmayan kartın
 * kitaplık dosyası kullanıcıya seçtirilir.
 */
export interface KartSertifikasi { kimlik: string; etiket: string; der: string }
export interface Kart { yuva: number; etiket: string; uretici: string; seri: string; sertifikalar: KartSertifikasi[] }
export type MuhurIstegi =
  | { islem: 'listele'; kitaplik?: string }
  | { islem: 'imzala'; kitaplik?: string; yuva: number; sertifika: string; pin: string; veri: string };
export type MuhurYaniti = { hata: string } | { kitaplik?: string; kartlar: Kart[] } | { imza: string };
/** Kabuğa istek gönderir (scripts/motor.ts satır protokolü); kabuk yoksa (tarayıcıda geliştirme) undefined. */
export type MuhurKoprusu = (istek: MuhurIstegi) => Promise<MuhurYaniti>;

export interface SertifikaOzeti {
  kimlik: string; etiket: string; sahibi: string; duzenleyen: string; seriNo: string;
  gecerlilikBas: string; gecerlilikBit: string; suresiGecmis: boolean; vergiNo?: string;
}
export interface KartOzeti { yuva: number; etiket: string; uretici: string; seri: string; sertifikalar: SertifikaOzeti[] }

const hata = (y: MuhurYaniti) => { if ('hata' in y) throw new DefterHatasi('MUHUR', y.hata); };
const ad = (dn: string, alan: string) => dn.split('\n').find(s => s.startsWith(`${alan}=`))?.slice(alan.length + 1);

/**
 * Sertifikanın okunur özeti. Mali mühür sertifikasında kurumun vergi numarası konu adındaki seri numarası (serialNumber,
 * 2.5.4.5) alanındadır; bulunursa vergiNo olarak döner (firmayla karşılaştırmak için).
 */
export function sertifikaOzeti(s: KartSertifikasi, simdi = new Date()): SertifikaOzeti {
  const x = new X509Certificate(Buffer.from(s.der, 'hex'));
  const seri = ad(x.subject, 'serialNumber') ?? ad(x.subject, '2.5.4.5');
  const vkn = seri?.match(/\d{10,11}/)?.[0];
  return {
    kimlik: s.kimlik, etiket: s.etiket, sahibi: ad(x.subject, 'CN') ?? x.subject.replace(/\n/g, ', '), duzenleyen: ad(x.issuer, 'CN') ?? x.issuer.replace(/\n/g, ', '),
    seriNo: x.serialNumber, gecerlilikBas: new Date(x.validFrom).toISOString(), gecerlilikBit: new Date(x.validTo).toISOString(),
    suresiGecmis: new Date(x.validTo) < simdi || new Date(x.validFrom) > simdi, ...(vkn ? { vergiNo: vkn } : {}),
  };
}

async function hamListe(kopru: MuhurKoprusu | undefined, kitaplik?: string): Promise<{ kitaplik?: string; kartlar: Kart[] }> {
  if (!kopru) throw new DefterHatasi('MUHUR', 'Mali mühür kartı yalnız masaüstü programında kullanılabilir');
  const y = await kopru({ islem: 'listele', ...(kitaplik ? { kitaplik } : {}) });
  hata(y);
  if (!('kartlar' in y)) throw new DefterHatasi('MUHUR', 'Kabuktan beklenmeyen yanıt');
  return y;
}

/** Takılı kartları ve sertifikalarını listeler. */
export async function kartlariListele(kopru: MuhurKoprusu | undefined, kitaplik?: string, simdi = new Date()): Promise<{ kitaplik?: string; kartlar: KartOzeti[] }> {
  const y = await hamListe(kopru, kitaplik);
  return {
    ...(y.kitaplik ? { kitaplik: y.kitaplik } : {}),
    kartlar: y.kartlar.map(k => ({ yuva: k.yuva, etiket: k.etiket, uretici: k.uretici, seri: k.seri, sertifikalar: k.sertifikalar.map(s => sertifikaOzeti(s, simdi)) })),
  };
}

/**
 * Karttaki sertifikayla MaliMuhur üretir (xadesImzala bunu kullanır). Süresi geçmiş sertifikayla mühür kurulmaz.
 * İmza her seferinde sertifikanın açık anahtarıyla doğrulanır: yanlış anahtar ya da bozuk kart sessizce geçersiz
 * e-Defter üretmez.
 */
export async function kartMuhuru(kopru: MuhurKoprusu | undefined, g: { kitaplik?: string; yuva: number; sertifika: string; pin: string }, simdi = new Date()): Promise<MaliMuhur> {
  const kart = (await hamListe(kopru, g.kitaplik)).kartlar.find(k => k.yuva === g.yuva);
  if (!kart) throw new DefterHatasi('MUHUR', 'Kart takılı değil ya da çıkarıldı');
  const s = kart.sertifikalar.find(x => x.kimlik === g.sertifika);
  if (!s) throw new DefterHatasi('MUHUR', 'Sertifika kartta bulunamadı');
  const oz = sertifikaOzeti(s, simdi), der = s.der;
  if (oz.suresiGecmis) throw new DefterHatasi('MUHUR', `Sertifikanın süresi geçmiş (${oz.gecerlilikBit.slice(0, 10)}); Kamu SM'den yenileyin`);
  const sertifika = Buffer.from(der, 'hex');
  const acik = new X509Certificate(sertifika).publicKey;
  return {
    sahibi: oz.sahibi, sertifika,
    async imzala(veri) {
      const y = await kopru!({ islem: 'imzala', ...(g.kitaplik ? { kitaplik: g.kitaplik } : {}), yuva: g.yuva, sertifika: g.sertifika, pin: g.pin, veri: Buffer.from(veri).toString('hex') });
      hata(y);
      if (!('imza' in y)) throw new DefterHatasi('MUHUR', 'Kabuktan beklenmeyen yanıt');
      const imza = Buffer.from(y.imza, 'hex');
      if (!createVerify('sha256').update(veri).verify(acik, imza)) throw new DefterHatasi('MUHUR', 'Kartın attığı imza sertifikayla doğrulanamadı; sertifika bu karta ait olmayabilir');
      return imza;
    },
  };
}

/** Kartı dener: rastgele bir metni imzalatıp doğrular. PIN doğru ve kart sağlamsa sertifika özetini döndürür. */
export async function kartiDene(kopru: MuhurKoprusu | undefined, g: { kitaplik?: string; yuva: number; sertifika: string; pin: string }, simdi = new Date()): Promise<{ tamam: true; sahibi: string }> {
  const m = await kartMuhuru(kopru, g, simdi);
  await m.imzala(randomBytes(32));
  return { tamam: true, sahibi: m.sahibi };
}
