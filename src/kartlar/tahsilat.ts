import { DefterHatasi, type Defter, type Fis, type Kullanici } from '../cekirdek/defter.ts';
import { VUK_TUTARLARI } from '../cekirdek/kurallar.ts';
import { tlYaz, type Kurus } from '../cekirdek/para.ts';
import { hesabaDahil } from '../cekirdek/ekstre.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { faturalar, faturaIptali } from '../belge/fatura.ts';
import { cariBakiyesi, cariler, cariOku } from './cari.ts';

/**
 * Tahsilat takibi ve hatırlatma (hizmet: cari.tahsilat).
 * Açık alacak, cari bakiyesi faturalara en eskiden başlayarak (FIFO) dağıtılarak bulunur; böylece hangi faturanın açık olduğu
 * ve kaç gün geciktiği bilinir. Yaşlandırma: vadesi gelmemiş, 1-30, 31-60, 61-90, 90+ gün.
 * Hatırlatma mesajı yalnız taslaktır; asla onaysız gönderilmez.
 * Şüpheli alacak (VUK 323): dava/icra safhasındaki ya da protestolu/yazıyla birden fazla istenip ödenmemiş küçük alacaklar
 * (sınır kural tablosunda). Şart oluşunca 128/129/654 fişi önerilir; dava/icra bilgisi kullanıcıdan alınır.
 */
export interface AcikFatura { no: string; tarih: string; vade: string; tutar: Kurus; acik: Kurus; gecikmeGun: number }
export interface Yaslandirma { cariKodu: string; unvan: string; vadesiGelmemis: Kurus; g1_30: Kurus; g31_60: Kurus; g61_90: Kurus; g90: Kurus; toplam: Kurus; faturalar: AcikFatura[] }

const gun = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function acikFaturalar(depo: TamDepo, cariKodu: string, bugun: string, taraf: 'alacak' | 'borc' = 'alacak'): AcikFatura[] {
  const c = cariOku(depo, cariKodu);
  // taraf 'borc': tedarikçiye ödenecek alış faturaları (320); bakiye ödemelerle aynı FIFO kuralıyla dağıtılır.
  const hesap = taraf === 'alacak' ? c?.alacakHesabi : c?.borcHesabi;
  if (!c || !hesap) return [];
  let kalan = cariBakiyesi(depo.fisler(), c, bugun)[taraf];
  if (kalan <= 0n) return [];
  const tum = faturalar(depo, taraf === 'alacak' ? 'satis' : 'alis').filter(f => f.cariKodu === cariKodu);
  const iptalAnahtari = (f: (typeof tum)[number]) => (taraf === 'alacak' ? f.no : `alis:${f.cariVergiNo ?? f.cariKodu}:${f.no}`);
  // İptal yalnız iptal tarihinden itibaren düşer; geçmiş tarihli raporda fatura açık görünmeye devam eder.
  const fs = tum.filter(f => { const i = faturaIptali(depo, iptalAnahtari(f)); return f.tarih <= bugun && !(i && i.tarih <= bugun); }).sort((a, b) => b.tarih.localeCompare(a.tarih) || b.no.localeCompare(a.no));
  const acik: AcikFatura[] = [];
  for (const f of fs) { // en yeniden geriye: ödemeler en eskiyi kapatmış sayılır
    if (kalan <= 0n) break;
    const a = f.toplam.odenecekTL < kalan ? f.toplam.odenecekTL : kalan;
    const vade = f.vadeTarihi ?? new Date(Date.parse(f.tarih) + (c.vadeGun ?? 0) * 86_400_000).toISOString().slice(0, 10);
    acik.push({ no: f.no, tarih: f.tarih, vade, tutar: f.toplam.odenecekTL, acik: a, gecikmeGun: Math.max(0, gun(vade, bugun)) });
    kalan -= a;
  }
  if (kalan > 0n) {
    // Faturayla eşleşmeyen bakiye (açılış/devir vb.): FIFO'ya göre açık kalan en eski fatura dışı borç kaydının tarihi vade sayılır.
    const faturaFisleri = new Set(tum.map(f => f.yevmiyeNo));
    const borclar = depo.fisler().filter(f => f.tarih <= bugun && !faturaFisleri.has(f.yevmiyeNo))
      .flatMap(f => f.satirlar.filter(s => (taraf === 'alacak' ? s.borc : s.alacak) > 0n && hesabaDahil(s.hesap, hesap)).map(s => ({ tarih: f.tarih, borc: taraf === 'alacak' ? s.borc : s.alacak })))
      .sort((a, b) => b.tarih.localeCompare(a.tarih));
    let k = kalan, tarih = '';
    for (const b of borclar) { if (k <= 0n) break; tarih = b.tarih; k -= b.borc; }
    acik.push({ no: 'Devir', tarih, vade: tarih, tutar: kalan, acik: kalan, gecikmeGun: tarih ? Math.max(0, gun(tarih, bugun)) : 0 });
  }
  return acik.reverse();
}

