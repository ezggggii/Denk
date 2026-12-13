import { DefterHatasi, type Defter, type Fis, type FisSatiri, type Kullanici } from '../cekirdek/defter.ts';
import { hesapBakiyesi } from '../cekirdek/ekstre.ts';
import type { Kurus } from '../cekirdek/para.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar, faturaIptali, type Fatura } from '../belge/fatura.ts';
import { TEVKIFAT_ORANLARI } from '../cekirdek/kurallar.ts';

/**
 * KDV hesabı ve listeleri (hizmet: vergi.kdv; KDVK 29-34, KDV GUT).
 * Kaynak defterdir: 391.xx ve 191.xx satırları KDV matrahını da taşır (FisSatiri.kdvMatrahi), böylece beyanname tabloları
 * defterle kuruşu kuruşuna aynıdır. Ters kayıtlar eksi olarak düşer.
 *
 * KDV-1 özeti: hesaplanan KDV (oran bazında matrah + vergi), kısmi tevkifatlı işlemler, indirilecek KDV, önceki dönemden
 * devreden (190), ödenecek ya da sonraki döneme devreden. 2 No.lu KDV (alıcı sıfatıyla tevkif edilen) ayrı gösterilir.
 * Ay sonu mahsup fişi: 391 / 191 / 190 / 360 hesapları kapatılır. Fişi mali müşavir kaydeder; dönem sonra kilitlenir.
 */
export interface OranSatiri { oran: bigint; matrah: Kurus; kdv: Kurus }
export interface TevkifatSatiri { isTuru: string; pay: number; oran: bigint; matrah: Kurus; kdv: Kurus; tevkifat: Kurus }
export interface KdvBeyani {
  donem: string;
  hesaplanan: OranSatiri[];
  tevkifatli: TevkifatSatiri[];
  indirilecek: OranSatiri[];
  hesaplananToplam: Kurus;
  indirilecekToplam: Kurus;
  oncekiDevreden: Kurus;
  odenecek: Kurus;
  sonrakiDevreden: Kurus;
  ikiNoluKdv: Kurus;
  uyarilar: string[];
}

const donemAraligi = (donem: string) => {
  if (!/^\d{4}-\d{2}$/.test(donem)) throw new DefterHatasi('DONEM', `Dönem YYYY-AA olmalı: ${donem}`);
  const [y, a] = donem.split('-').map(Number);
  const son = new Date(Date.UTC(y!, a!, 0)).getUTCDate();
  return { bas: `${donem}-01`, bit: `${donem}-${String(son).padStart(2, '0')}` };
};
const oranOf = (hesap: string) => (/^(191|391)\.(\d{2})/.exec(hesap)?.[2] ? BigInt(/^(191|391)\.(\d{2})/.exec(hesap)![2]!) : undefined);
const mahsupMu = (f: Fis) => f.kaynakBelge?.startsWith('KDV-MAHSUP-') ?? false;

/** Bir dönemin KDV beyanı özeti. */
export function kdvBeyani(depo: TamDepo, donem: string): KdvBeyani {
  const { bas, bit } = donemAraligi(donem);
  const fisler = depo.fisler();
  const h = new Map<bigint, OranSatiri>(), ind = new Map<bigint, OranSatiri>();
  const uyarilar: string[] = [];
  let ikiNolu = 0n;
  for (const f of fisler) {
    if (f.tarih < bas || f.tarih > bit || mahsupMu(f)) continue;
    for (const s of f.satirlar) {
      const o = oranOf(s.hesap);
      const isaret = (s.alacak > 0n) === s.hesap.startsWith('391') ? 1n : -1n;
      if (s.hesap.startsWith('391') || s.hesap.startsWith('191')) {
        const m = s.hesap.startsWith('391') ? h : ind;
        if (o === undefined) { uyarilar.push(`#${f.yevmiyeNo}: ${s.hesap} oran alt hesabı olmadan kullanılmış`); continue; }
        if (s.kdvMatrahi === undefined) uyarilar.push(`#${f.yevmiyeNo}: ${s.hesap} satırında matrah yok; matrah KDV'den hesaplandı`);
        const x = m.get(o) ?? { oran: o, matrah: 0n, kdv: 0n };
        x.kdv += isaret * (s.borc + s.alacak);
        x.matrah += isaret * (s.kdvMatrahi ?? (o ? ((s.borc + s.alacak) * 100n) / o : 0n));
        m.set(o, x);
      }
      if (s.hesap.startsWith('360') && /2 No/.test(s.aciklama ?? '')) ikiNolu += s.alacak - s.borc;
    }
  }
  // Kısmi tevkifatlı satışlar faturalardan
  const tev = new Map<string, TevkifatSatiri>();
  const tevFaturalari: Fatura[] = [];
  for (const fa of faturalar(depo, 'satis').filter(x => x.tarih >= bas && x.tarih <= bit && !faturaIptali(depo, x.no))) {
    if (fa.kalemler.some(k => k.tevkifatTL > 0n && k.tevkifatIsTuru)) tevFaturalari.push(fa);
    for (const k of fa.kalemler) if (k.tevkifatTL > 0n && k.tevkifatIsTuru) {
      const pay = TEVKIFAT_ORANLARI.gecerli(fa.tarih).deger.get(k.tevkifatIsTuru) ?? 0;
      const a = `${k.tevkifatIsTuru}-${pay}-${k.kdvOrani}`;
      const x = tev.get(a) ?? { isTuru: k.tevkifatIsTuru, pay, oran: k.kdvOrani, matrah: 0n, kdv: 0n, tevkifat: 0n };
      x.matrah += k.matrahTL; x.kdv += k.kdvTL; x.tevkifat += k.tevkifatTL; tev.set(a, x);
    }
  }
  const hesaplananToplam = [...h.values()].reduce((a, x) => a + x.kdv, 0n);
  // Kısmi tevkifatlı kalemler yalnız tevkifatlı tabloda yer alır; 391 satırı (matrah tam, KDV tevkifat düşülmüş) oran tablosundan çıkarılır.
  for (const fa of tevFaturalari) {
    const oranlar = new Map<bigint, { net: Kurus; matrah: Kurus; kdv: Kurus }>();
    for (const k of fa.kalemler) {
      const x = oranlar.get(k.kdvOrani) ?? { net: 0n, matrah: 0n, kdv: 0n };
      x.net += k.kdvTL - k.tevkifatTL;
      if (k.tevkifatTL > 0n && k.tevkifatIsTuru) { x.matrah += k.matrahTL; x.kdv += k.kdvTL - k.tevkifatTL; }
      oranlar.set(k.kdvOrani, x);
    }
    for (const [o, x] of oranlar) {
      const r = h.get(o);
      if (x.net <= 0n || !r || !x.matrah) continue; // net KDV yoksa faturada 391 satırı da yoktur
      r.matrah -= x.matrah; r.kdv -= x.kdv;
      if (!r.matrah && !r.kdv) h.delete(o);
    }
  }
  const hesaplanan = [...h.values()].sort((a, b) => Number(a.oran - b.oran));
  const indirilecek = [...ind.values()].sort((a, b) => Number(a.oran - b.oran));
  const indirilecekToplam = indirilecek.reduce((a, x) => a + x.kdv, 0n);
  const onceki = new Date(Date.parse(bas) - 86_400_000).toISOString().slice(0, 10);
  const oncekiDevreden = hesapBakiyesi(fisler, '190', onceki);
  const net = hesaplananToplam - indirilecekToplam - oncekiDevreden;
  return {
    donem, hesaplanan, tevkifatli: [...tev.values()], indirilecek, hesaplananToplam, indirilecekToplam, oncekiDevreden,
    odenecek: net > 0n ? net : 0n, sonrakiDevreden: net < 0n ? -net : 0n, ikiNoluKdv: ikiNolu, uyarilar,
  };
}

