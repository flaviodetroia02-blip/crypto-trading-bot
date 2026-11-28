import WebSocket from 'ws';
import { EventEmitter } from 'node:events';

export interface Kline {
  symbol: string;
  interval: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
}

export interface OrderBook {
  symbol: string;
  bids: [number, number][];
  asks: [number, number][];
}

export interface Ticker {
  symbol: string;
  lastPrice: number;
  priceChangePercent: number;
}

export class BinanceMarketStream extends EventEmitter {
  private ws: WebSocket | null = null;
  private readonly baseUrl = 'wss://stream.binance.com:9443/stream';
  private readonly subscriptions: string[];
  private shouldReconnect = true;

  constructor(symbols: string[]) {
    super();
    this.subscriptions = symbols.flatMap((s) => {
      const lower = s.toLowerCase();
      return [
        `${lower}@kline_15m`,
        `${lower}@kline_1h`,
        `${lower}@kline_4h`,
        `${lower}@kline_1d`,
        `${lower}@depth20@100ms`,
        `${lower}@ticker`,
      ];
    });
  }

  connect(): void {
    if (!this.shouldReconnect) return;
    const streams = this.subscriptions.join('/');
    this.ws = new WebSocket(`${this.baseUrl}?streams=${streams}`);

    this.ws.on('open', () => this.emit('connected'));
    this.ws.on('error', (err) => this.emit('error', err));
    this.ws.on('close', () => {
      this.emit('disconnected');
      if (this.shouldReconnect) setTimeout(() => this.connect(), 5_000);
    });

    this.ws.on('message', (data: Buffer) => {
      try {
        const msg: any = JSON.parse(data.toString());
        const stream: string = msg.stream;
        if (!stream) return;

        if (stream.includes('@kline')) {
          const k = msg.data.k;
          const kline: Kline = {
            symbol: k.s,
            interval: k.i,
            open: parseFloat(k.o),
            high: parseFloat(k.h),
            low: parseFloat(k.l),
            close: parseFloat(k.c),
            volume: parseFloat(k.v),
            closeTime: k.T,
          };
          this.emit('kline', kline);
        } else if (stream.includes('@depth')) {
          const orderbook: OrderBook = {
            symbol: msg.data.s,
            bids: msg.data.bids.slice(0, 10).map(([p, q]: [string, string]) => [parseFloat(p), parseFloat(q)]),
            asks: msg.data.asks.slice(0, 10).map(([p, q]: [string, string]) => [parseFloat(p), parseFloat(q)]),
          };
          this.emit('orderbook', orderbook);
        } else if (stream.includes('@ticker')) {
          const ticker: Ticker = {
            symbol: msg.data.s,
            lastPrice: parseFloat(msg.data.c),
            priceChangePercent: parseFloat(msg.data.P),
          };
          this.emit('ticker', ticker);
        }
      } catch (err) {
        this.emit('error', err);
      }
    });
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.ws?.close();
  }
}