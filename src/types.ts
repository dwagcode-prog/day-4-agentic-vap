export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export type Difficulty = 'relaxed' | 'classic' | 'fast';

export type WallMode = 'solid' | 'wrap';

export type GameStatus = 'idle' | 'playing' | 'paused' | 'won' | 'gameover';

export interface GameConfig {
  readonly gridSize: number;
  readonly difficulty: Difficulty;
  readonly targetScore: number | null;
  readonly progressiveSpeed: boolean;
  readonly wallMode: WallMode;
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
  readonly snake: readonly Point[];
  readonly direction: Direction;
  readonly directionQueue: readonly Direction[];
  readonly food: Point | null;
  readonly score: number;
  readonly gameNumber: number;
  readonly pauseStartedAtMs: number | null;
  readonly totalPausedMs: number;
  readonly penalizedPauseMinutes: number;
  readonly endlessAfterWin: boolean;
  readonly winReason: 'goal' | 'board_full' | null;
}

export type RngFn = () => number;

