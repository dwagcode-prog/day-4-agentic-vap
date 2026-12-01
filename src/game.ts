import { getSnakeTheme } from './colors.ts';
import type {
  Difficulty,
  Direction,
  FoodItem,
  GameConfig,
  GameState,
  HumanHazard,
  MatchMode,
  Point,
  RngFn,
  SnakePlayer,
} from './types.ts';

export const DEFAULT_CONFIG: GameConfig = {
  gridSize: 24,
  difficulty: 'classic',
  matchMode: '2p',
  targetScore: 20,
  progressiveSpeed: true,
  wallMode: 'solid',
  treeCount: 8,
  humanCount: 3,
};

export const DIFFICULTY_BASE_TICK_MS: Record<Difficulty, number> = {
  relaxed: 165,
  classic: 120,
  fast: 85,
};

export const ALL_DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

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
export const HUMAN_BITE_BONUS = 2;

export function pointKey(p: Point): string {
  return `${p.x},${p.y}`;
}

export function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function buildSnakeSegments(head: Point, direction: Direction, length = 3): Point[] {
  const vec = DIRECTION_VECTORS[direction];
  const segments: Point[] = [];
  for (let i = 0; i < length; i += 1) {
    segments.push({
      x: head.x - vec.x * i,
      y: head.y - vec.y * i,
    });
  }
  return segments;
}

function createStartingSnakes(gridSize: number, matchMode: MatchMode): SnakePlayer[] {
  const margin = Math.max(3, Math.floor(gridSize * 0.2));
  const maxCoord = gridSize - 1 - margin;

  const p1: SnakePlayer = {
    id: 'p1',
    name: 'Player 1',
    slotIndex: 0,
    isBot: false,
    alive: true,
    segments: buildSnakeSegments({ x: margin, y: margin }, 'right'),
    direction: 'right',
    directionQueue: [],
    score: 0,
  };

  const p2: SnakePlayer = {
    id: 'p2',
    name: 'Player 2',
    slotIndex: 1,
    isBot: false,
    alive: true,
    segments: buildSnakeSegments({ x: maxCoord, y: maxCoord }, 'left'),
    direction: 'left',
    directionQueue: [],
    score: 0,
  };

  const bot1: SnakePlayer = {
    id: 'bot1',
    name: 'Bot 1',
    slotIndex: matchMode === '1p_bots' ? 1 : 2,
    isBot: true,
    alive: true,
    segments: buildSnakeSegments({ x: maxCoord, y: margin }, 'down'),
    direction: 'down',
    directionQueue: [],
    score: 0,
  };

  const bot2: SnakePlayer = {
    id: 'bot2',
    name: 'Bot 2',
    slotIndex: matchMode === '1p_bots' ? 2 : 3,
    isBot: true,
    alive: true,
    segments: buildSnakeSegments({ x: margin, y: maxCoord }, 'up'),
    direction: 'up',
    directionQueue: [],
    score: 0,
  };

  if (matchMode === '2p') {
    return [p1, p2];
  }
  if (matchMode === '1p_bots') {
    return [p1, bot1, bot2];
  }
  return [p1, p2, bot1, bot2];
}

function getBlockedSpawnKeys(
  gridSize: number,
  snakes: readonly SnakePlayer[],
  trees: readonly Point[],
  humans: readonly HumanHazard[],
  foods: readonly FoodItem[],
  includeRunways: boolean,
): Set<string> {
  const blocked = new Set<string>();

  for (const snake of snakes) {
    for (const seg of snake.segments) {
      blocked.add(pointKey(seg));
    }
    if (includeRunways && snake.segments.length > 0) {
      const head = snake.segments[0];
      const vec = DIRECTION_VECTORS[snake.direction];
      for (let step = 1; step <= 4; step += 1) {
        const rx = head.x + vec.x * step;
        const ry = head.y + vec.y * step;
        if (rx >= 0 && rx < gridSize && ry >= 0 && ry < gridSize) {
          blocked.add(`${rx},${ry}`);
        }
      }
    }
  }

  for (const tree of trees) {
    blocked.add(pointKey(tree));
  }
  for (const human of humans) {
    blocked.add(pointKey(human.position));
  }
  for (const food of foods) {
    blocked.add(pointKey(food));
  }

  return blocked;
}

