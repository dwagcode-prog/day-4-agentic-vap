import './styles.css';
import { getSnakeTheme } from './colors.ts';
import {
  PAUSE_PENALTY_INTERVAL_MS,
  applyPauseDecay,
  continueEndless,
  createInitialState,
  getTickIntervalMs,
  getTotalPausedMs,
  queueDirection,
  stepGame,
  togglePause,
} from './game.ts';
import { renderBoard } from './renderer.ts';
import type {
  Difficulty,
  Direction,
  GameConfig,
  GameState,
  MatchMode,
  WallMode,
} from './types.ts';

const BEST_SCORE_KEY = 'chroma-snake-arena-best-score';

function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function mustGetElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el as T;
}

const canvas = mustGetElement<HTMLCanvasElement>('game-canvas');
const gameBadge = mustGetElement<HTMLSpanElement>('game-badge');
const goalValueEl = mustGetElement<HTMLElement>('goal-value');
const bestValueEl = mustGetElement<HTMLElement>('best-value');
const goalProgressEl = mustGetElement<HTMLDivElement>('goal-progress');
const playersBarEl = mustGetElement<HTMLElement>('players-bar');

const modeSelect = mustGetElement<HTMLSelectElement>('mode-select');
const difficultySelect = mustGetElement<HTMLSelectElement>('difficulty-select');
const goalSelect = mustGetElement<HTMLSelectElement>('goal-select');
const wallSelect = mustGetElement<HTMLSelectElement>('wall-select');
const hazardSelect = mustGetElement<HTMLSelectElement>('hazard-select');

const pauseBtn = mustGetElement<HTMLButtonElement>('pause-btn');
const restartBtn = mustGetElement<HTMLButtonElement>('restart-btn');

const overlay = mustGetElement<HTMLDivElement>('overlay');
const overlayTitle = mustGetElement<HTMLHeadingElement>('overlay-title');
const overlaySubtitle = mustGetElement<HTMLParagraphElement>('overlay-subtitle');
const pauseTimerText = mustGetElement<HTMLParagraphElement>('pause-timer-text');
const primaryActionBtn = mustGetElement<HTMLButtonElement>('primary-action-btn');
const secondaryActionBtn = mustGetElement<HTMLButtonElement>('secondary-action-btn');

function readSelectedConfig(): Partial<GameConfig> {
  const goalRaw = goalSelect.value;
  const hazardPreset = hazardSelect.value;
  let treeCount = 8;
  let humanCount = 3;
  if (hazardPreset === 'dense') {
    treeCount = 12;
    humanCount = 5;
  } else if (hazardPreset === 'clear') {
    treeCount = 0;
    humanCount = 0;
  }

  return {
    matchMode: modeSelect.value as MatchMode,
    difficulty: difficultySelect.value as Difficulty,
    targetScore: goalRaw === 'endless' ? null : Number.parseInt(goalRaw, 10),
    wallMode: wallSelect.value as WallMode,
    treeCount,
    humanCount,
  };
}

let state: GameState = createInitialState(readSelectedConfig(), { gameNumber: 1 });
let bestScore = loadBestScore();
let lastFrameMs = performance.now();
let accumulatorMs = 0;

function renderPlayersScoreboard(): void {
  playersBarEl.innerHTML = '';
  for (const snake of state.snakes) {
    const theme = getSnakeTheme(state.gameNumber, snake.score, snake.slotIndex);
    const chip = document.createElement('div');
    chip.className = `player-chip${snake.alive ? '' : ' dead'}`;

    const meta = document.createElement('div');
    meta.className = 'player-meta';

    const swatch = document.createElement('span');
    swatch.className = 'color-swatch';
    swatch.style.background = theme.headColor;
    swatch.style.boxShadow = `0 0 10px ${theme.glowColor}`;

    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = snake.alive ? `${snake.name} (${theme.name})` : `${snake.name} ✕`;

    meta.append(swatch, name);

    const score = document.createElement('span');
    score.className = 'player-score';
    score.textContent = String(snake.score);

    chip.append(meta, score);
    playersBarEl.appendChild(chip);
  }
}

