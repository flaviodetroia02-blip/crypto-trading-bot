import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  Position,
  PositionStore,
  Trade,
  AccountMode,
} from './executor';

export class FilePositionStore implements PositionStore {
  private positionsFile: string;
  private tradesFile: string;
  private ready: Promise<void>;

  constructor(dataDir = './data') {
    this.positionsFile = path.join(dataDir, 'positions.json');
    this.tradesFile = path.join(dataDir, 'trades.json');
    this.ready = fs.mkdir(dataDir, { recursive: true }).then(() => undefined);
  }

  private async readJson<T>(file: string): Promise<T[]> {
    try {
      const raw = await fs.readFile(file, 'utf-8');
      return JSON.parse(raw) as T[];
    } catch (err: any) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  private async writeJson<T>(file: string, data: T[]): Promise<void> {
    await fs.writeFile(file, JSON.stringify(data, null, 2), 'utf-8');
  }

  async savePosition(position: Position): Promise<void> {
    await this.ready;
    const positions = await this.readJson<Position>(this.positionsFile);
    positions.push(position);
    await this.writeJson(this.positionsFile, positions);
  }

  async findOpenPosition(
    userId: string,
    mode: AccountMode,
    symbol: string,
  ): Promise<Position | null> {
    await this.ready;
    const positions = await this.readJson<Position>(this.positionsFile);
    const found = positions.find(
      (p) =>
        p.userId === userId &&
        p.mode === mode &&
        p.symbol === symbol &&
        p.isOpen,
    );
    if (!found) return null;
    return { ...found, openedAt: new Date(found.openedAt) };
  }

  async findOpenPositions(
    userId: string,
    mode: AccountMode,
  ): Promise<Position[]> {
    await this.ready;
    const positions = await this.readJson<Position>(this.positionsFile);
    return positions
      .filter((p) => p.userId === userId && p.mode === mode && p.isOpen)
      .map((p) => ({ ...p, openedAt: new Date(p.openedAt) }));
  }

  async closePosition(positionId: string, exitPrice: number): Promise<void> {
    await this.ready;
    const positions = await this.readJson<Position>(this.positionsFile);
    const idx = positions.findIndex((p) => p.id === positionId);
    if (idx === -1) return;
    positions[idx] = {
      ...positions[idx],
      isOpen: false,
      currentPrice: exitPrice,
    };
    await this.writeJson(this.positionsFile, positions);
  }

  async saveTrade(trade: Trade): Promise<void> {
    await this.ready;
    const trades = await this.readJson<Trade>(this.tradesFile);
    trades.push(trade);
    await this.writeJson(this.tradesFile, trades);
  }
}