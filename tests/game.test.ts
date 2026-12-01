import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSegmentColor, getSnakeTheme } from '../src/colors.ts';

describe('getSnakeTheme and getSegmentColor', () => {
  it('assigns distinct colors to each snake slot in the same game', () => {
    const colors = new Set<string>();
    for (let slot = 0; slot < 4; slot += 1) {
      colors.add(getSnakeTheme(1, 0, slot).headColor);
    }
    assert.equal(colors.size, 4);
  });

  it('changes the starting snake color after every game', () => {
    const seenHeadColors = new Set<string>();
    for (let gameNumber = 1; gameNumber <= 8; gameNumber += 1) {
      const theme = getSnakeTheme(gameNumber, 0, 0);
      assert.equal(seenHeadColors.has(theme.headColor), false);
      seenHeadColors.add(theme.headColor);
    }
    assert.equal(seenHeadColors.size, 8);
  });

  it('changes a snake color with every score increment', () => {
    let previousColor = getSnakeTheme(1, 0, 1).headColor;
    for (let score = 1; score <= 8; score += 1) {
      const current = getSnakeTheme(1, score, 1);
      assert.notEqual(current.headColor, previousColor);
      previousColor = current.headColor;
    }
  });

  it('computes distinct head and tail segment colors along the snake body', () => {
    const theme = getSnakeTheme(2, 3, 0);
    const head = getSegmentColor(theme, 0, 5);
    const tail = getSegmentColor(theme, 4, 5);
    assert.equal(head, theme.headColor);
    assert.notEqual(tail, head);
  });
});

import {
  computeBotDirection,
  createInitialState,
  isHumanFacingSnake,
  pointKey,
  pointsEqual,
  queueDirection,
  spawnRegularFood,
  stepHumans,
} from '../src/game.ts';
import type { GameState, HumanHazard, Point } from '../src/types.ts';

describe('spawnRegularFood and createInitialState', () => {
  it('initializes distinct snakes, trees, humans, and safe initial food', () => {
    const state = createInitialState(
      { gridSize: 24, matchMode: '2p_bots', treeCount: 6, humanCount: 3 },
      { gameNumber: 2, autoStart: true, rng: () => 0.1 },
    );

    assert.equal(state.status, 'playing');
    assert.equal(state.snakes.length, 4);
    assert.equal(state.trees.length, 6);
    assert.equal(state.humans.length, 3);
    assert.equal(state.foods.length, 1);

    const occupied = new Set<string>();
    for (const snake of state.snakes) {
      for (const seg of snake.segments) {
        occupied.add(pointKey(seg));
      }
    }
    for (const tree of state.trees) {
      assert.equal(occupied.has(pointKey(tree)), false);
      occupied.add(pointKey(tree));
    }
    for (const human of state.humans) {
      assert.equal(occupied.has(pointKey(human.position)), false);
      occupied.add(pointKey(human.position));
    }
    for (const food of state.foods) {
      assert.equal(occupied.has(pointKey(food)), false);
    }
  });

  it('spawnRegularFood avoids trees and humans', () => {
    const state = createInitialState(
      { gridSize: 8, matchMode: '2p', treeCount: 0, humanCount: 0 },
      { rng: () => 0 },
    );
    const trees: Point[] = [{ x: 0, y: 0 }];
    const humans: HumanHazard[] = [{ id: 'h1', position: { x: 1, y: 0 }, facing: 'right' }];
    const food = spawnRegularFood(8, state.snakes, trees, humans, [], () => 0);
    assert.ok(food !== null);
    assert.notDeepEqual({ x: food.x, y: food.y }, { x: 0, y: 0 });
    assert.notDeepEqual({ x: food.x, y: food.y }, { x: 1, y: 0 });
  });
});

describe('queueDirection (multiplayer)', () => {
  it('queues directions independently per human player and blocks 180-degree reversals', () => {
    let state = createInitialState({ matchMode: '2p' }, { autoStart: true, rng: () => 0 });
    state = queueDirection(state, 'p1', 'left'); // blocked (facing right)
    assert.deepEqual(state.snakes[0].directionQueue, []);

    state = queueDirection(state, 'p1', 'up');
    state = queueDirection(state, 'p2', 'down');
    assert.deepEqual(state.snakes[0].directionQueue, ['up']);
    assert.deepEqual(state.snakes[1].directionQueue, ['down']);
  });
});