function syncHudAndOverlay(nowMs: number): void {
  const leadSnake = state.snakes.reduce(
    (best, current) => (current.score > best.score ? current : best),
    state.snakes[0],
  );
  const leadTheme = getSnakeTheme(state.gameNumber, leadSnake.score, leadSnake.slotIndex);
  document.documentElement.style.setProperty('--snake-accent', leadTheme.headColor);
  document.documentElement.style.setProperty('--snake-glow', leadTheme.glowColor);

  gameBadge.textContent = `Game #${state.gameNumber}`;

  const topHumanScore = state.snakes
    .filter((s) => !s.isBot)
    .reduce((max, s) => Math.max(max, s.score), 0);
  if (topHumanScore > bestScore) {
    bestScore = topHumanScore;
    saveBestScore(bestScore);
  }
  bestValueEl.textContent = String(bestScore);

  const target = state.endlessAfterWin ? null : state.config.targetScore;
  if (target === null) {
    goalValueEl.textContent = 'Endless';
    goalProgressEl.style.width = '100%';
  } else {
    goalValueEl.textContent = `${leadSnake.score} / ${target}`;
    const pct = Math.min(100, Math.round((leadSnake.score / Math.max(1, target)) * 100));
    goalProgressEl.style.width = `${pct}%`;
  }

  renderPlayersScoreboard();

  pauseBtn.disabled = state.status !== 'playing' && state.status !== 'paused';
  pauseBtn.textContent = state.status === 'paused' ? 'Resume' : 'Pause';

  if (state.status === 'playing') {
    overlay.classList.add('hidden');
    pauseTimerText.classList.add('hidden');
    return;
  }

  overlay.classList.remove('hidden');
  secondaryActionBtn.classList.add('hidden');
  pauseTimerText.classList.add('hidden');

  if (state.status === 'idle') {
    overlayTitle.textContent = 'Ready to Battle';
    overlaySubtitle.textContent =
      'Each snake has a unique color that shifts with every score. Hit a body, tree, or facing human to drop food along your body — or bite humans from behind for +2 pts!';
    primaryActionBtn.textContent = 'Start Match';
  } else if (state.status === 'paused') {
    const totalPaused = getTotalPausedMs(state, nowMs);
    const msIntoCurrentMinute = totalPaused % PAUSE_PENALTY_INTERVAL_MS;
    const msUntilPenalty = PAUSE_PENALTY_INTERVAL_MS - msIntoCurrentMinute;
    overlayTitle.textContent = 'Match Paused';
    overlaySubtitle.textContent = 'Resume soon — 1 point is deducted from alive snakes per minute paused.';
    pauseTimerText.textContent = `Paused: ${formatDuration(totalPaused)} · Next -1 pt in ${formatDuration(msUntilPenalty)}`;
    pauseTimerText.classList.remove('hidden');
    primaryActionBtn.textContent = 'Resume';
    secondaryActionBtn.textContent = 'New Game';
    secondaryActionBtn.classList.remove('hidden');
  } else if (state.status === 'won') {
    const winners = state.snakes.filter((s) => state.winnerIds.includes(s.id));
    const winnerLabel = winners.map((w) => `${w.name} (${w.score})`).join(' & ') || 'Winner';
    overlayTitle.textContent =
      state.winReason === 'last_standing'
        ? 'Last Snake Standing!'
        : state.winReason === 'board_full'
          ? 'Perfect Board!'
          : 'Goal Reached!';
    overlaySubtitle.textContent = `Winner: ${winnerLabel}`;
    if (state.winReason === 'goal' || state.winReason === 'last_standing') {
      primaryActionBtn.textContent = 'Continue Endless';
      secondaryActionBtn.textContent = 'New Game (New Colors)';
      secondaryActionBtn.classList.remove('hidden');
    } else {
      primaryActionBtn.textContent = 'Play Again (New Colors)';
    }
  } else {
    const summary = state.snakes.map((s) => `${s.name}: ${s.score}`).join(' · ');
    overlayTitle.textContent = 'Match Over';
    overlaySubtitle.textContent = summary;
    primaryActionBtn.textContent = 'Play Again (New Colors)';
  }
}

function startNewGame(autoStart: boolean): void {
  accumulatorMs = 0;
  state = createInitialState(readSelectedConfig(), {
    gameNumber: state.gameNumber + 1,
    autoStart,
  });
  syncHudAndOverlay(performance.now());
}

function handleDirectionInput(playerId: string, dir: Direction): void {
  if (state.status === 'idle') {
    state = { ...state, status: 'playing' };
  }
  if (state.status === 'playing') {
    state = queueDirection(state, playerId, dir);
  }
}

const WASD_TO_DIRECTION: Record<string, Direction> = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
};

