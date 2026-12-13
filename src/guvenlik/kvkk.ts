import { DefterHatasi, type Kullanici } from '../cekirdek/defter.ts';
import { SAKLAMA_SURELERI } from '../cekirdek/kurallar.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import { cariler } from '../kartlar/cari.ts';
import { personeller, type Personel } from '../bordro/bordro.ts';
import { bildir } from '../genel/bildirim.ts';
import { gunAyYil } from '../genel/tarih.ts';

/**
 * KVKK altyapısı (hizmet: ayar.guvenlik; mevzuat: KVKK).
 *
 * Programın tuttuğu kişisel verilerin envanteri (VERBİS kaydı ve aydınlatma metni hazırlığına girdi), ilgili kişi
 * başvurularının kaydı ve 30 günlük cevap süresi (KVKK 13), çalışan başvuruları ve veri ihlali kaydı (Kurul'a 72 saat).
 *
 * Önemli sınırlar (avukat teyidi bekliyor, araştırma 10):
 *  - Aşağıdaki hukuki sebepler ve saklama gerekçeleri taslaktır; aydınlatma metni, VERBİS kaydı ve yurt dışı aktarım için
 *    standart sözleşme KVKK avukatıyla hazırlanacak. Program metin üretmez, envanteri verir.
 *  - Muhasebe kaydında yer alan veri yasal saklama süresi dolmadan silinmez (VUK 253, TTK 82, 5510); başvurana gerekçesiyle
 *    bildirilir, süre dolunca anonimleştirilir.
 */
export interface EnvanterKalemi {
  kategori: 'musteri-tedarikci' | 'calisan' | 'asistan-gunlugu';
  kisiSayisi: number;
  alanlar: string[];
  amac: string;
  hukukiSebep: string;
  saklama: string;
  aktarilanlar: string[];
}

export function kvkkEnvanteri(depo: TamDepo, bugun: string): EnvanterKalemi[] {
  const s = SAKLAMA_SURELERI.gecerli(bugun).deger;
  const gercekKisi = cariler(depo, true).filter(c => c.kisiselVeri);
  const alanlar = new Set<string>(['ad soyad']);
  for (const c of gercekKisi) for (const [a, ad] of [['vergiNo', 'T.C. kimlik no'], ['adres', 'adres'], ['eposta', 'e-posta'], ['telefon', 'telefon'], ['iban', 'IBAN']] as const) if (c[a]) alanlar.add(ad);
  const per = personeller(depo);
  const gunluk = depo.kartlar('asistan-gunluk').length;
  return [
    { kategori: 'musteri-tedarikci', kisiSayisi: gercekKisi.length, alanlar: [...alanlar], amac: 'Fatura düzenleme, cari hesap ve muhasebe kaydı',
      hukukiSebep: 'Kanuni yükümlülük (KVKK 5/2-ç: VUK, TTK) ve sözleşmenin ifası (5/2-c). Taslak, avukat teyidi bekliyor.',
      saklama: `Son işlemin yılını izleyen yıldan itibaren ${s.ttk} yıl (TTK 82), sonra anonimleştirme`, aktarilanlar: ['GİB (e-Fatura, e-Arşiv)', 'özel entegratör', 'mali müşavir'] },
    { kategori: 'calisan', kisiSayisi: per.length, alanlar: ['ad soyad', 'T.C. kimlik no', 'işe giriş ve çıkış tarihi', 'ücret', 'engellilik durumu (özel nitelikli)'], amac: 'Bordro, SGK ve muhtasar yükümlülükleri',
      hukukiSebep: 'Kanuni yükümlülük (5/2-ç: 4857, 5510, GVK); engellilik bilgisi özel nitelikli veridir (KVKK 6), ayrıca değerlendirilmeli. Taslak, avukat teyidi bekliyor.',
      saklama: `İşten çıkışı izleyen yıldan itibaren ${s.sgk} yıl (5510), sonra anonimleştirme`, aktarilanlar: ['SGK', 'GİB (muhtasar)', 'mali müşavir', 'banka (ücret ödemesi)'] },
    { kategori: 'asistan-gunlugu', kisiSayisi: gunluk, alanlar: ['soru metni (T.C. kimlik no, IBAN, e-posta, telefon maskeli)'], amac: 'Asistan cevaplarının denetimi',
      hukukiSebep: 'Meşru menfaat (5/2-f). Taslak, avukat teyidi bekliyor.', saklama: 'Belirlenmedi: avukatla kararlaştırılacak',
      aktarilanlar: ['yapay zekâ sağlayıcısı (yalnız işletme sahibinin onayı ve yasal dayanak tamamlanınca; şu an kapalı)'] },
  ];
}