/** Ay sonu KDV mahsup fişi önerisi: 391'ler borç, 191'ler alacak, 190 kapanır/açılır, fark 360'a. */
export function kdvMahsupSatirlari(depo: TamDepo, donem: string): FisSatiri[] {
  const { bit } = donemAraligi(donem);
  const fisler = depo.fisler();
  const satirlar: FisSatiri[] = [];
  const bakiyeler = new Map<string, Kurus>();
  for (const f of fisler) if (f.tarih <= bit) for (const s of f.satirlar) if (/^(191|391)(\.|$)/.test(s.hesap)) bakiyeler.set(s.hesap, (bakiyeler.get(s.hesap) ?? 0n) + s.borc - s.alacak);
  let net = 0n;
  for (const [hesap, b] of [...bakiyeler].sort(([a], [c]) => a.localeCompare(c))) {
    if (!b) continue;
    satirlar.push({ hesap, borc: b < 0n ? -b : 0n, alacak: b > 0n ? b : 0n, aciklama: `${donem} KDV mahsubu` });
    net += -b; // 391 alacak bakiyesi artı, 191 borç bakiyesi eksi
  }
  const devreden = hesapBakiyesi(fisler, '190', bit);
  if (devreden) { satirlar.push({ hesap: '190', borc: 0n, alacak: devreden, aciklama: 'Önceki dönem devreden KDV' }); net -= devreden; }
  if (net > 0n) satirlar.push({ hesap: '360', borc: 0n, alacak: net, aciklama: `${donem} ödenecek KDV` });
  if (net < 0n) satirlar.push({ hesap: '190', borc: -net, alacak: 0n, aciklama: `${donem} sonraki döneme devreden KDV` });
  return satirlar;
}

export function kdvMahsupKaydet(depo: TamDepo, defter: Defter, donem: string, kim: Kullanici): Fis | undefined {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'KDV mahsup fişini mali müşavir kaydeder');
  if (depo.fisler().some(f => f.kaynakBelge === `KDV-MAHSUP-${donem}` && !f.iptalEdenFis)) throw new DefterHatasi('TEKRAR', `${donem} KDV mahsubu zaten yapıldı`);
  const satirlar = kdvMahsupSatirlari(depo, donem);
  if (satirlar.length < 2) return undefined;
  return defter.kaydet({ tarih: donemAraligi(donem).bit, aciklama: `${donem} KDV mahsubu`, kaynakBelge: `KDV-MAHSUP-${donem}`, satirlar }, kim);
}

/** İndirilecek KDV listesi ve satış faturaları listesi (beyanname ekleri). */
export function kdvListesi(depo: TamDepo, donem: string, tur: 'alis' | 'satis') {
  const { bas, bit } = donemAraligi(donem);
  return faturalar(depo, tur).filter(f => f.tarih >= bas && f.tarih <= bit && !faturaIptali(depo, tur === 'alis' ? `alis:${f.cariVergiNo ?? f.cariKodu}:${f.no}` : f.no))
    .sort((a, b) => a.tarih.localeCompare(b.tarih))
    .map((f: Fatura) => ({ tarih: f.tarih, no: f.no, unvan: f.cariUnvan, vergiNo: f.cariVergiNo ?? '', matrah: f.toplam.matrahTL, kdv: f.toplam.kdvTL, tevkifat: f.toplam.tevkifatTL }));
}