const ARROWS_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

window.addEventListener('keydown', (event) => {
  const p1Dir = WASD_TO_DIRECTION[event.code];
  if (p1Dir) {
    event.preventDefault();
    handleDirectionInput('p1', p1Dir);
    return;
  }

  const arrowDir = ARROWS_TO_DIRECTION[event.code];
  if (arrowDir) {
    event.preventDefault();
    const hasPlayer2 = state.snakes.some((s) => s.id === 'p2' && !s.isBot);
    handleDirectionInput(hasPlayer2 ? 'p2' : 'p1', arrowDir);
    return;
  }

  if (event.code === 'Space' || event.code === 'KeyP') {
    event.preventDefault();
    if (state.status === 'idle') {
      state = { ...state, status: 'playing' };
    } else if (state.status === 'playing' || state.status === 'paused') {
      state = togglePause(state, performance.now());
    } else {
      startNewGame(true);
    }
    return;
  }

  if (event.code === 'KeyR') {
    event.preventDefault();
    startNewGame(true);
  }
});

pauseBtn.addEventListener('click', () => {
  state = togglePause(state, performance.now());
  syncHudAndOverlay(performance.now());
});

restartBtn.addEventListener('click', () => {
  startNewGame(true);
});

primaryActionBtn.addEventListener('click', () => {
  if (state.status === 'idle') {
    state = { ...state, status: 'playing' };
  } else if (state.status === 'paused') {
    state = togglePause(state, performance.now());
  } else if (state.status === 'won' && state.winReason !== 'board_full') {
    state = continueEndless(state);
  } else {
    startNewGame(true);
    return;
  }
  syncHudAndOverlay(performance.now());
});

secondaryActionBtn.addEventListener('click', () => {
  startNewGame(true);
});

for (const select of [modeSelect, difficultySelect, goalSelect, wallSelect, hazardSelect]) {
  select.addEventListener('change', () => {
    const config = readSelectedConfig();
    if (select === modeSelect || select === hazardSelect || state.status === 'idle') {
      state = createInitialState(config, { gameNumber: state.gameNumber });
    } else {
      state = {
        ...state,
        config: { ...state.config, ...config },
      };
    }
    syncHudAndOverlay(performance.now());
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((button) => {
  button.addEventListener('click', () => {
    const dir = button.dataset.dir as Direction | undefined;
    if (dir) {
      handleDirectionInput('p1', dir);
    }
  });
});

function frame(nowMs: number): void {
  const deltaMs = Math.min(250, Math.max(0, nowMs - lastFrameMs));
  lastFrameMs = nowMs;

  if (state.status === 'playing') {
    accumulatorMs += deltaMs;
    const tickMs = getTickIntervalMs(state);
    while (accumulatorMs >= tickMs && state.status === 'playing') {
      state = stepGame(state);
      accumulatorMs -= tickMs;
    }
  } else if (state.status === 'paused') {
    state = applyPauseDecay(state, nowMs);
  }

  renderBoard(canvas, state, nowMs);
  syncHudAndOverlay(nowMs);
  window.requestAnimationFrame(frame);
}

syncHudAndOverlay(lastFrameMs);
window.requestAnimationFrame(frame);

// Fingertip swipe controls on the canvas for mobile phones
let touchStartX: number | null = null;
let touchStartY: number | null = null;
const SWIPE_THRESHOLD_PX = 22;

canvas.addEventListener(
  'touchstart',
  (event) => {
    if (event.touches.length === 0) return;
    const touch = event.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  },
  { passive: true },
);

canvas.addEventListener(
  'touchmove',
  (event) => {
    if (touchStartX === null || touchStartY === null || event.touches.length === 0) return;
    event.preventDefault();
    const touch = event.touches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;

    if (Math.abs(dx) < SWIPE_THRESHOLD_PX && Math.abs(dy) < SWIPE_THRESHOLD_PX) {
      return;
    }

    const dir: Direction =
      Math.abs(dx) >= Math.abs(dy)
        ? dx > 0
          ? 'right'
          : 'left'
        : dy > 0
          ? 'down'
          : 'up';

    handleDirectionInput('p1', dir);
    // Reset anchor so continuous fingertip swipes work without lifting
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  },
  { passive: false },
);

canvas.addEventListener(
  'touchend',
  () => {
    touchStartX = null;
    touchStartY = null;
  },
  { passive: true },
);
