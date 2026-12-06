import Anthropic from '@anthropic-ai/sdk';
import { ASISTAN_AYARI, type YapayZekaIstemcisi } from './asistan.ts';

/**
 * Anthropic (Claude) bağlayıcısı (hizmet: asistan.sohbet). Resmî SDK ile yazıldı.
 *
 * - Anahtar koda ve veritabanına yazılmaz: SDK ortamdan okur (ANTHROPIC_API_KEY ya da `ant auth login` profili).
 * - Bu istemci yalnız asistanaSor içinden çağrılır; orada maskeleme ve işletme sahibinin yurt dışı aktarım onayı
 *   (KVKK 9) zaten kontrol edilir. Onay olmadan bu sınıfa hiçbir metin ulaşmaz.
 * - Model güvenlik nedeniyle cevabı reddederse (stop_reason "refusal") sunucu tarafında yedek modele geçilir
 *   (fallbacks: "default"); yine de reddedilirse hata atılır ve asistan yerel cevaba döner.
 */
export interface AnthropicAyari {
  model?: string;
  /** low | medium | high | xhigh | max. Opus 5.5'te varsayılan medium; muhasebe cevabı için high. */
  efor?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Test ve özel ağ ayarları için SDK seçenekleri (ör. fetch, baseURL, timeout). */
  istemciSecenekleri?: ConstructorParameters<typeof Anthropic>[0];
}

export class AnthropicIstemcisi implements YapayZekaIstemcisi {
  readonly ad: string;
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly efor: NonNullable<AnthropicAyari['efor']>;

  constructor(ayar: AnthropicAyari = {}) {
    this.model = ayar.model ?? ASISTAN_AYARI.model;
    this.efor = ayar.efor ?? 'high';
    this.ad = `Anthropic ${this.model}`;
    this.client = new Anthropic(ayar.istemciSecenekleri);
  }

  async tamamla(g: { sistem: string; mesajlar: { rol: 'kullanici' | 'asistan'; metin: string }[]; enCokToken: number }): Promise<string> {
    const messages: Anthropic.Beta.BetaMessageParam[] = g.mesajlar.map(m => ({ role: m.rol === 'kullanici' ? 'user' : 'assistant', content: m.metin }));
    const cevap = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: g.enCokToken,
      system: g.sistem,
      messages,
      thinking: { type: 'adaptive' },
      output_config: { effort: this.efor },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (cevap.stop_reason === 'refusal') throw new Error(`Model cevap vermeyi reddetti${cevap.stop_details?.category ? ` (${cevap.stop_details.category})` : ''}`);
    const metin = cevap.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim();
    if (!metin) throw new Error(cevap.stop_reason === 'max_tokens' ? 'Cevap uzunluk sınırında kesildi' : 'Boş cevap');
    return cevap.stop_reason === 'max_tokens' ? `${metin}\n\n(Cevap uzunluk sınırında kesildi.)` : metin;
  }
}