// ── İlgili kişi başvuruları (KVKK 11, 13) ──
export type BasvuruKonusu = 'bilgi' | 'duzeltme' | 'silme' | 'aktarim-bilgisi' | 'itiraz' | 'tazminat';
export interface KvkkBasvurusu {
  no: string; geldi: string; sonGun: string; basvuran: string; kanal: string; konu: BasvuruKonusu;
  iliski?: { tur: 'cari' | 'personel'; kod: string }; durum: 'acik' | 'cevaplandi'; cevap?: string; cevaplayan?: string; cevapTarihi?: string;
}
const BAS = 'kvkk-basvuru', IHLAL = 'kvkk-ihlal';
const gunEkle = (t: string, g: number) => new Date(Date.parse(`${t}T00:00:00Z`) + g * 86_400_000).toISOString().slice(0, 10);
const yetkili = (kim: Kullanici) => { if (kim.rol !== 'sahip' && kim.rol !== 'mali-musavir') throw new DefterHatasi('YETKI', 'KVKK işlemlerini işletme sahibi veya mali müşavir yapar'); };

/** Başvuruyu kaydeder; cevap süresi başvurunun alındığı günden itibaren en geç 30 gündür (KVKK 13/2). */
export function kvkkBasvuruKaydet(depo: TamDepo, g: Omit<KvkkBasvurusu, 'no' | 'sonGun' | 'durum'>, kim: Kullanici): KvkkBasvurusu {
  yetkili(kim);
  if (!g.basvuran.trim()) throw new DefterHatasi('BASVURU', 'Başvuran adı gerekli');
  const b: KvkkBasvurusu = { ...g, no: `KVKK-${String(depo.seriSonraki('kvkk-basvuru')).padStart(4, '0')}`, sonGun: gunEkle(g.geldi, 30), durum: 'acik' };
  depo.kartYaz(BAS, b.no, b);
  depo.denetimEkle({ zaman: `${g.geldi}T12:00:00.000Z`, kim: `${kim.ad} (${kim.rol})`, islem: 'KVKK başvurusu alındı', ayrinti: `${b.no} · ${g.konu}` });
  return b;
}
export function kvkkBasvuruCevapla(depo: TamDepo, no: string, cevap: string, tarih: string, kim: Kullanici): KvkkBasvurusu {
  yetkili(kim);
  const b = depo.kart<KvkkBasvurusu>(BAS, no);
  if (!b) throw new DefterHatasi('BULUNAMADI', 'Başvuru yok');
  if (b.durum === 'cevaplandi') throw new DefterHatasi('TEKRAR', 'Başvuru zaten cevaplandı');
  if (!cevap.trim()) throw new DefterHatasi('BASVURU', 'Cevap metni gerekli');
  const y: KvkkBasvurusu = { ...b, durum: 'cevaplandi', cevap, cevaplayan: `${kim.ad} (${kim.rol})`, cevapTarihi: tarih };
  depo.kartYaz(BAS, no, y);
  depo.denetimEkle({ zaman: `${tarih}T12:00:00.000Z`, kim: y.cevaplayan!, islem: 'KVKK başvurusu cevaplandı', ayrinti: `${no}${tarih > b.sonGun ? ' · SÜRE AŞILDI' : ''}` });
  return y;
}
export const kvkkBasvurulari = (depo: TamDepo, durum?: KvkkBasvurusu['durum']) => depo.kartlar<KvkkBasvurusu>(BAS).filter(b => !durum || b.durum === durum);

// ── Çalışan başvurusu ──
/** Çalışanın bilgi ya da silme talebi. Silme: işten çıkışı izleyen yıldan itibaren SGK saklama süresi dolmadan yapılmaz. */
export function personelKvkkBasvurusu(depo: TamDepo, kod: string, tur: 'bilgi' | 'silme', kim: Kullanici, bugun: string): { sonuc: string; veri?: Partial<Personel> } {
  yetkili(kim);
  const p = depo.kart<Personel>('personel', kod);
  if (!p) throw new DefterHatasi('BULUNAMADI', 'Personel yok');
  const kaydet = (s: string) => depo.denetimEkle({ zaman: `${bugun}T12:00:00.000Z`, kim: `${kim.ad} (${kim.rol})`, islem: `KVKK çalışan ${tur}`, ayrinti: `${kod} · ${s}` });
  if (tur === 'bilgi') { kaydet('bilgi verildi'); return { sonuc: 'Kayıtlı kişisel veriler', veri: { ad: p.ad, tckn: p.tckn, giris: p.giris, ...(p.cikis ? { cikis: p.cikis } : {}), brut: p.brut, ...(p.engelli !== undefined ? { engelli: p.engelli } : {}) } }; }
  if (!p.cikis) { kaydet('reddedildi, çalışma sürüyor'); return { sonuc: 'Çalışma ilişkisi sürdüğü için bordro ve SGK yükümlülükleri gereği silinemez' }; }
  const sure = SAKLAMA_SURELERI.gecerli(bugun).deger.sgk;
  const bitis = `${Number(p.cikis.slice(0, 4)) + sure + 1}-01-01`;
  if (bugun < bitis) { kaydet(`reddedildi, saklama ${bitis} tarihine kadar`); return { sonuc: `SGK ve vergi kayıtları için ${sure} yıllık yasal saklama süresi dolmadan silinemez; ${bitis} tarihinden sonra anonimleştirilecek` }; }
  depo.kartYaz<Personel>('personel', kod, { ...p, ad: `Anonim çalışan ${kod}`, tckn: '00000000000', engelli: undefined as unknown as boolean });
  kaydet('anonimleştirildi');
  return { sonuc: 'Kişisel veriler anonimleştirildi' };
}

