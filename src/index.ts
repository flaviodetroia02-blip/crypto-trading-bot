import 'dotenv/config';
import { ema, rsi, atr, macd, bollinger } from './data/indicators';
import { BinanceMarketStream } from './data/binance.stream';
import { buildSystemPrompt } from './ai/prompt';
import { DeepSeekClient } from './ai/deepseek.client';
import { RiskGate, DEFAULT_LIMITS } from './risk/risk-gate';
import { Executor } from './execution/executor';
import { FilePositionStore } from './execution/file-store';

const LOCAL_USER_ID = 'local-user';

function sanityCheckIndicators(): void {
  const closes = [100, 101, 102, 101, 103, 104, 103, 105, 104, 106, 107, 105, 108, 109, 110];
  const highs = closes.map((c) => c + 1);
  const lows = closes.map((c) => c - 1);
  console.log('  RSI(14):', rsi(closes).toFixed(2));
  console.log('  EMA(5) ultimo:', ema(closes, 5).slice(-1)[0].toFixed(2));
  console.log('  ATR(14):', atr(highs, lows, closes).toFixed(2));
  console.log('  MACD:', macd(closes));
  console.log('  Bollinger:', bollinger(closes));
}

async function main(): Promise<void> {
  console.log('=== Crypto Trading Bot — FASE 6 (persistenza locale) ===');
  console.log('Modalità default: DEMO\n');

  console.log('[1] Indicatori tecnici');
  sanityCheckIndicators();

  console.log('\n[2] Risk Gate (test deterministico)');
  const gate = new RiskGate(DEFAULT_LIMITS);
  const goodVerdict = gate.evaluate(
    { azione: 'BUY', size_usdt: 100, stop_loss: 95, take_profit: 115, prezzo_esecuzione: 100 },
    10_000,
    { dailyPnlPct: 0, consecutiveLosses: 0, openPositions: 0, tradesToday: 0 },
  );
  console.log('  BUY valido ->', goodVerdict);

  const badVerdict = gate.evaluate(
    { azione: 'BUY', size_usdt: 100, stop_loss: 99.9, take_profit: 100.1, prezzo_esecuzione: 100 },
    10_000,
    { dailyPnlPct: 0, consecutiveLosses: 0, openPositions: 0, tradesToday: 0 },
  );
  console.log('  BUY con SL troppo vicino ->', badVerdict);

  console.log('\n[3] Executor DEMO con persistenza su file');
  const store = new FilePositionStore('./data');
  const executor = new Executor('DEMO', store);

  const before = await store.findOpenPositions(LOCAL_USER_ID, 'DEMO');
  console.log('  Posizioni aperte prima del test:', before.length);

  const trade = await executor.execute({
    userId: LOCAL_USER_ID,
    symbol: 'BTCUSDT',
    azione: 'BUY',
    price: 50_000,
    sizeUsdt: 100,
    stopLoss: 48_000,
    takeProfit: 54_000,
  });
  console.log('  Nuovo trade aperto e salvato:', trade?.id);

  const after = await store.findOpenPositions(LOCAL_USER_ID, 'DEMO');
  console.log('  Posizioni aperte dopo il test:', after.length);
  for (const p of after) {
    console.log(`   - ${p.symbol} ${p.side} qty=${p.quantity.toFixed(6)} entry=${p.entryPrice}`);
  }

  console.log('\n[4] DeepSeek');
  if (process.env.DEEPSEEK_API_KEY) {
    const client = new DeepSeekClient(process.env.DEEPSEEK_API_KEY);
    console.log('  Client DeepSeek pronto. System prompt:', buildSystemPrompt().length, 'caratteri.');
    void client;
  } else {
    console.log('  DEEPSEEK_API_KEY assente: client non istanziato (va bene per test locali).');
  }

  console.log('\n[5] Stream Binance');
  if (process.env.ENABLE_BINANCE_STREAM === '1') {
    const stream = new BinanceMarketStream(['BTCUSDT', 'ETHUSDT']);
    stream.on('kline', (k) => console.log('  [KLINE]', k.symbol, k.interval, 'close =', k.close));
    stream.on('error', (err) => console.error('  [STREAM ERR]', err));
    stream.connect();
    console.log('  Connesso. Ctrl+C per terminare.');
  } else {
    console.log('  Disabilitato (imposta ENABLE_BINANCE_STREAM=1 per attivarlo).');
  }
}

main().catch((err) => {
  console.error('Errore fatale:', err);
  process.exit(1);
});