import 'dotenv/config';
import { buildSystemPrompt } from './prompt';
import { DeepSeekClient } from './deepseek.client';

async function main(): Promise<void> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.error('ERRORE: GROQ_API_KEY non impostata nel file .env');
    process.exit(1);
  }

  console.log('=== TEST GROQ (gratuito) ===');
  console.log('Modello:', process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile');
  console.log('System prompt:', buildSystemPrompt().length, 'caratteri\n');

  const payload = {
    modalita_conto: 'DEMO',
    capitale_totale: 1000,
    obiettivo_utente: 'Bilanciato',
    posizioni_aperte: [],
    storico_operazioni: [],
    dati_mercato: {
      symbol: 'BTCUSDT',
      prezzo_attuale: 50000,
      timeframe: {
        '15m': { rsi: 58, macd_histogram: 0.5, ema20: 49900, ema50: 49700, ema200: 48500, atr: 300 },
        '1h':  { rsi: 62, macd_histogram: 1.2, ema20: 49800, ema50: 49500, ema200: 48000, atr: 800 },
        '4h':  { rsi: 55, macd_histogram: 2.5, ema20: 49500, ema50: 48800, ema200: 47000, atr: 1500 },
        '1d':  { rsi: 60, macd_histogram: 5.0, ema20: 48000, ema50: 46000, ema200: 44000, atr: 2500 },
      },
      volumi_24h_usdt: 1250000000,
      orderbook: { bid_top: 49995, ask_top: 50005, spread_bps: 2 },
      funding_rate: 0.01,
    },
    sentiment: {
      fear_greed_index: 65,
      notizie_recenti: ['ETF spot BTC approvato', 'Inflazione USA in calo'],
    },
  };

  console.log('Invio richiesta a Groq...\n');
  const t0 = Date.now();

  try {
    const client = new DeepSeekClient(apiKey);
    const decision = await client.ask(buildSystemPrompt(), payload);
    const elapsed = Date.now() - t0;

    console.log('✅ RISPOSTA VALIDA (validata con Zod)');
    console.log('Tempo:', elapsed, 'ms\n');
    console.log('--- DECISIONE ---');
    console.log('Azione:', decision.decisione.azione);
    console.log('Confidenza:', decision.decisione.confidenza, '/100');
    console.log('Size USDT:', decision.decisione.size_usdt);
    console.log('Stop-Loss:', decision.decisione.stop_loss);
    console.log('Take-Profit:', decision.decisione.take_profit);
    console.log('R:R:', decision.decisione.risk_reward_ratio);
    console.log('\nTrend:', decision.analisi_mercato.trend_dominante);
    console.log('Motivazione:', decision.dettaglio_operazione.motivazione_dettagliata);
  } catch (err) {
    console.error('❌ ERRORE:', err);
    process.exit(1);
  }
}

main();