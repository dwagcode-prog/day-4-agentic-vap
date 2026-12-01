import type {
  Difficulty,
  Direction,
  GameConfig,
  GameState,
  Point,
  RngFn,
} from './types.ts';

export const DEFAULT_CONFIG: GameConfig = {
  gridSize: 20,
  difficulty: 'classic',
  targetScore: 20,
  progressiveSpeed: true,
  wallMode: 'solid',
};

export const DIFFICULTY_BASE_TICK_MS: Record<Difficulty, number> = {
  relaxed: 165,
  classic: 120,
  fast: 85,
};

export const DIRECTION_VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE_DIRECTION: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const MAX_DIRECTION_QUEUE = 2;
export const PAUSE_PENALTY_INTERVAL_MS = 60_000;
const MIN_TICK_MS = 55;

export function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Picks a random unoccupied cell on the grid, or returns null when the board is full.
 */
export function spawnFood(
  gridSize: number,
  snake: readonly Point[],
  rng: RngFn = Math.random,
): Point | null {
  const occupied = new Set(snake.map((segment) => `${segment.x},${segment.y}`));
  const freeCells: Point[] = [];

  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (!occupied.has(`${x},${y}`)) {
        freeCells.push({ x, y });
      }
    }
  }

  if (freeCells.length === 0) {
    return null;
  }

  const index = Math.min(freeCells.length - 1, Math.floor(rng() * freeCells.length));
  return freeCells[index];
}

/**
 * Creates a fresh game state. Incrementing `gameNumber` ensures each new game gets a new snake palette.
 */
export function createInitialState(
  configOverrides: Partial<GameConfig> = {},
  options: {
    readonly gameNumber?: number;
    readonly autoStart?: boolean;
    readonly rng?: RngFn;
  } = {},
): GameState {
  const config: GameConfig = { ...DEFAULT_CONFIG, ...configOverrides };
  const centerY = Math.floor(config.gridSize / 2);
  const centerX = Math.floor(config.gridSize / 2);

  const snake: Point[] = [
    { x: centerX, y: centerY },
    { x: centerX - 1, y: centerY },
    { x: centerX - 2, y: centerY },
  ];

  const food = spawnFood(config.gridSize, snake, options.rng);

  return {
    config,
    status: options.autoStart ? 'playing' : 'idle',
    snake,
    direction: 'right',
    directionQueue: [],
    food,
    score: 0,
    gameNumber: options.gameNumber ?? 1,
    pauseStartedAtMs: null,
    totalPausedMs: 0,
    penalizedPauseMinutes: 0,
    endlessAfterWin: false,
    winReason: null,
  };
}

/**
 * Buffers up to two upcoming turns while blocking 180-degree reversals.
 */
export function queueDirection(state: GameState, nextDirection: Direction): GameState {
  if (state.status !== 'playing' && state.status !== 'idle') {
    return state;
  }

  const lastPlannedDirection =
    state.directionQueue.length > 0
      ? state.directionQueue[state.directionQueue.length - 1]
      : state.direction;

  if (
    nextDirection === lastPlannedDirection ||
    OPPOSITE_DIRECTION[lastPlannedDirection] === nextDirection
  ) {
    return state;
  }

  if (state.directionQueue.length >= MAX_DIRECTION_QUEUE) {
    return state;
  }

  return {
    ...state,
    directionQueue: [...state.directionQueue, nextDirection],
  };
}

/**
 * Advances the simulation by one discrete grid tick.
 */