// ── Veri ihlali ──
export interface VeriIhlali { no: string; tespit: string; sonBildirim: string; aciklama: string; etkilenenKisi?: number; kurulaBildirim?: string; kisilereBildirim?: string; kaydeden: string }
/** İhlali kaydeder; Kurul'a bildirim için son an tespitten itibaren 72 saattir (Kurul kararı 2019/10). */
export function veriIhlaliKaydet(depo: TamDepo, g: { tespit: string; aciklama: string; etkilenenKisi?: number }, kim: Kullanici): VeriIhlali {
  yetkili(kim);
  const t = Date.parse(g.tespit);
  if (Number.isNaN(t)) throw new DefterHatasi('TARIH', 'Tespit zamanı geçersiz (ISO tarih-saat)');
  const v: VeriIhlali = { no: `IHL-${String(depo.seriSonraki('kvkk-ihlal')).padStart(3, '0')}`, tespit: new Date(t).toISOString(), sonBildirim: new Date(t + 72 * 3_600_000).toISOString(), aciklama: g.aciklama, ...(g.etkilenenKisi !== undefined ? { etkilenenKisi: g.etkilenenKisi } : {}), kaydeden: `${kim.ad} (${kim.rol})` };
  depo.kartYaz(IHLAL, v.no, v);
  depo.denetimEkle({ zaman: v.tespit, kim: v.kaydeden, islem: 'KVKK veri ihlali kaydı', ayrinti: `${v.no} · Kurul bildirimi son an ${v.sonBildirim}` });
  return v;
}
export function ihlalBildirildi(depo: TamDepo, no: string, kime: 'kurul' | 'kisiler', zaman: string, kim: Kullanici) {
  yetkili(kim);
  const v = depo.kart<VeriIhlali>(IHLAL, no);
  if (!v) throw new DefterHatasi('BULUNAMADI', 'İhlal kaydı yok');
  depo.kartYaz<VeriIhlali>(IHLAL, no, { ...v, ...(kime === 'kurul' ? { kurulaBildirim: zaman } : { kisilereBildirim: zaman }) });
}
export const veriIhlalleri = (depo: TamDepo) => depo.kartlar<VeriIhlali>(IHLAL);

/** Süreli KVKK işlerini bildirim olarak üretir (uyarilariUret çağırır). */
export function kvkkUyarilari(depo: TamDepo, bugun: string, simdi = new Date(`${bugun}T12:00:00Z`)): number {
  let n = 0;
  for (const b of kvkkBasvurulari(depo, 'acik')) {
    const kalan = Math.round((Date.parse(b.sonGun) - Date.parse(bugun)) / 86_400_000);
    if (kalan <= 7 && bildir(depo, { anahtar: `kvkk:${b.no}:${kalan < 0 ? 'gecti' : 'yaklasti'}`, tur: 'kvkk', baslik: `KVKK başvurusu ${b.no} cevaplanmalı`, metin: kalan < 0 ? `30 günlük süre ${gunAyYil(b.sonGun)} tarihinde doldu` : `Son gün ${gunAyYil(b.sonGun)} (${kalan} gün)`, onem: kalan <= 2 ? 'kritik' : 'uyari', tarih: bugun, hizmet: 'ayar.guvenlik', sonTarih: b.sonGun })) n++;
  }
  for (const v of veriIhlalleri(depo).filter(x => !x.kurulaBildirim)) {
    if (bildir(depo, { anahtar: `ihlal:${v.no}`, tur: 'kvkk', baslik: `Veri ihlali ${v.no}: Kurul'a bildirim`, metin: `Son an ${v.sonBildirim}${Date.parse(v.sonBildirim) < simdi.getTime() ? ' (geçti)' : ''}`, onem: 'kritik', tarih: bugun, hizmet: 'ayar.guvenlik', sonTarih: v.sonBildirim.slice(0, 10) })) n++;
  }
  return n;
}
