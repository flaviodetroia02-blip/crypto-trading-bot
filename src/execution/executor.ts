import { randomUUID } from 'node:crypto';

export type AccountMode = 'REAL' | 'DEMO';
export type TradeSide = 'BUY' | 'SELL';

export interface Position {
  id: string;
  userId: string;
  mode: AccountMode;
  symbol: string;
  side: TradeSide;
  entryPrice: number;
  quantity: number;
  stopLoss: number;
  takeProfit: number;
  currentPrice: number;
  openedAt: Date;
  isOpen: boolean;
}

export interface Trade {
  id: string;
  userId: string;
  mode: AccountMode;
  symbol: string;
  side: TradeSide;
  entryPrice: number;
  exitPrice?: number;
  quantity: number;
  sizeUsdt: number;
  feeUsdt: number;
  stopLoss: number;
  takeProfit: number;
  realizedPnl?: number;
  pnlPercent?: number;
  status: 'OPEN' | 'CLOSED';
  openedAt: Date;
  closedAt?: Date;
}

export interface PositionStore {
  savePosition(position: Position): Promise<void>;
  findOpenPosition(userId: string, mode: AccountMode, symbol: string): Promise<Position | null>;
  findOpenPositions(userId: string, mode: AccountMode): Promise<Position[]>;
  closePosition(positionId: string, exitPrice: number): Promise<void>;
  saveTrade(trade: Trade): Promise<void>;
}

export class InMemoryPositionStore implements PositionStore {
  private positions = new Map<string, Position>();
  private trades = new Map<string, Trade>();

  async savePosition(position: Position): Promise<void> {
    this.positions.set(position.id, position);
  }
  async findOpenPosition(userId: string, mode: AccountMode, symbol: string): Promise<Position | null> {
    for (const p of this.positions.values()) {
      if (p.userId === userId && p.mode === mode && p.symbol === symbol && p.isOpen) return p;
    }
    return null;
  }
  async findOpenPositions(userId: string, mode: AccountMode): Promise<Position[]> {
    return Array.from(this.positions.values()).filter(
      (p) => p.userId === userId && p.mode === mode && p.isOpen,
    );
  }
  async closePosition(positionId: string, exitPrice: number): Promise<void> {
    const p = this.positions.get(positionId);
    if (p) {
      p.isOpen = false;
      p.currentPrice = exitPrice;
    }
  }
  async saveTrade(trade: Trade): Promise<void> {
    this.trades.set(trade.id, trade);
  }
}

export interface ExecuteParams {
  userId: string;
  symbol: string;
  azione: 'BUY' | 'SELL' | 'CLOSE';
  price: number;
  sizeUsdt: number;
  stopLoss?: number;
  takeProfit?: number;
}

export class Executor {
  constructor(
    private mode: AccountMode,
    private store: PositionStore,
  ) {}

  async execute(params: ExecuteParams): Promise<Trade | null> {
    const { userId, symbol, azione, price, sizeUsdt, stopLoss, takeProfit } = params;

    if (azione === 'CLOSE') {
      return this.closePosition(userId, symbol, price);
    }

    const side: TradeSide = azione === 'BUY' ? 'BUY' : 'SELL';
    const slippage = this.mode === 'DEMO' ? price * (Math.random() * 0.001) : 0;
    const execPrice = side === 'BUY' ? price + slippage : price - slippage;
    const fee = sizeUsdt * 0.001;
    const quantity = (sizeUsdt - fee) / execPrice;

    const now = new Date();
    const trade: Trade = {
      id: randomUUID(),
      userId,
      mode: this.mode,
      symbol,
      side,
      entryPrice: execPrice,
      quantity,
      sizeUsdt,
      feeUsdt: fee,
      stopLoss: stopLoss!,
      takeProfit: takeProfit!,
      status: 'OPEN',
      openedAt: now,
    };
    await this.store.saveTrade(trade);
    await this.store.savePosition({
      id: randomUUID(),
      userId,
      mode: this.mode,
      symbol,
      side,
      entryPrice: execPrice,
      quantity,
      stopLoss: stopLoss!,
      takeProfit: takeProfit!,
      currentPrice: execPrice,
      openedAt: now,
      isOpen: true,
    });

    return trade;
  }

  private async closePosition(userId: string, symbol: string, exitPrice: number): Promise<Trade | null> {
    const position = await this.store.findOpenPosition(userId, this.mode, symbol);
    if (!position) return null;

    const realizedPnl =
      position.side === 'BUY'
        ? (exitPrice - position.entryPrice) * position.quantity
        : (position.entryPrice - exitPrice) * position.quantity;
    const pnlPercent = (realizedPnl / (position.entryPrice * position.quantity)) * 100;

    await this.store.closePosition(position.id, exitPrice);

    const trade: Trade = {
      id: randomUUID(),
      userId,
      mode: this.mode,
      symbol,
      side: position.side,
      entryPrice: position.entryPrice,
      exitPrice,
      quantity: position.quantity,
      sizeUsdt: position.entryPrice * position.quantity,
      feeUsdt: 0,
      stopLoss: position.stopLoss,
      takeProfit: position.takeProfit,
      realizedPnl,
      pnlPercent,
      status: 'CLOSED',
      openedAt: position.openedAt,
      closedAt: new Date(),
    };
    await this.store.saveTrade(trade);
    return trade;
  }
}