export function yaslandirma(depo: TamDepo, bugun: string): Yaslandirma[] {
  return cariler(depo, true).filter(c => c.alacakHesabi).map(c => {
    const fs = acikFaturalar(depo, c.kod, bugun);
    const y: Yaslandirma = { cariKodu: c.kod, unvan: c.unvan, vadesiGelmemis: 0n, g1_30: 0n, g31_60: 0n, g61_90: 0n, g90: 0n, toplam: 0n, faturalar: fs };
    for (const f of fs) {
      const g = f.gecikmeGun;
      if (g === 0) y.vadesiGelmemis += f.acik; else if (g <= 30) y.g1_30 += f.acik; else if (g <= 60) y.g31_60 += f.acik; else if (g <= 90) y.g61_90 += f.acik; else y.g90 += f.acik;
      y.toplam += f.acik;
    }
    return y;
  }).filter(y => y.toplam > 0n).sort((a, b) => Number(b.g90 - a.g90) || Number(b.toplam - a.toplam));
}

/** Nazik hatırlatma taslağı. Gönderim yok; kullanıcı onaylayıp kendi kanalından gönderir. */
export function hatirlatmaTaslagi(depo: TamDepo, cariKodu: string, bugun: string, firmaAdi: string): string {
  const c = cariOku(depo, cariKodu);
  if (!c) throw new DefterHatasi('BULUNAMADI', 'Cari yok');
  const gec = acikFaturalar(depo, cariKodu, bugun).filter(f => f.gecikmeGun > 0);
  if (!gec.length) throw new DefterHatasi('YOK', 'Vadesi geçmiş fatura yok');
  const toplam = gec.reduce((a, f) => a + f.acik, 0n);
  return [`Sayın ${c.unvan},`, '', `${firmaAdi} olarak kayıtlarımızda vadesi geçmiş ${gec.length} faturanız görünüyor:`,
    ...gec.map(f => `• ${f.no} (${f.tarih}, vade ${f.vade}): ${tlYaz(f.acik)} TL`), '', `Toplam: ${tlYaz(toplam)} TL`, '',
    'Ödemeyi yaptıysanız bu mesajı dikkate almayınız. Herhangi bir sorunuz olursa memnuniyetle yardımcı oluruz.', '', 'Saygılarımızla,', firmaAdi].join('\n');
}

/** Telefonu WhatsApp bağlantısının istediği uluslararası biçime çevirir (Türkiye: 0532… / 532… / +90532… → 90532…). */
export function whatsappNumarasi(tel: string): string | undefined {
  const r = tel.replace(/[^\d+]/g, '');
  const d = r.startsWith('+') ? r.slice(1) : r.startsWith('00') ? r.slice(2) : r.startsWith('0') ? `90${r.slice(1)}` : r.length === 10 ? `90${r}` : r;
  return /^\d{10,15}$/.test(d) ? d : undefined;
}

