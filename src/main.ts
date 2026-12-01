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
import type { Difficulty, Direction, GameConfig, GameState, WallMode } from './types.ts';

const BEST_SCORE_KEY = 'chroma-snake-best-score';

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
const colorNameEl = mustGetElement<HTMLSpanElement>('color-name');
const scoreValueEl = mustGetElement<HTMLElement>('score-value');
const goalValueEl = mustGetElement<HTMLElement>('goal-value');
const bestValueEl = mustGetElement<HTMLElement>('best-value');
const goalProgressEl = mustGetElement<HTMLDivElement>('goal-progress');

const difficultySelect = mustGetElement<HTMLSelectElement>('difficulty-select');
const goalSelect = mustGetElement<HTMLSelectElement>('goal-select');
const wallSelect = mustGetElement<HTMLSelectElement>('wall-select');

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
  return {
    difficulty: difficultySelect.value as Difficulty,
    targetScore: goalRaw === 'endless' ? null : Number.parseInt(goalRaw, 10),
    wallMode: wallSelect.value as WallMode,
  };
}

let state: GameState = createInitialState(readSelectedConfig(), { gameNumber: 1 });
let bestScore = loadBestScore();
let lastFrameMs = performance.now();
let accumulatorMs = 0;

function syncHudAndOverlay(nowMs: number): void {
  const theme = getSnakeTheme(state.gameNumber, state.score);
  document.documentElement.style.setProperty('--snake-accent', theme.headColor);
  document.documentElement.style.setProperty('--snake-glow', theme.glowColor);

  gameBadge.textContent = `Game #${state.gameNumber}`;
  colorNameEl.textContent = theme.name;
  scoreValueEl.textContent = String(state.score);

  if (state.score > bestScore) {
    bestScore = state.score;
    saveBestScore(bestScore);
  }
  bestValueEl.textContent = String(bestScore);

  const target = state.endlessAfterWin ? null : state.config.targetScore;
  if (target === null) {
    goalValueEl.textContent = 'Endless';
    goalProgressEl.style.width = '100%';
  } else {
    goalValueEl.textContent = `${state.score} / ${target}`;
    const pct = Math.min(100, Math.round((state.score / Math.max(1, target)) * 100));
    goalProgressEl.style.width = `${pct}%`;
  }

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
    overlayTitle.textContent = 'Ready to Play';
    overlaySubtitle.textContent =
      'Snake shifts color on every point and gets a fresh palette every game. Pausing deducts 1 pt per minute.';
    primaryActionBtn.textContent = 'Start Game';
  } else if (state.status === 'paused') {
    const totalPaused = getTotalPausedMs(state, nowMs);
    const msIntoCurrentMinute = totalPaused % PAUSE_PENALTY_INTERVAL_MS;
    const msUntilPenalty = PAUSE_PENALTY_INTERVAL_MS - msIntoCurrentMinute;
    overlayTitle.textContent = 'Game Paused';
    overlaySubtitle.textContent = 'Resume soon — 1 point is deducted for each full minute paused.';
    pauseTimerText.textContent = `Paused: ${formatDuration(totalPaused)} · Next -1 pt in ${formatDuration(msUntilPenalty)}`;
    pauseTimerText.classList.remove('hidden');
    primaryActionBtn.textContent = 'Resume';
    secondaryActionBtn.textContent = 'New Game';
    secondaryActionBtn.classList.remove('hidden');
  } else if (state.status === 'won') {
    overlayTitle.textContent =
      state.winReason === 'board_full' ? 'Perfect Board!' : 'Goal Reached!';
    overlaySubtitle.textContent = `Score: ${state.score} · Active Color: ${theme.name}`;
    if (state.winReason === 'goal') {
      primaryActionBtn.textContent = 'Continue Endless';
      secondaryActionBtn.textContent = 'New Game (New Color)';
      secondaryActionBtn.classList.remove('hidden');
    } else {
      primaryActionBtn.textContent = 'Play Again (New Color)';
    }
  } else {
    overlayTitle.textContent = 'Game Over';
    overlaySubtitle.textContent = `Final Score: ${state.score} · Best: ${bestScore}`;
    primaryActionBtn.textContent = 'Play Again (New Color)';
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

function handleDirectionInput(dir: Direction): void {
  if (state.status === 'idle') {
    state = { ...state, status: 'playing' };
  }
  if (state.status === 'playing') {
    state = queueDirection(state, dir);
  }
}

const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

window.addEventListener('keydown', (event) => {
  const dir = KEY_TO_DIRECTION[event.code];
  if (dir) {
    event.preventDefault();
    handleDirectionInput(dir);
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
  } else if (state.status === 'won' && state.winReason === 'goal') {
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

for (const select of [difficultySelect, goalSelect, wallSelect]) {
  select.addEventListener('change', () => {
    const config = readSelectedConfig();
    if (state.status === 'idle') {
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
      handleDirectionInput(dir);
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

  const theme = getSnakeTheme(state.gameNumber, state.score);
  renderBoard(canvas, state, theme, nowMs);
  syncHudAndOverlay(nowMs);
  window.requestAnimationFrame(frame);
}

syncHudAndOverlay(lastFrameMs);
window.requestAnimationFrame(frame);

