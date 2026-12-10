import {
  createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes,
} from 'node:crypto';
import { DefterHatasi } from '../cekirdek/defter.ts';

/**
 * Bulut için uçtan uca şifreleme (hizmet: ayar.bulut; KVKK 12 veri güvenliği).
 *
 * Bulut sunucusu (Huawei Cloud Türkiye) muhasebe verisini hiçbir zaman açık görmez: her değişiklik paketi bilgisayarda
 * firma anahtarıyla (AES-256-GCM) şifrelenip öyle gönderilir. Sunucu yalnız sıra numarası, cihaz ve tarih bilir.
 *
 *  - Firma anahtarı: 32 rastgele bayt. Numaralıdır (anahtarNo); bir cihazın erişimi kaldırılınca yeni anahtara geçilir,
 *    kaldırılan cihaz yeni verileri açamaz.
 *  - Her cihazın (işletme sahibinin bilgisayarı, mali müşavirin bilgisayarı) bir X25519 anahtar çifti vardır; gizli yarısı
 *    o bilgisayarın güvenli kasasında durur. İşletme sahibi firma anahtarını müşavirin açık anahtarıyla sarar (ECDH + HKDF +
 *    AES-GCM) ve sunucuya bırakır; sunucu sarılı anahtarı açamaz.
 *  - Sunucunun araya girip kendi anahtarını koymasına karşı: sahip, müşavirin ekranında görünen parmak izini telefonda ya da
 *    yüz yüze karşılaştırıp onaylar (parmakIziAcik).
 *  - Her pakette ek doğrulama verisi (AAD) olarak firma, cihaz ve sıra kullanılır; sunucu paketleri yer değiştiremez.
 */
const IV = 12, ETIKET = 16;

export function sifrele(anahtar: Buffer, veri: Buffer, aad: string): Buffer {
  if (anahtar.length !== 32) throw new Error('Firma anahtarı 32 bayt olmalı');
  const iv = randomBytes(IV);
  const c = createCipheriv('aes-256-gcm', anahtar, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(veri), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]);
}

export function coz(anahtar: Buffer, paket: Buffer, aad: string): Buffer {
  if (paket[0] !== 1 || paket.length < 1 + IV + ETIKET) throw new DefterHatasi('BULUT', 'Şifreli paket tanınmıyor');
  const d = createDecipheriv('aes-256-gcm', anahtar, paket.subarray(1, 1 + IV));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(paket.subarray(1 + IV, 1 + IV + ETIKET));
  try { return Buffer.concat([d.update(paket.subarray(1 + IV + ETIKET)), d.final()]); }
  catch { throw new DefterHatasi('BULUT', 'Şifreli paket açılamadı: anahtar uymuyor ya da paket değiştirilmiş'); }
}

/** Bir anahtardan amaca özel alt anahtar türetir (HKDF-SHA256). */
export const turet = (anahtar: Buffer, amac: string) => Buffer.from(hkdfSync('sha256', anahtar, Buffer.alloc(0), `denk-bulut:${amac}`, 32));

export interface AnahtarCifti { /** SPKI DER, base64 */ acik: string; /** PKCS8 DER, base64; yalnız cihazın kasasında durur */ ozel: string }

export function anahtarCiftiUret(): AnahtarCifti {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  return {
    acik: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    ozel: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

/** 32 baytlık tohumdan her seferinde aynı X25519 çiftini üretir (kurtarma: veritabanı anahtarından türetilir). */
export function ciftTuret(tohum: Buffer): AnahtarCifti {
  const ozel = createPrivateKey({ key: { kty: 'OKP', crv: 'X25519', d: tohum.toString('base64url'), x: '' }, format: 'jwk' });
  return {
    acik: createPublicKey(ozel).export({ type: 'spki', format: 'der' }).toString('base64'),
    ozel: ozel.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

const acikAnahtar = (b64: string) => {
  try { const k = createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' }); if (k.asymmetricKeyType !== 'x25519') throw 0; return k; }
  catch { throw new DefterHatasi('BULUT', 'Cihaz anahtarı geçersiz'); }
};

/** Ekranda karşılaştırmak için kısa parmak izi: "A1B2 C3D4 E5F6 0718 293A" (80 bit). */
export function parmakIziAcik(acik: string): string {
  return createHash('sha256').update(Buffer.from(acik, 'base64')).digest('hex').slice(0, 20).toUpperCase().match(/.{4}/g)!.join(' ');
}

/** Firma anahtarını alıcı cihazın açık anahtarıyla sarar. Çıktı: sürüm | geçici açık anahtar (44) | iv | etiket | şifreli. */
export const anahtarSarAcik = (firmaAnahtari: Buffer, aliciAcik: string) => sar(firmaAnahtari, aliciAcik, 'denk-bulut:sarma-1', 'firma-anahtari');
export const anahtarAcAcik = (sarili: Buffer, cift: AnahtarCifti) => ac(sarili, cift, 'denk-bulut:sarma-1', 'firma-anahtari');

/**
 * Herhangi bir sırrı (ör. entegratör API anahtarı) yalnız alıcı cihazın açabileceği biçimde mühürler. Firma anahtarı
 * sarmasından ayrı alt anahtar türetilir (`amac`): biri diğerinin yerine kullanılamaz.
 */
export const sirSarAcik = (veri: Buffer, aliciAcik: string, amac: string) => sar(veri, aliciAcik, `denk-bulut:sir-1:${amac}`, amac);
export const sirAcAcik = (sarili: Buffer, cift: AnahtarCifti, amac: string) => ac(sarili, cift, `denk-bulut:sir-1:${amac}`, amac);

function sar(veri: Buffer, aliciAcik: string, bilgi: string, aad: string): Buffer {
  const alici = acikAnahtar(aliciAcik);
  const gecici = generateKeyPairSync('x25519');
  const geciciAcik = gecici.publicKey.export({ type: 'spki', format: 'der' });
  const ortak = diffieHellman({ privateKey: gecici.privateKey, publicKey: alici });
  const kek = Buffer.from(hkdfSync('sha256', ortak, Buffer.concat([geciciAcik, Buffer.from(aliciAcik, 'base64')]), bilgi, 32));
  return Buffer.concat([Buffer.from([geciciAcik.length]), geciciAcik, sifrele(kek, veri, aad)]);
}

function ac(sarili: Buffer, cift: AnahtarCifti, bilgi: string, aad: string): Buffer {
  const n = sarili[0]!;
  const geciciAcik = sarili.subarray(1, 1 + n);
  const ozel = createPrivateKey({ key: Buffer.from(cift.ozel, 'base64'), format: 'der', type: 'pkcs8' });
  const ortak = diffieHellman({ privateKey: ozel, publicKey: createPublicKey({ key: geciciAcik, format: 'der', type: 'spki' }) });
  const kek = Buffer.from(hkdfSync('sha256', ortak, Buffer.concat([geciciAcik, Buffer.from(cift.acik, 'base64')]), bilgi, 32));
  return coz(kek, sarili.subarray(1 + n), aad);
}

/** Gizli sırrın sunucuda saklanan özeti (jeton, davet kodu, kurtarma girişi). */
export const ozet = (s: string | Buffer) => createHash('sha256').update(s).digest();
export const jetonUret = () => randomBytes(32).toString('base64url');
/** VKN'nin sunucuda tutulan biçimi: sunucu VKN'yi açık görmez, yalnız kurtarmada eşleştirir. */
export const vknOzeti = (vkn: string) => createHash('sha256').update(`denk-bulut-vkn:${vkn.replace(/\s/g, '')}`).digest('hex');