/**
 * Hatırlatmayı kullanıcının kendi e-posta ya da WhatsApp uygulamasında açılacak hâle getirir: program hiçbir şeyi
 * kendisi göndermez; bağlantı kullanıcının uygulamasında taslak olarak açılır, gönder tuşuna kullanıcı basar.
 * (Kendiliğinden toplu gönderim 6563 sayılı Kanun ve KVKK izinleri gerektirir; o yol bilerek yok.)
 */
export function hatirlatmaKanallari(depo: TamDepo, cariKodu: string, bugun: string, firmaAdi: string): { metin: string; konu: string; eposta?: string; whatsapp?: string } {
  const c = cariOku(depo, cariKodu)!;
  const metin = hatirlatmaTaslagi(depo, cariKodu, bugun, firmaAdi);
  const konu = `${firmaAdi}: vadesi geçmiş faturalar`;
  const wa = c.telefon ? whatsappNumarasi(c.telefon) : undefined;
  return {
    metin, konu,
    ...(c.eposta ? { eposta: `mailto:${encodeURIComponent(c.eposta)}?subject=${encodeURIComponent(konu)}&body=${encodeURIComponent(metin)}` } : {}),
    ...(wa ? { whatsapp: `https://wa.me/${wa}?text=${encodeURIComponent(metin)}` } : {}),
  };
}

/** Şüpheli alacak karşılığı fişi (VUK 323): 128 (B) / 120 (A) ve 654 (B) / 129 (A). Mali müşavir kaydeder. */
export function supheliAlacakAyir(depo: TamDepo, defter: Defter, g: { cariKodu: string; tarih: string; tutar: Kurus; safha: 'dava' | 'icra' | 'protesto-kucuk-alacak'; belge: string }, kim: Kullanici): Fis[] {
  if (kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'Şüpheli alacak karşılığını mali müşavir ayırır');
  const c = cariOku(depo, g.cariKodu);
  if (!c?.alacakHesabi) throw new DefterHatasi('BULUNAMADI', 'Müşteri carisi yok');
  const bakiye = cariBakiyesi(depo.fisler(), c, g.tarih).alacak;
  if (g.tutar <= 0n || g.tutar > bakiye) throw new DefterHatasi('TUTAR', `Karşılık açık alacağı (${tlYaz(bakiye)} TL) aşamaz`);
  if (g.safha === 'protesto-kucuk-alacak') {
    const sinir = VUK_TUTARLARI.gecerli(g.tarih).deger.supheliAlacakSiniri;
    // Sınır alacağın kendisi içindir; büyük alacak parça parça ayrılarak sınırın altına sokulamaz.
    if (g.tutar > sinir || bakiye > sinir) throw new DefterHatasi('SINIR', `Dava/icra olmadan karşılık yalnız ${tlYaz(sinir)} TL'yi aşmayan alacak için ayrılır`);
  }
  if (!g.belge.trim()) throw new DefterHatasi('BELGE', 'Dava/icra/protesto belgesi bilgisi zorunlu');
  return depo.islemde(() => [
    defter.kaydet({ tarih: g.tarih, aciklama: `Şüpheli alacağa aktarım · ${c.unvan} · ${g.safha}`, kaynakBelge: g.belge, satirlar: [{ hesap: '128', borc: g.tutar, alacak: 0n }, { hesap: c.alacakHesabi!, borc: 0n, alacak: g.tutar }] }, kim),
    defter.kaydet({ tarih: g.tarih, aciklama: `Şüpheli alacak karşılığı · ${c.unvan}`, kaynakBelge: g.belge, satirlar: [{ hesap: '654', borc: g.tutar, alacak: 0n }, { hesap: '129', borc: 0n, alacak: g.tutar }] }, kim),
  ]);
}
