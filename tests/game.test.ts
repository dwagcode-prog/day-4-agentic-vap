import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createInitialState,
  pointsEqual,
  queueDirection,
  spawnFood,
} from '../src/game.ts';
import type { Point } from '../src/types.ts';

describe('spawnFood', () => {
  it('never places food on an occupied snake segment', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    const food = spawnFood(2, snake, () => 0);
    assert.deepEqual(food, { x: 1, y: 1 });
  });

  it('returns null when every grid cell is occupied', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ];
    assert.equal(spawnFood(2, snake), null);
  });
});

describe('createInitialState', () => {
  it('creates a 3-segment centered snake facing right with food outside the snake', () => {
    const state = createInitialState({ gridSize: 20, targetScore: 15 }, { gameNumber: 3, rng: () => 0 });
    assert.equal(state.status, 'idle');
    assert.equal(state.score, 0);
    assert.equal(state.gameNumber, 3);
    assert.equal(state.config.targetScore, 15);
    assert.equal(state.direction, 'right');
    assert.equal(state.snake.length, 3);
    assert.ok(state.food !== null);
    assert.equal(
      state.snake.some((seg) => pointsEqual(seg, state.food!)),
      false,
    );
  });

  it('supports autoStart option to begin in playing state', () => {
    const state = createInitialState({}, { autoStart: true, rng: () => 0.25 });
    assert.equal(state.status, 'playing');
  });
});

describe('queueDirection', () => {
  it('blocks immediate 180-degree reversal', () => {
    const state = createInitialState({}, { autoStart: true, rng: () => 0 });
    const afterReverse = queueDirection(state, 'left');
    assert.deepEqual(afterReverse.directionQueue, []);
  });

  it('buffers rapid valid turns up to 2 steps without allowing self-reversal on the second turn', () => {
    let state = createInitialState({}, { autoStart: true, rng: () => 0 });
    state = queueDirection(state, 'up');
    state = queueDirection(state, 'left');
    assert.deepEqual(state.directionQueue, ['up', 'left']);

    const afterThird = queueDirection(state, 'down');
    assert.deepEqual(afterThird.directionQueue, ['up', 'left']);
  });
});

import {
  PAUSE_PENALTY_INTERVAL_MS,
  applyPauseDecay,
  continueEndless,
  getTickIntervalMs,
  stepGame,
  togglePause,
} from '../src/game.ts';

describe('stepGame', () => {
  it('moves the snake forward by one cell and keeps length unchanged when not eating', () => {
    const initial = createInitialState({ gridSize: 10 }, { autoStart: true, rng: () => 0 });
    const safeFood = { x: 0, y: 0 };
    const state = { ...initial, food: safeFood };
    const next = stepGame(state, () => 0);

    assert.equal(next.status, 'playing');
    assert.equal(next.snake.length, 3);
    assert.deepEqual(next.snake[0], { x: 6, y: 5 });
    assert.equal(next.score, 0);
  });

  it('grows the snake, increments score, and respawns food when eating', () => {
    const initial = createInitialState(
      { gridSize: 10, targetScore: 5 },
      { autoStart: true, rng: () => 0 },
    );
    const head = initial.snake[0];
    const state = { ...initial, food: { x: head.x + 1, y: head.y } };
    const next = stepGame(state, () => 0);

    assert.equal(next.status, 'playing');
    assert.equal(next.score, 1);
    assert.equal(next.snake.length, 4);
    assert.ok(next.food !== null);
    assert.equal(
      next.snake.some((seg) => pointsEqual(seg, next.food!)),
      false,
    );
  });

  it('ends the game on solid wall collision and wraps when wallMode is wrap', () => {
    const solid = createInitialState({ gridSize: 6, wallMode: 'solid' }, { autoStart: true });
    const atRightEdge = {
      ...solid,
      snake: [
        { x: 5, y: 2 },
        { x: 4, y: 2 },
        { x: 3, y: 2 },
      ],
      food: { x: 0, y: 0 },
    };
    assert.equal(stepGame(atRightEdge).status, 'gameover');

    const wrapped = stepGame({
      ...atRightEdge,
      config: { ...atRightEdge.config, wallMode: 'wrap' },
    });
    assert.equal(wrapped.status, 'playing');
    assert.deepEqual(wrapped.snake[0], { x: 0, y: 2 });
  });

  it('detects self-collision while allowing movement into the vacating tail cell', () => {
    const base = createInitialState({ gridSize: 8 }, { autoStart: true });
    const selfHit = {
      ...base,
      direction: 'up' as const,
      snake: [
        { x: 3, y: 3 },
        { x: 4, y: 3 },
        { x: 4, y: 2 },
        { x: 3, y: 2 },
        { x: 2, y: 2 },
      ],
      food: { x: 0, y: 0 },
    };
    assert.equal(stepGame(selfHit).status, 'gameover');

    const chaseTail = {
      ...base,
      direction: 'up' as const,
      snake: [
        { x: 3, y: 3 },
        { x: 4, y: 3 },
        { x: 4, y: 2 },
        { x: 3, y: 2 },
      ],
      food: { x: 0, y: 0 },
    };
    const next = stepGame(chaseTail);
    assert.equal(next.status, 'playing');
    assert.deepEqual(next.snake[0], { x: 3, y: 2 });
  });

  it('triggers victory when reaching targetScore and supports continuing in endless mode', () => {
    const base = createInitialState({ gridSize: 10, targetScore: 1 }, { autoStart: true });
    const head = base.snake[0];
    const winningMove = stepGame({ ...base, food: { x: head.x + 1, y: head.y } }, () => 0);

    assert.equal(winningMove.status, 'won');
    assert.equal(winningMove.winReason, 'goal');
    assert.equal(winningMove.score, 1);

    const endless = continueEndless(winningMove, () => 0);
    assert.equal(endless.status, 'playing');
    assert.equal(endless.endlessAfterWin, true);
    assert.ok(endless.food !== null);
  });
});

