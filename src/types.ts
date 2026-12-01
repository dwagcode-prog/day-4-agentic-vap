export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export type Difficulty = 'relaxed' | 'classic' | 'fast';

export type WallMode = 'solid' | 'wrap';

export type MatchMode = 'solo' | '2p' | '1p_bots' | '2p_bots';

export type GameStatus = 'idle' | 'playing' | 'paused' | 'won' | 'gameover';

export type FoodSource = 'regular' | 'dropped';

export interface FoodItem {
  readonly x: number;
  readonly y: number;
  readonly source: FoodSource;
  readonly color?: string;
}

export interface HumanHazard {
  readonly id: string;
  readonly position: Point;
  readonly facing: Direction;
}

export interface SnakePlayer {
  readonly id: string;
  readonly name: string;
  readonly slotIndex: number;
  readonly isBot: boolean;
  readonly alive: boolean;
  readonly segments: readonly Point[];
  readonly direction: Direction;
  readonly directionQueue: readonly Direction[];
  readonly score: number;
}

export interface GameConfig {
  readonly gridSize: number;
  readonly difficulty: Difficulty;
  readonly matchMode: MatchMode;
  readonly targetScore: number | null;
  readonly progressiveSpeed: boolean;
  readonly wallMode: WallMode;
  readonly treeCount: number;
  readonly humanCount: number;
}

export interface SnakeTheme {
  readonly name: string;
  readonly headHue: number;
  readonly headColor: string;
  readonly bodyStartColor: string;
  readonly bodyEndColor: string;
  readonly glowColor: string;
  readonly eyeColor: string;
}

export interface GameState {
  readonly config: GameConfig;
  readonly status: GameStatus;
  readonly tickCount: number;
  readonly snakes: readonly SnakePlayer[];
  readonly foods: readonly FoodItem[];
  readonly trees: readonly Point[];
  readonly humans: readonly HumanHazard[];
  readonly gameNumber: number;
  readonly pauseStartedAtMs: number | null;
  readonly totalPausedMs: number;
  readonly penalizedPauseMinutes: number;
  readonly endlessAfterWin: boolean;
  readonly winnerIds: readonly string[];
  readonly winReason: 'goal' | 'last_standing' | 'board_full' | null;
}

export type RngFn = () => number;
