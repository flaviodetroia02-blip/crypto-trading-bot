import OpenAI from 'openai';
import { z } from 'zod';

const DecisionSchema = z.object({
  timestamp: z.string(),
  modalita_conto: z.enum(['REAL', 'DEMO']),
  analisi_mercato: z.object({
    trend_dominante: z.enum(['BULLISH', 'BEARISH', 'LATERALE']),
    volatilita: z.enum(['BASSA', 'MEDIA', 'ALTA']),
    sintesi_ragionamento: z.string(),
  }),
  apprendimento_storico: z.object({
    errori_rilevati: z.string(),
    adattamento_applicato: z.string(),
  }),
  decisione: z.object({
    azione: z.enum(['BUY', 'SELL', 'CLOSE', 'UPDATE_SL', 'HOLD']),
    asset_comprato: z.string(),
    asset_venduto: z.string(),
    quantita_asset: z.number(),
    confidenza: z.number().min(0).max(100),
    prezzo_esecuzione: z.number(),
    size_usdt: z.number(),
    percentuale_capitale: z.number(),
    stop_loss: z.number(),
    take_profit: z.number(),
    risk_reward_ratio: z.string(),
  }),
  dettaglio_operazione: z.object({
    riepilogo_scambio: z.string(),
    motivazione_dettagliata: z.string(),
    profitto_perdita: z.object({
      stato: z.enum(['REALIZZATO', 'POTENZIALE', 'NESSUNO']),
      pnl_usdt: z.number(),
      pnl_percentuale: z.number(),
      profitto_potenziale_tp_usdt: z.number(),
      perdita_massima_sl_usdt: z.number(),
    }),
  }),
});

export type DeepSeekDecision = z.infer<typeof DecisionSchema>;

export class DeepSeekClient {
  private client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://api.groq.com/openai/v1',
    });
  }

  async ask(systemPrompt: string, userPayload: unknown): Promise<DeepSeekDecision> {
    const model = process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile';

    const completion = await this.client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(userPayload) },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 4096,
      temperature: 0.2,
    });

    if (completion.choices.length === 0) {
      throw new Error('Groq non ha restituito scelte');
    }
    const choice = completion.choices[0];
    if (choice.finish_reason !== 'stop') {
      throw new Error(`Risposta Groq incompleta: ${choice.finish_reason}`);
    }
    const raw = choice.message.content;
    if (!raw || raw.trim().length === 0) {
      throw new Error('Groq ha restituito content vuoto');
    }
    const parsed: unknown = JSON.parse(raw);
    return DecisionSchema.parse(parsed);
  }
}