describe('isHumanFacingSnake, stepHumans, and computeBotDirection', () => {
  it('detects whether a human is facing the approaching snake', () => {
    const human: HumanHazard = {
      id: 'h1',
      position: { x: 10, y: 10 },
      facing: 'right',
    };

    // Approaching from the right (in front of human) -> facing
    assert.equal(isHumanFacingSnake(human, { x: 11, y: 10 }), true);
    // Approaching from the left (behind human) -> not facing
    assert.equal(isHumanFacingSnake(human, { x: 9, y: 10 }), false);
    // Approaching from above (side) -> not facing
    assert.equal(isHumanFacingSnake(human, { x: 10, y: 9 }), false);
  });

  it('moves humans periodically without stepping onto trees or snakes', () => {
    const base = createInitialState(
      { gridSize: 10, matchMode: '2p', treeCount: 0, humanCount: 0 },
      { autoStart: true },
    );
    const trappedState: GameState = {
      ...base,
      tickCount: 3,
      trees: [{ x: 6, y: 5 }],
      humans: [{ id: 'h1', position: { x: 5, y: 5 }, facing: 'right' }],
    };

    const moved = stepHumans(trappedState, () => 0);
    assert.equal(moved.length, 1);
    assert.equal(pointsEqual(moved[0].position, { x: 6, y: 5 }), false);
  });

  it('steers AI bots away from trees and facing humans', () => {
    const base = createInitialState(
      { gridSize: 12, matchMode: '1p_bots', treeCount: 0, humanCount: 0 },
      { autoStart: true },
    );
    const bot = base.snakes[1];
    const modifiedBot = {
      ...bot,
      direction: 'right' as const,
      segments: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
        { x: 3, y: 5 },
      ],
    };

    const testState: GameState = {
      ...base,
      snakes: [base.snakes[0], modifiedBot],
      trees: [{ x: 6, y: 5 }], // blocks continuing right
      humans: [{ id: 'h1', position: { x: 5, y: 4 }, facing: 'down' }], // facing bot from up
      foods: [{ x: 5, y: 9, source: 'regular' }],
    };

    const dir = computeBotDirection(testState, modifiedBot, () => 0);
    assert.equal(dir, 'down');
  });
});

import {
  HUMAN_BITE_BONUS,
  PAUSE_PENALTY_INTERVAL_MS,
  applyPauseDecay,
  getTickIntervalMs,
  stepGame,
  togglePause,
} from '../src/game.ts';