export function stepGame(state: GameState, rng: RngFn = Math.random): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  const [queuedDirection, ...remainingQueue] = state.directionQueue;
  const direction = queuedDirection ?? state.direction;
  const vector = DIRECTION_VECTORS[direction];
  const currentHead = state.snake[0];
  const gridSize = state.config.gridSize;

  let nextX = currentHead.x + vector.x;
  let nextY = currentHead.y + vector.y;

  if (state.config.wallMode === 'wrap') {
    nextX = (nextX + gridSize) % gridSize;
    nextY = (nextY + gridSize) % gridSize;
  } else if (nextX < 0 || nextX >= gridSize || nextY < 0 || nextY >= gridSize) {
    return {
      ...state,
      status: 'gameover',
      direction,
      directionQueue: remainingQueue,
    };
  }

  const nextHead: Point = { x: nextX, y: nextY };
  const willEat = state.food !== null && pointsEqual(nextHead, state.food);
  const bodyToCheck = willEat ? state.snake : state.snake.slice(0, -1);

  if (bodyToCheck.some((segment) => pointsEqual(segment, nextHead))) {
    return {
      ...state,
      status: 'gameover',
      direction,
      directionQueue: remainingQueue,
    };
  }

  const nextSnake = willEat
    ? [nextHead, ...state.snake]
    : [nextHead, ...state.snake.slice(0, -1)];
  const nextScore = willEat ? state.score + 1 : state.score;

  if (!willEat) {
    return {
      ...state,
      snake: nextSnake,
      direction,
      directionQueue: remainingQueue,
    };
  }

  const nextFood = spawnFood(gridSize, nextSnake, rng);
  if (nextFood === null) {
    return {
      ...state,
      status: 'won',
      winReason: 'board_full',
      snake: nextSnake,
      direction,
      directionQueue: remainingQueue,
      food: null,
      score: nextScore,
    };
  }

  const reachedGoal =
    !state.endlessAfterWin &&
    state.config.targetScore !== null &&
    nextScore >= state.config.targetScore;

  return {
    ...state,
    status: reachedGoal ? 'won' : 'playing',
    winReason: reachedGoal ? 'goal' : state.winReason,
    snake: nextSnake,
    direction,
    directionQueue: remainingQueue,
    food: nextFood,
    score: nextScore,
  };
}

/**
 * Resumes play in endless mode after reaching a score goal.
 */
export function continueEndless(state: GameState, rng: RngFn = Math.random): GameState {
  if (state.status !== 'won' || state.winReason !== 'goal') {
    return state;
  }

  const food = state.food ?? spawnFood(state.config.gridSize, state.snake, rng);
  if (food === null) {
    return state;
  }

  return {
    ...state,
    status: 'playing',
    endlessAfterWin: true,
    winReason: null,
    food,
  };
}

/**
 * Computes total pause milliseconds accumulated so far, including an active pause session.
 */
export function getTotalPausedMs(state: GameState, nowMs: number): number {
  if (state.status !== 'paused' || state.pauseStartedAtMs === null) {
    return state.totalPausedMs;
  }
  return state.totalPausedMs + Math.max(0, nowMs - state.pauseStartedAtMs);
}

/**
 * Deducts 1 point from the score for each full minute spent paused, clamped at 0.
 */
export function applyPauseDecay(state: GameState, nowMs: number): GameState {
  if (state.status !== 'paused' || state.pauseStartedAtMs === null) {
    return state;
  }

  const cumulativePausedMs = getTotalPausedMs(state, nowMs);
  const completedMinutes = Math.floor(cumulativePausedMs / PAUSE_PENALTY_INTERVAL_MS);

  if (completedMinutes <= state.penalizedPauseMinutes) {
    return state;
  }

  const penaltyPoints = completedMinutes - state.penalizedPauseMinutes;
  return {
    ...state,
    score: Math.max(0, state.score - penaltyPoints),
    penalizedPauseMinutes: completedMinutes,
  };
}

/**
 * Toggles between playing and paused while tracking pause duration and score decay.
 */
export function togglePause(state: GameState, nowMs: number): GameState {
  if (state.status === 'playing') {
    return {
      ...state,
      status: 'paused',
      pauseStartedAtMs: nowMs,
    };
  }

  if (state.status === 'paused') {
    const decayed = applyPauseDecay(state, nowMs);
    const totalPausedMs = getTotalPausedMs(decayed, nowMs);
    return {
      ...decayed,
      status: 'playing',
      pauseStartedAtMs: null,
      totalPausedMs,
    };
  }

  return state;
}

/**
 * Returns the active tick interval in milliseconds for the current difficulty and score.
 */
export function getTickIntervalMs(state: GameState): number {
  const baseMs = DIFFICULTY_BASE_TICK_MS[state.config.difficulty];
  if (!state.config.progressiveSpeed) {
    return baseMs;
  }
  return Math.max(MIN_TICK_MS, baseMs - state.score * 2);
}