describe('togglePause and applyPauseDecay', () => {
  it('does not deduct points before a full minute of pause elapses', () => {
    const playing = {
      ...createInitialState({}, { autoStart: true }),
      score: 5,
    };
    const paused = togglePause(playing, 1_000);
    assert.equal(paused.status, 'paused');

    const after59s = applyPauseDecay(paused, 1_000 + PAUSE_PENALTY_INTERVAL_MS - 1);
    assert.equal(after59s.score, 5);
    assert.equal(after59s.penalizedPauseMinutes, 0);
  });

  it('deducts 1 point per full minute paused, persists across pause cycles, and clamps at 0', () => {
    const playing = {
      ...createInitialState({}, { autoStart: true }),
      score: 3,
    };
    const paused1 = togglePause(playing, 0);
    const afterOneMinute = applyPauseDecay(paused1, PAUSE_PENALTY_INTERVAL_MS);
    assert.equal(afterOneMinute.score, 2);
    assert.equal(afterOneMinute.penalizedPauseMinutes, 1);

    const resumed = togglePause(afterOneMinute, 90_000);
    assert.equal(resumed.status, 'playing');
    assert.equal(resumed.totalPausedMs, 90_000);

    const paused2 = togglePause(resumed, 100_000);
    const afterSecondMinute = applyPauseDecay(paused2, 130_000);
    assert.equal(afterSecondMinute.score, 1);
    assert.equal(afterSecondMinute.penalizedPauseMinutes, 2);

    const clamped = applyPauseDecay(afterSecondMinute, 430_000);
    assert.equal(clamped.score, 0);
  });
});

describe('getTickIntervalMs', () => {
  it('speeds up as score increases when progressiveSpeed is enabled', () => {
    const slowState = { ...createInitialState({ difficulty: 'classic', progressiveSpeed: true }), score: 0 };
    const fasterState = { ...slowState, score: 10 };
    assert.ok(getTickIntervalMs(fasterState) < getTickIntervalMs(slowState));
  });
});

import { getSegmentColor, getSnakeTheme } from '../src/colors.ts';

describe('getSnakeTheme and getSegmentColor', () => {
  it('changes the starting snake color after every game', () => {
    const seenHeadColors = new Set<string>();
    for (let gameNumber = 1; gameNumber <= 8; gameNumber += 1) {
      const theme = getSnakeTheme(gameNumber, 0);
      assert.equal(seenHeadColors.has(theme.headColor), false);
      seenHeadColors.add(theme.headColor);
    }
    assert.equal(seenHeadColors.size, 8);
  });

  it('changes the snake color with every score increment', () => {
    let previousColor = getSnakeTheme(1, 0).headColor;
    for (let score = 1; score <= 8; score += 1) {
      const current = getSnakeTheme(1, score);
      assert.notEqual(current.headColor, previousColor);
      previousColor = current.headColor;
    }
  });

  it('computes distinct head and tail segment colors along the snake body', () => {
    const theme = getSnakeTheme(2, 3);
    const head = getSegmentColor(theme, 0, 5);
    const tail = getSegmentColor(theme, 4, 5);
    assert.equal(head, theme.headColor);
    assert.notEqual(tail, head);
  });
});