describe('stepGame (multiplayer, hazards, and body food drops)', () => {
  it('kills a snake that hits another snake body and drops food along the dead snake body', () => {
    const base = createInitialState(
      { gridSize: 16, matchMode: '2p', treeCount: 0, humanCount: 0, targetScore: 20 },
      { autoStart: true },
    );

    const p1 = {
      ...base.snakes[0],
      direction: 'right' as const,
      segments: [
        { x: 4, y: 5 },
        { x: 3, y: 5 },
        { x: 2, y: 5 },
      ],
    };

    const p2 = {
      ...base.snakes[1],
      direction: 'down' as const,
      segments: [
        { x: 5, y: 6 },
        { x: 5, y: 5 },
        { x: 5, y: 4 },
      ],
    };

    const state: GameState = {
      ...base,
      snakes: [p1, p2],
      foods: [{ x: 12, y: 12, source: 'regular' }],
    };

    const next = stepGame(state, () => 0);

    // P1 hit P2's body at (5,5) and died; P2 survived and won last_standing
    assert.equal(next.snakes[0].alive, false);
    assert.equal(next.snakes[1].alive, true);
    assert.equal(next.status, 'won');
    assert.equal(next.winReason, 'last_standing');

    // Dropped food appears along P1's body segments (4,5), (3,5), (2,5)
    const dropped = next.foods.filter((f) => f.source === 'dropped');
    assert.equal(dropped.length, 3);
    assert.ok(dropped.some((f) => f.x === 4 && f.y === 5));
    assert.ok(dropped.some((f) => f.x === 3 && f.y === 5));
    assert.ok(dropped.some((f) => f.x === 2 && f.y === 5));
  });

  it('kills a snake hitting a tree and drops food along its body', () => {
    const base = createInitialState(
      { gridSize: 14, matchMode: '2p', treeCount: 0, humanCount: 0 },
      { autoStart: true },
    );
    const p1 = {
      ...base.snakes[0],
      direction: 'right' as const,
      segments: [
        { x: 4, y: 4 },
        { x: 3, y: 4 },
        { x: 2, y: 4 },
      ],
    };

    const next = stepGame(
      {
        ...base,
        snakes: [p1, base.snakes[1]],
        trees: [{ x: 5, y: 4 }],
      },
      () => 0,
    );

    assert.equal(next.snakes[0].alive, false);
    const dropped = next.foods.filter((f) => f.source === 'dropped');
    assert.equal(dropped.length, 3);
  });

  it('kills snake when hitting a human facing the snake, but lets snake bite human when not facing', () => {
    const base = createInitialState(
      { gridSize: 14, matchMode: '2p', treeCount: 0, humanCount: 0, targetScore: 20 },
      { autoStart: true },
    );

    // Case A: Human at (5,5) facing LEFT toward P1 approaching from (4,5) -> P1 dies
    const p1Front = {
      ...base.snakes[0],
      direction: 'right' as const,
      segments: [
        { x: 4, y: 5 },
        { x: 3, y: 5 },
        { x: 2, y: 5 },
      ],
    };
    const facingHit = stepGame(
      {
        ...base,
        snakes: [p1Front, base.snakes[1]],
        humans: [{ id: 'h1', position: { x: 5, y: 5 }, facing: 'left' }],
      },
      () => 0,
    );
    assert.equal(facingHit.snakes[0].alive, false);
    assert.equal(facingHit.humans.length, 1);

    // Case B: Human at (5,5) facing RIGHT (away from P1 approaching from (4,5)) -> P1 bites human!
    const biteHit = stepGame(
      {
        ...base,
        snakes: [p1Front, base.snakes[1]],
        humans: [{ id: 'h1', position: { x: 5, y: 5 }, facing: 'right' }],
      },
      () => 0,
    );
    assert.equal(biteHit.snakes[0].alive, true);
    assert.equal(biteHit.snakes[0].score, HUMAN_BITE_BONUS);
    assert.equal(biteHit.snakes[0].segments.length, 4);
    assert.equal(biteHit.humans.length, 0);
  });

  it('lets a surviving snake eat dropped body food to grow and score', () => {
    const base = createInitialState(
      { gridSize: 14, matchMode: '2p', treeCount: 0, humanCount: 0, targetScore: 20 },
      { autoStart: true },
    );
    const p1 = {
      ...base.snakes[0],
      direction: 'right' as const,
      segments: [
        { x: 4, y: 4 },
        { x: 3, y: 4 },
        { x: 2, y: 4 },
      ],
    };
    const next = stepGame(
      {
        ...base,
        snakes: [p1, base.snakes[1]],
        foods: [
          { x: 5, y: 4, source: 'dropped', color: '#ff00ff' },
          { x: 10, y: 10, source: 'regular' },
        ],
      },
      () => 0,
    );

    assert.equal(next.snakes[0].score, 1);
    assert.equal(next.snakes[0].segments.length, 4);
    assert.equal(next.foods.some((f) => f.x === 5 && f.y === 4), false);
  });
});

describe('togglePause, applyPauseDecay, and getTickIntervalMs', () => {
  it('deducts 1 point per full minute paused for alive snakes and clamps at 0', () => {
    const base = createInitialState({ matchMode: '2p' }, { autoStart: true });
    const playing: GameState = {
      ...base,
      snakes: [
        { ...base.snakes[0], score: 3 },
        { ...base.snakes[1], score: 1 },
      ],
    };

    const paused = togglePause(playing, 0);
    const after59s = applyPauseDecay(paused, PAUSE_PENALTY_INTERVAL_MS - 1);
    assert.equal(after59s.snakes[0].score, 3);
    assert.equal(after59s.snakes[1].score, 1);

    const after2Min = applyPauseDecay(after59s, PAUSE_PENALTY_INTERVAL_MS * 2);
    assert.equal(after2Min.snakes[0].score, 1);
    assert.equal(after2Min.snakes[1].score, 0);
  });

  it('computes faster tick interval as top snake score rises', () => {
    const base = createInitialState({ difficulty: 'classic', progressiveSpeed: true });
    const boosted: GameState = {
      ...base,
      snakes: [{ ...base.snakes[0], score: 10 }, base.snakes[1]],
    };
    assert.ok(getTickIntervalMs(boosted) < getTickIntervalMs(base));
  });
});