/**
 * Picks a random unoccupied cell excluding all keys in `blocked`.
 */
export function spawnFreeCell(
  gridSize: number,
  blocked: ReadonlySet<string>,
  rng: RngFn = Math.random,
): Point | null {
  const freeCells: Point[] = [];
  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (!blocked.has(`${x},${y}`)) {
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
 * Spawns one regular food item avoiding snakes, trees, humans, and existing food.
 */
export function spawnRegularFood(
  gridSize: number,
  snakes: readonly SnakePlayer[],
  trees: readonly Point[],
  humans: readonly HumanHazard[],
  existingFoods: readonly FoodItem[],
  rng: RngFn = Math.random,
): FoodItem | null {
  const blocked = getBlockedSpawnKeys(gridSize, snakes, trees, humans, existingFoods, false);
  const cell = spawnFreeCell(gridSize, blocked, rng);
  if (!cell) {
    return null;
  }
  return { x: cell.x, y: cell.y, source: 'regular' };
}

/**
 * Creates a fresh multi-snake arena state with trees, moving humans, and initial food.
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
  const rng = options.rng ?? Math.random;
  const snakes = createStartingSnakes(config.gridSize, config.matchMode);

  const trees: Point[] = [];
  const blockedForHazards = getBlockedSpawnKeys(config.gridSize, snakes, [], [], [], true);

  for (let i = 0; i < config.treeCount; i += 1) {
    const cell = spawnFreeCell(config.gridSize, blockedForHazards, rng);
    if (!cell) {
      break;
    }
    trees.push(cell);
    blockedForHazards.add(pointKey(cell));
  }

  const humans: HumanHazard[] = [];
  for (let i = 0; i < config.humanCount; i += 1) {
    const cell = spawnFreeCell(config.gridSize, blockedForHazards, rng);
    if (!cell) {
      break;
    }
    const facingIndex = Math.min(3, Math.floor(rng() * 4));
    humans.push({
      id: `human_${i + 1}`,
      position: cell,
      facing: ALL_DIRECTIONS[facingIndex],
    });
    blockedForHazards.add(pointKey(cell));
  }

  const initialFood = spawnRegularFood(config.gridSize, snakes, trees, humans, [], rng);

  return {
    config,
    status: options.autoStart ? 'playing' : 'idle',
    tickCount: 0,
    snakes,
    foods: initialFood ? [initialFood] : [],
    trees,
    humans,
    gameNumber: options.gameNumber ?? 1,
    pauseStartedAtMs: null,
    totalPausedMs: 0,
    penalizedPauseMinutes: 0,
    endlessAfterWin: false,
    winnerIds: [],
    winReason: null,
  };
}

/**
 * Buffers up to two upcoming turns for a specific alive human player while blocking 180-degree reversals.
 */
export function queueDirection(
  state: GameState,
  playerId: string,
  nextDirection: Direction,
): GameState {
  if (state.status !== 'playing' && state.status !== 'idle') {
    return state;
  }

  let changed = false;
  const snakes = state.snakes.map((snake) => {
    if (snake.id !== playerId || !snake.alive || snake.isBot) {
      return snake;
    }

    const lastPlanned =
      snake.directionQueue.length > 0
        ? snake.directionQueue[snake.directionQueue.length - 1]
        : snake.direction;

    if (
      nextDirection === lastPlanned ||
      OPPOSITE_DIRECTION[lastPlanned] === nextDirection ||
      snake.directionQueue.length >= MAX_DIRECTION_QUEUE
    ) {
      return snake;
    }

    changed = true;
    return {
      ...snake,
      directionQueue: [...snake.directionQueue, nextDirection],
    };
  });

  return changed ? { ...state, snakes } : state;
}

/**
 * Returns true if the human is facing toward the approaching snake (lethal to the snake).
 * Returns false if the snake approaches from behind or the side (snake can bite the human).
 */
export function isHumanFacingSnake(
  human: HumanHazard,
  approachingFrom: Point,
  gridSize?: number,
): boolean {
  let dx = approachingFrom.x - human.position.x;
  let dy = approachingFrom.y - human.position.y;

  if (gridSize && gridSize > 2) {
    if (dx > gridSize / 2) dx -= gridSize;
    if (dx < -gridSize / 2) dx += gridSize;
    if (dy > gridSize / 2) dy -= gridSize;
    if (dy < -gridSize / 2) dy += gridSize;
  }

  const facingVec = DIRECTION_VECTORS[human.facing];
  return facingVec.x * dx + facingVec.y * dy > 0;
}

function advanceCoord(
  point: Point,
  direction: Direction,
  gridSize: number,
  wallMode: GameConfig['wallMode'],
): Point | null {
  const vec = DIRECTION_VECTORS[direction];
  let x = point.x + vec.x;
  let y = point.y + vec.y;

  if (wallMode === 'wrap') {
    x = (x + gridSize) % gridSize;
    y = (y + gridSize) % gridSize;
    return { x, y };
  }

  if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) {
    return null;
  }
  return { x, y };
}

/**
 * Moves neutral human hazards periodically while avoiding walls, trees, snakes, and each other.
 */
export function stepHumans(state: GameState, rng: RngFn = Math.random): readonly HumanHazard[] {
  if (state.tickCount % 3 !== 0) {
    return state.humans;
  }

  const treeKeys = new Set(state.trees.map(pointKey));
  const snakeKeys = new Set<string>();
  for (const snake of state.snakes) {
    if (!snake.alive) continue;
    for (const seg of snake.segments) {
      snakeKeys.add(pointKey(seg));
    }
  }

  const nextHumanPositions = new Set<string>();
  const movedHumans: HumanHazard[] = [];

  for (let i = 0; i < state.humans.length; i += 1) {
    const human = state.humans[i];
    const otherHumanKeys = new Set(nextHumanPositions);
    for (let j = i + 1; j < state.humans.length; j += 1) {
      otherHumanKeys.add(pointKey(state.humans[j].position));
    }

    const candidates: Direction[] = [
      human.facing,
      ...ALL_DIRECTIONS.filter((d) => d !== human.facing),
    ];

    // Occasionally change direction even if clear
    if (rng() < 0.25) {
      const turnIdx = Math.min(3, Math.floor(rng() * 4));
      const alt = ALL_DIRECTIONS[turnIdx];
      const idx = candidates.indexOf(alt);
      if (idx > 0) {
        candidates.splice(idx, 1);
        candidates.unshift(alt);
      }
    }

    let chosenPos: Point | null = null;
    let chosenFacing = human.facing;

    for (const dir of candidates) {
      const target = advanceCoord(human.position, dir, state.config.gridSize, state.config.wallMode);
      if (!target) continue;
      const key = pointKey(target);
      if (treeKeys.has(key) || snakeKeys.has(key) || otherHumanKeys.has(key)) {
        continue;
      }
      chosenPos = target;
      chosenFacing = dir;
      break;
    }

    const finalPos = chosenPos ?? human.position;
    nextHumanPositions.add(pointKey(finalPos));
    movedHumans.push({
      ...human,
      position: finalPos,
      facing: chosenFacing,
    });
  }

  return movedHumans;
}

/**
 * Picks a safe direction for an AI bot snake, avoiding walls, trees, snakes, and facing humans.
 */
export function computeBotDirection(
  state: GameState,
  bot: SnakePlayer,
  rng: RngFn = Math.random,
): Direction {
  const head = bot.segments[0];
  const validDirs = ALL_DIRECTIONS.filter((dir) => OPPOSITE_DIRECTION[bot.direction] !== dir);
  const treeKeys = new Set(state.trees.map(pointKey));

  const bodyKeys = new Set<string>();
  for (const snake of state.snakes) {
    if (!snake.alive) continue;
    const segments = snake.id === bot.id ? snake.segments.slice(0, -1) : snake.segments;
    for (const seg of segments) {
      bodyKeys.add(pointKey(seg));
    }
  }

  const safeOptions: { dir: Direction; nextHead: Point; score: number }[] = [];

  for (const dir of validDirs) {
    const nextHead = advanceCoord(head, dir, state.config.gridSize, state.config.wallMode);
    if (!nextHead) continue;

    const key = pointKey(nextHead);
    if (treeKeys.has(key) || bodyKeys.has(key)) continue;

    const humanAtTarget = state.humans.find((h) => pointsEqual(h.position, nextHead));
    if (humanAtTarget && isHumanFacingSnake(humanAtTarget, head, state.config.gridSize)) {
      continue;
    }

    let score = rng() * 0.5;
    if (humanAtTarget && !isHumanFacingSnake(humanAtTarget, head, state.config.gridSize)) {
      score += 80;
    }

    // Prefer moving toward the nearest food item
    let bestFoodDist = Number.POSITIVE_INFINITY;
    for (const food of state.foods) {
      const dist = Math.abs(food.x - nextHead.x) + Math.abs(food.y - nextHead.y);
      if (dist < bestFoodDist) {
        bestFoodDist = dist;
      }
    }
    if (Number.isFinite(bestFoodDist)) {
      score += 40 - bestFoodDist;
    }

    safeOptions.push({ dir, nextHead, score });
  }

  if (safeOptions.length === 0) {
    return bot.direction;
  }

  safeOptions.sort((a, b) => b.score - a.score);
  return safeOptions[0].dir;
}

interface PlannedMove {
  readonly snake: SnakePlayer;
  readonly direction: Direction;
  readonly remainingQueue: readonly Direction[];
  readonly nextHead: Point | null;
  readonly ateFood: boolean;
  readonly bittenHumanId: string | null;
  readonly deadByEnv: boolean;
}

/**
 * Advances the multi-snake simulation by one tick:
 * - Resolves player/bot moves, walls, trees, and directional human encounters
 * - Kills snakes colliding with another snake's body or head-on
 * - Drops food items along every segment of each newly killed snake's body
 */
export function stepGame(state: GameState, rng: RngFn = Math.random): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  const nextTick = state.tickCount + 1;
  const gridSize = state.config.gridSize;
  const treeKeys = new Set(state.trees.map(pointKey));
  const foodByKey = new Map<string, FoodItem>(state.foods.map((f) => [pointKey(f), f]));
  const humanByKey = new Map<string, HumanHazard>(
    state.humans.map((h) => [pointKey(h.position), h]),
  );

  // 1. Plan next move for each alive snake
  const plans = new Map<string, PlannedMove>();
  for (const snake of state.snakes) {
    if (!snake.alive) continue;

    let direction: Direction;
    let remainingQueue: readonly Direction[] = [];
    if (snake.isBot) {
      direction = computeBotDirection(state, snake, rng);
    } else {
      const [queued, ...rest] = snake.directionQueue;
      direction = queued ?? snake.direction;
      remainingQueue = rest;
    }

    const currentHead = snake.segments[0];
    const nextHead = advanceCoord(currentHead, direction, gridSize, state.config.wallMode);

    if (!nextHead) {
      plans.set(snake.id, {
        snake,
        direction,
        remainingQueue,
        nextHead: null,
        ateFood: false,
        bittenHumanId: null,
        deadByEnv: true,
      });
      continue;
    }

    const headKey = pointKey(nextHead);
    if (treeKeys.has(headKey)) {
      plans.set(snake.id, {
        snake,
        direction,
        remainingQueue,
        nextHead,
        ateFood: false,
        bittenHumanId: null,
        deadByEnv: true,
      });
      continue;
    }

    const human = humanByKey.get(headKey);
    if (human) {
      const facingSnake = isHumanFacingSnake(human, currentHead, gridSize);
      if (facingSnake) {
        plans.set(snake.id, {
          snake,
          direction,
          remainingQueue,
          nextHead,
          ateFood: false,
          bittenHumanId: null,
          deadByEnv: true,
        });
        continue;
      }

      plans.set(snake.id, {
        snake,
        direction,
        remainingQueue,
        nextHead,
        ateFood: foodByKey.has(headKey),
        bittenHumanId: human.id,
        deadByEnv: false,
      });
      continue;
    }

    plans.set(snake.id, {
      snake,
      direction,
      remainingQueue,
      nextHead,
      ateFood: foodByKey.has(headKey),
      bittenHumanId: null,
      deadByEnv: false,
    });
  }

  // 2. Detect head-on collisions among snakes moving into the same cell
  const headTargetCounts = new Map<string, number>();
  for (const plan of plans.values()) {
    if (plan.deadByEnv || !plan.nextHead) continue;
    const key = pointKey(plan.nextHead);
    headTargetCounts.set(key, (headTargetCounts.get(key) ?? 0) + 1);
  }

  // 3. Detect self and inter-snake body collisions
  const deadIds = new Set<string>();
  for (const [id, plan] of plans.entries()) {
    if (plan.deadByEnv || !plan.nextHead) {
      deadIds.add(id);
      continue;
    }
    const targetKey = pointKey(plan.nextHead);
    if ((headTargetCounts.get(targetKey) ?? 0) > 1) {
      deadIds.add(id);
      continue;
    }

    for (const other of state.snakes) {
      if (!other.alive) continue;
      const otherPlan = plans.get(other.id);
      const otherGrows =
        otherPlan !== undefined &&
        !otherPlan.deadByEnv &&
        (otherPlan.ateFood || otherPlan.bittenHumanId !== null);
      const bodySegments =
        otherGrows || otherPlan?.deadByEnv
          ? other.segments
          : other.segments.slice(0, -1);

      if (bodySegments.some((seg) => pointsEqual(seg, plan.nextHead!))) {
        deadIds.add(id);
        break;
      }
    }
  }

  // 4. Resolve surviving snakes, bitten humans, and consumed food
  const consumedFoodKeys = new Set<string>();
  const bittenHumanIds = new Set<string>();

  const updatedSnakes: SnakePlayer[] = state.snakes.map((snake) => {
    if (!snake.alive) {
      return snake;
    }

    const plan = plans.get(snake.id)!;
    if (deadIds.has(snake.id) || !plan.nextHead) {
      return {
        ...snake,
        alive: false,
        direction: plan.direction,
        directionQueue: [],
        segments: [],
      };
    }

    const headKey = pointKey(plan.nextHead);
    let pointsGained = 0;
    if (plan.ateFood && foodByKey.has(headKey)) {
      consumedFoodKeys.add(headKey);
      pointsGained += 1;
    }
    if (plan.bittenHumanId) {
      bittenHumanIds.add(plan.bittenHumanId);
      pointsGained += HUMAN_BITE_BONUS;
    }

    const grows = pointsGained > 0;
    const nextSegments = grows
      ? [plan.nextHead, ...snake.segments]
      : [plan.nextHead, ...snake.segments.slice(0, -1)];

    return {
      ...snake,
      direction: plan.direction,
      directionQueue: plan.remainingQueue,
      segments: nextSegments,
      score: snake.score + pointsGained,
    };
  });

  // 5. Build next food list: keep unconsumed food + drop food along newly dead snake bodies
  const nextFoodMap = new Map<string, FoodItem>();
  for (const [key, item] of foodByKey.entries()) {
    if (!consumedFoodKeys.has(key)) {
      nextFoodMap.set(key, item);
    }
  }

  const aliveSnakeCellKeys = new Set<string>();
  for (const snake of updatedSnakes) {
    if (!snake.alive) continue;
    for (const seg of snake.segments) {
      aliveSnakeCellKeys.add(pointKey(seg));
    }
  }

  for (const snake of state.snakes) {
    if (!snake.alive || !deadIds.has(snake.id)) continue;
    const deadColor = getSnakeTheme(state.gameNumber, snake.score, snake.slotIndex).headColor;
    for (const seg of snake.segments) {
      const key = pointKey(seg);
      if (treeKeys.has(key) || aliveSnakeCellKeys.has(key) || nextFoodMap.has(key)) {
        continue;
      }
      nextFoodMap.set(key, {
        x: seg.x,
        y: seg.y,
        source: 'dropped',
        color: deadColor,
      });
    }
  }

  // 6. Update humans (remove bitten ones, optionally respawn to maintain humanCount, then move)
  let remainingHumans = state.humans.filter((h) => !bittenHumanIds.has(h.id));
  if (state.config.humanCount > 0 && remainingHumans.length < state.config.humanCount) {
    const blocked = getBlockedSpawnKeys(
      gridSize,
      updatedSnakes,
      state.trees,
      remainingHumans,
      Array.from(nextFoodMap.values()),
      true,
    );
    while (remainingHumans.length < state.config.humanCount) {
      const cell = spawnFreeCell(gridSize, blocked, rng);
      if (!cell) break;
      const facingIdx = Math.min(3, Math.floor(rng() * 4));
      remainingHumans = [
        ...remainingHumans,
        {
          id: `human_${nextTick}_${remainingHumans.length + 1}`,
          position: cell,
          facing: ALL_DIRECTIONS[facingIdx],
        },
      ];
      blocked.add(pointKey(cell));
    }
  }

  const nextHumans = stepHumans(
    {
      ...state,
      tickCount: nextTick,
      snakes: updatedSnakes,
      humans: remainingHumans,
    },
    rng,
  );

  // 7. Ensure at least one regular food orb stays on the board
  let nextFoods = Array.from(nextFoodMap.values());
  if (!nextFoods.some((f) => f.source === 'regular')) {
    const spawned = spawnRegularFood(
      gridSize,
      updatedSnakes,
      state.trees,
      nextHumans,
      nextFoods,
      rng,
    );
    if (spawned) {
      nextFoods = [...nextFoods, spawned];
    }
  }

  // 8. Check goal / last-standing / gameover conditions
  const goalReachedIds =
    !state.endlessAfterWin && state.config.targetScore !== null
      ? updatedSnakes
          .filter((s) => s.alive && s.score >= state.config.targetScore!)
          .map((s) => s.id)
      : [];

  if (goalReachedIds.length > 0) {
    return {
      ...state,
      status: 'won',
      tickCount: nextTick,
      snakes: updatedSnakes,
      foods: nextFoods,
      humans: nextHumans,
      winnerIds: goalReachedIds,
      winReason: 'goal',
    };
  }

  const aliveSnakes = updatedSnakes.filter((s) => s.alive);
  const aliveHumans = aliveSnakes.filter((s) => !s.isBot);

  if (aliveSnakes.length === 0 || aliveHumans.length === 0) {
    return {
      ...state,
      status: 'gameover',
      tickCount: nextTick,
      snakes: updatedSnakes,
      foods: nextFoods,
      humans: nextHumans,
      winnerIds: aliveSnakes.map((s) => s.id),
      winReason: null,
    };
  }

  if (updatedSnakes.length > 1 && aliveSnakes.length === 1 && !state.endlessAfterWin) {
    return {
      ...state,
      status: 'won',
      tickCount: nextTick,
      snakes: updatedSnakes,
      foods: nextFoods,
      humans: nextHumans,
      winnerIds: [aliveSnakes[0].id],
      winReason: 'last_standing',
    };
  }

  if (nextFoods.length === 0) {
    return {
      ...state,
      status: 'won',
      tickCount: nextTick,
      snakes: updatedSnakes,
      foods: nextFoods,
      humans: nextHumans,
      winnerIds: aliveSnakes.map((s) => s.id),
      winReason: 'board_full',
    };
  }

  return {
    ...state,
    tickCount: nextTick,
    snakes: updatedSnakes,
    foods: nextFoods,
    humans: nextHumans,
  };
}

