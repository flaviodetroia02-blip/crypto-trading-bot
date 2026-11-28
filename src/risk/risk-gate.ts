export interface RiskLimits {
  riskPerTradePct: number;
  maxPositions: number;
  maxDailyLossPct: number;
  maxConsecutiveLosses: number;
  minRiskReward: number;
}

export interface GateState {
  dailyPnlPct: number;
  consecutiveLosses: number;
  openPositions: number;
  tradesToday: number;
}

export interface ProposedDecision {
  azione: string;
  size_usdt: number;
  stop_loss: number;
  take_profit: number;
  prezzo_esecuzione: number;
}

export interface GateVerdict {
  approved: boolean;
  reason?: string;
  adjustedSizeUsdt?: number;
}

export const DEFAULT_LIMITS: RiskLimits = {
  riskPerTradePct: 2.0,
  maxPositions: 2,
  maxDailyLossPct: 6.0,
  maxConsecutiveLosses: 5,
  minRiskReward: 2.0,
};

export class RiskGate {
  private killSwitchActive = false;

  constructor(private limits: RiskLimits = DEFAULT_LIMITS) {}

  activateKillSwitch(reason: string): void {
    this.killSwitchActive = true;
    console.error(`[KILL-SWITCH] Attivato: ${reason}`);
  }

  isKillSwitchActive(): boolean {
    return this.killSwitchActive;
  }

  evaluate(decision: ProposedDecision, capital: number, state: GateState): GateVerdict {
    if (this.killSwitchActive) {
      return { approved: false, reason: 'Kill-switch attivo' };
    }
    if (decision.azione === 'HOLD') {
      return { approved: true };
    }
    if (decision.azione !== 'BUY' && decision.azione !== 'SELL') {
      return { approved: true }; // CLOSE, UPDATE_SL sempre permessi
    }

    if (state.openPositions >= this.limits.maxPositions) {
      return { approved: false, reason: `Massimo posizioni aperte (${this.limits.maxPositions}) raggiunto` };
    }
    if (state.dailyPnlPct <= -this.limits.maxDailyLossPct) {
      this.activateKillSwitch('Perdita giornaliera massima superata');
      return { approved: false, reason: 'Kill-switch: perdita giornaliera massima' };
    }
    if (state.consecutiveLosses >= this.limits.maxConsecutiveLosses) {
      return { approved: false, reason: `Massime perdite consecutive (${this.limits.maxConsecutiveLosses}) raggiunte` };
    }
    if (!decision.stop_loss || !decision.take_profit) {
      return { approved: false, reason: 'Stop-loss e take-profit obbligatori' };
    }
    const entry = decision.prezzo_esecuzione;
    if (entry <= 0) {
      return { approved: false, reason: 'Prezzo di esecuzione non valido' };
    }
    const stopDistancePct = Math.abs(entry - decision.stop_loss) / entry;
    if (stopDistancePct < 0.002) {
      return { approved: false, reason: 'Stop-loss troppo vicino (rischio slippage)' };
    }
    const reward = Math.abs(decision.take_profit - entry);
    const risk = Math.abs(entry - decision.stop_loss);
    if (risk === 0) {
      return { approved: false, reason: 'Rischio nullo' };
    }
    const rr = reward / risk;
    if (rr < this.limits.minRiskReward) {
      return { approved: false, reason: `R:R ${rr.toFixed(2)} inferiore a ${this.limits.minRiskReward}` };
    }
    const riskBudgetUsdt = capital * (this.limits.riskPerTradePct / 100);
    const maxSizeFromRisk = riskBudgetUsdt / stopDistancePct;
    const adjustedSize = Math.min(decision.size_usdt, maxSizeFromRisk);
    if (adjustedSize < 10) {
      return { approved: false, reason: 'Size troppo piccola dopo aggiustamento rischio' };
    }
    return { approved: true, adjustedSizeUsdt: adjustedSize };
  }
}