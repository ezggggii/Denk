import type { Kullanici } from '../cekirdek/defter.ts';
import type { TamDepo } from '../depo/sqlite.ts';
import type { AnahtarCifti } from '../bulut/sifre.ts';
import { belgeYukle } from './okuyucu.ts';
import { belgeEkle } from './kuyruk.ts';
import { gelenAc } from './whatsapp.ts';

/** Sunucuya bağlanan cihaz için gelen kutusu istemcisi (BulutIstemci'nin whatsapp uçları). */
export interface GelenIstemcisi {
  waGelenler(): Promise<{ id: string; zaman: string; veri: Buffer; zarf: Buffer }[]>;
  waGelenSil(id: string): Promise<unknown>;
}

/**
 * Cihazda ya da bulut çalışanında: gelen kutusundaki WhatsApp belgelerini açıp onay kuyruğuna (kanal 'whatsapp') alır,
 * alınanı sunucudan siler. Açılamayan kayıt (eski cihaz anahtarı, bozuk veri) kutuda bırakılır, hata sayılır.
 */
export async function whatsappGelenAl(depo: TamDepo, istemci: GelenIstemcisi, firmaId: string, cift: AnahtarCifti, kim: Kullanici, zaman = new Date()): Promise<{ alinan: number; hatali: number }> {
  let alinan = 0, hatali = 0;
  for (const g of await istemci.waGelenler()) {
    let acik;
    try { acik = gelenAc(firmaId, g, cift); } catch { hatali++; continue; }
    // Aynı mesaj iki kez gelmesin (silme yanıtı kaybolursa): mesaj kimliği kartla tutulur.
    if (!depo.kart('whatsapp-alinan', acik.bilgi.mesajId)) {
      const g = { dosyaAdi: acik.bilgi.dosyaAdi, kanal: 'whatsapp' as const, gonderen: `WhatsApp …${acik.bilgi.gonderenSon4}` };
      try { await belgeYukle(depo, { ...g, veri: acik.veri }, kim, zaman); }
      catch (e) {
        // Okunamayan dosya da kuyruğa düşer (elle girilir); yoksa her turda yeniden denenip kutuda takılı kalırdı.
        const b = belgeEkle(depo, g, zaman);
        b.uyarilar.push(`Dosya okunamadı: ${(e as Error).message}`); depo.kartYaz('kuyruk', b.id, b);
      }
      depo.kartYaz('whatsapp-alinan', acik.bilgi.mesajId, { zaman: zaman.toISOString() });
    }
    await istemci.waGelenSil(g.id);
    alinan++;
  }
  return { alinan, hatali };
}