/**
 * Resumes play in endless mode after reaching a goal or surviving as last snake standing.
 */
export function continueEndless(state: GameState, rng: RngFn = Math.random): GameState {
  if (state.status !== 'won') {
    return state;
  }

  let foods = state.foods;
  if (!foods.some((f) => f.source === 'regular')) {
    const spawned = spawnRegularFood(
      state.config.gridSize,
      state.snakes,
      state.trees,
      state.humans,
      foods,
      rng,
    );
    if (spawned) {
      foods = [...foods, spawned];
    }
  }

  return {
    ...state,
    status: 'playing',
    endlessAfterWin: true,
    winnerIds: [],
    winReason: null,
    foods,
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
 * Deducts 1 point from each alive snake's score for each full minute paused, clamped at 0.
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
    snakes: state.snakes.map((snake) =>
      snake.alive
        ? { ...snake, score: Math.max(0, snake.score - penaltyPoints) }
        : snake,
    ),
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
 * Returns the active tick interval in milliseconds for the current difficulty and highest score.
 */
export function getTickIntervalMs(state: GameState): number {
  const baseMs = DIFFICULTY_BASE_TICK_MS[state.config.difficulty];
  if (!state.config.progressiveSpeed) {
    return baseMs;
  }
  const topScore = state.snakes.reduce((max, s) => Math.max(max, s.score), 0);
  return Math.max(MIN_TICK_MS, baseMs - topScore * 2);
}
