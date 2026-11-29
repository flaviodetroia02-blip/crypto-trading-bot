import 'dotenv/config';
import express from 'express';
import { promises as fs } from 'node:fs';
import { FilePositionStore } from '../execution/file-store';
import { Executor } from '../execution/executor';

const app = express();
const PORT = 3001;
const SECRET = process.env.KILL_SWITCH_SECRET ?? '';
const LOCAL_USER_ID = 'local-user';
const DATA_DIR = './data';

const store = new FilePositionStore(DATA_DIR);
const executor = new Executor('DEMO', store);

if (!SECRET) {
  console.warn('⚠️  KILL_SWITCH_SECRET non impostato. Il kill-switch è disabilitato.');
}

app.post('/kill', async (req, res) => {
  if (!SECRET) {
    return res.status(503).json({ error: 'Kill-switch non configurato (manca KILL_SWITCH_SECRET)' });
  }
  const auth = req.headers['x-secret'];
  if (auth !== SECRET) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const positions = await store.findOpenPositions(LOCAL_USER_ID, 'DEMO');
  const closed: string[] = [];
  for (const p of positions) {
    const exitPrice = p.currentPrice || p.entryPrice;
    await executor.execute({
      userId: LOCAL_USER_ID,
      symbol: p.symbol,
      azione: 'CLOSE',
      price: exitPrice,
      sizeUsdt: p.entryPrice * p.quantity,
    });
    closed.push(p.symbol);
  }
  console.log(`[KILL-SWITCH] Chiuse ${closed.length} posizioni: ${closed.join(', ') || 'nessuna'}`);
  res.json({ status: 'killed', closedPositions: closed.length, symbols: closed });
});

app.get('/api/positions', async (_req, res) => {
  const positions = await store.findOpenPositions(LOCAL_USER_ID, 'DEMO');
  res.json(positions);
});

app.get('/api/trades', async (_req, res) => {
  try {
    const raw = await fs.readFile(`${DATA_DIR}/trades.json`, 'utf-8');
    res.json(JSON.parse(raw));
  } catch {
    res.json([]);
  }
});

app.get('/', (_req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8">
  <title>Crypto Bot Dashboard</title>
  <style>
    body { font-family: -apple-system, sans-serif; margin: 0; padding: 20px; background: #0f172a; color: #e2e8f0; }
    h1 { color: #38bdf8; }
    h2 { color: #94a3b8; margin-top: 30px; }
    .card { background: #1e293b; padding: 16px; border-radius: 8px; margin-bottom: 12px; }
    .kill { background: #dc2626; color: white; border: none; padding: 12px 24px; border-radius: 8px; font-size: 16px; cursor: pointer; }
    .kill:hover { background: #b91c1c; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 8px; text-align: left; border-bottom: 1px solid #334155; }
    .buy { color: #22c55e; }
    .sell { color: #ef4444; }
    .pnl-pos { color: #22c55e; }
    .pnl-neg { color: #ef4444; }
    .empty { color: #64748b; font-style: italic; }
  </style>
</head>
<body>
  <h1>🤖 Crypto Bot Dashboard</h1>
  <div class="card">
    <h2 style="margin-top:0">🛑 Kill-Switch</h2>
    <p>Chiude tutte le posizioni aperte. Richiede il secret.</p>
    <button class="kill" onclick="killSwitch()">CHIUDI TUTTE LE POSIZIONI</button>
    <div id="kill-result" style="margin-top:12px"></div>
  </div>

  <h2>📊 Posizioni Aperte</h2>
  <div class="card" id="positions">Caricamento...</div>

  <h2>📜 Storico Trade</h2>
  <div class="card" id="trades">Caricamento...</div>

  <script>
    async function loadPositions() {
      const res = await fetch('/api/positions');
      const positions = await res.json();
      const el = document.getElementById('positions');
      if (positions.length === 0) { el.innerHTML = '<p class="empty">Nessuna posizione aperta</p>'; return; }
      el.innerHTML = '<table><tr><th>Asset</th><th>Side</th><th>Entry</th><th>Qty</th><th>SL</th><th>TP</th></tr>' +
        positions.map(p => '<tr><td>' + p.symbol + '</td><td class="' + p.side.toLowerCase() + '">' + p.side + '</td><td>' + p.entryPrice.toFixed(2) + '</td><td>' + p.quantity.toFixed(6) + '</td><td>' + p.stopLoss.toFixed(2) + '</td><td>' + p.takeProfit.toFixed(2) + '</td></tr>').join('') + '</table>';
    }

    async function loadTrades() {
      const res = await fetch('/api/trades');
      const trades = await res.json();
      const el = document.getElementById('trades');
      if (trades.length === 0) { el.innerHTML = '<p class="empty">Nessun trade</p>'; return; }
      const recent = trades.slice(-10).reverse();
      el.innerHTML = '<table><tr><th>Data</th><th>Asset</th><th>Side</th><th>Entry</th><th>Exit</th><th>PnL</th><th>Status</th></tr>' +
        recent.map(t => {
          const pnl = t.realizedPnl ?? 0;
          const pnlClass = pnl >= 0 ? 'pnl-pos' : 'pnl-neg';
          return '<tr><td>' + new Date(t.openedAt).toLocaleString('it-IT') + '</td><td>' + t.symbol + '</td><td class="' + t.side.toLowerCase() + '">' + t.side + '</td><td>' + t.entryPrice.toFixed(2) + '</td><td>' + (t.exitPrice ? t.exitPrice.toFixed(2) : '—') + '</td><td class="' + pnlClass + '">' + pnl.toFixed(2) + ' USDT</td><td>' + t.status + '</td></tr>';
        }).join('') + '</table>';
    }

    async function killSwitch() {
      const secret = prompt('Inserisci il KILL_SWITCH_SECRET:');
      if (!secret) return;
      const res = await fetch('/kill', { method: 'POST', headers: { 'X-Secret': secret } });
      const data = await res.json();
      document.getElementById('kill-result').innerHTML = '<strong>' + (res.ok ? '✅' : '❌') + ' ' + JSON.stringify(data) + '</strong>';
      loadPositions();
      loadTrades();
    }

    loadPositions();
    loadTrades();
    setInterval(loadPositions, 5000);
  </script>
</body>
</html>`);
});

app.listen(PORT, () => {
  console.log(`\n🚀 Server avviato su http://localhost:${PORT}`);
  console.log(`   Dashboard: http://localhost:${PORT}`);
  console.log(`   Kill-switch: POST http://localhost:${PORT}/kill (header X-Secret)\n`);
});