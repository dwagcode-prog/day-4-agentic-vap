import { getSegmentColor, getSnakeTheme } from './colors.ts';
import { DIRECTION_VECTORS } from './game.ts';
import type {
  Direction,
  FoodItem,
  GameState,
  HumanHazard,
  Point,
  SnakePlayer,
  SnakeTheme,
} from './types.ts';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawGrid(ctx: CanvasRenderingContext2D, sizePx: number, gridSize: number): void {
  const cellSize = sizePx / gridSize;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;

  for (let i = 1; i < gridSize; i += 1) {
    const pos = Math.round(i * cellSize) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, sizePx);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(sizePx, pos);
    ctx.stroke();
  }
}

function drawTree(ctx: CanvasRenderingContext2D, tree: Point, cellSize: number): void {
  const cx = (tree.x + 0.5) * cellSize;
  const cy = (tree.y + 0.5) * cellSize;

  ctx.save();
  // Subtle ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.arc(cx + cellSize * 0.05, cy + cellSize * 0.08, cellSize * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Outer canopy
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Mid canopy
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(cx - cellSize * 0.04, cy - cellSize * 0.04, cellSize * 0.29, 0, Math.PI * 2);
  ctx.fill();

  // Highlight + trunk core
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(cx - cellSize * 0.08, cy - cellSize * 0.08, cellSize * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function directionToAngle(facing: Direction): number {
  switch (facing) {
    case 'right':
      return 0;
    case 'down':
      return Math.PI / 2;
    case 'left':
      return Math.PI;
    case 'up':
      return -Math.PI / 2;
  }
}

function drawHuman(
  ctx: CanvasRenderingContext2D,
  human: HumanHazard,
  cellSize: number,
): void {
  const cx = (human.position.x + 0.5) * cellSize;
  const cy = (human.position.y + 0.5) * cellSize;
  const angle = directionToAngle(human.facing);
  const vec = DIRECTION_VECTORS[human.facing];

  ctx.save();

  // Forward vision cone indicating lethal front direction
  const coneRadius = cellSize * 1.15;
  const grad = ctx.createRadialGradient(cx, cy, cellSize * 0.15, cx, cy, coneRadius);
  grad.addColorStop(0, 'rgba(248, 113, 113, 0.36)');
  grad.addColorStop(1, 'rgba(248, 113, 113, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, coneRadius, angle - Math.PI / 4, angle + Math.PI / 4);
  ctx.closePath();
  ctx.fill();

  // Shoulders / torso
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.33, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(cx + vec.x * cellSize * 0.04, cy + vec.y * cellSize * 0.04, cellSize * 0.21, 0, Math.PI * 2);
  ctx.fill();

  // Directional eyes so players see which way the human is facing
  const perpX = -vec.y;
  const perpY = vec.x;
  const eyeDistForward = cellSize * 0.13;
  const eyeSpread = cellSize * 0.08;
  const eyeRadius = Math.max(1.4, cellSize * 0.055);

  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(
    cx + vec.x * eyeDistForward + perpX * eyeSpread,
    cy + vec.y * eyeDistForward + perpY * eyeSpread,
    eyeRadius,
    0,
    Math.PI * 2,
  );
  ctx.arc(
    cx + vec.x * eyeDistForward - perpX * eyeSpread,
    cy + vec.y * eyeDistForward - perpY * eyeSpread,
    eyeRadius,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.restore();
}

function drawFood(
  ctx: CanvasRenderingContext2D,
  food: FoodItem,
  cellSize: number,
  timeMs: number,
): void {
  const pulse = 0.88 + 0.12 * Math.sin(timeMs / 180 + food.x + food.y);
  const cx = (food.x + 0.5) * cellSize;
  const cy = (food.y + 0.5) * cellSize;

  ctx.save();
  if (food.source === 'dropped') {
    const color = food.color ?? '#f472b6';
    const r = cellSize * 0.28 * pulse;
    ctx.shadowColor = color;
    ctx.shadowBlur = cellSize * 0.45;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const radius = cellSize * 0.34 * pulse;
    ctx.shadowColor = 'rgba(251, 191, 36, 0.75)';
    ctx.shadowBlur = cellSize * 0.6;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(cx - radius * 0.28, cy - radius * 0.28, radius * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEyes(
  ctx: CanvasRenderingContext2D,
  head: Point,
  cellSize: number,
  direction: Direction,
  eyeColor: string,
): void {
  const baseX = head.x * cellSize;
  const baseY = head.y * cellSize;
  const eyeRadius = Math.max(1.6, cellSize * 0.09);

  let eye1: Point;
  let eye2: Point;

  switch (direction) {
    case 'right':
      eye1 = { x: baseX + cellSize * 0.72, y: baseY + cellSize * 0.3 };
      eye2 = { x: baseX + cellSize * 0.72, y: baseY + cellSize * 0.7 };
      break;
    case 'left':
      eye1 = { x: baseX + cellSize * 0.28, y: baseY + cellSize * 0.3 };
      eye2 = { x: baseX + cellSize * 0.28, y: baseY + cellSize * 0.7 };
      break;
    case 'up':
      eye1 = { x: baseX + cellSize * 0.3, y: baseY + cellSize * 0.28 };
      eye2 = { x: baseX + cellSize * 0.7, y: baseY + cellSize * 0.28 };
      break;
    case 'down':
      eye1 = { x: baseX + cellSize * 0.3, y: baseY + cellSize * 0.72 };
      eye2 = { x: baseX + cellSize * 0.7, y: baseY + cellSize * 0.72 };
      break;
  }

  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(eye1.x, eye1.y, eyeRadius, 0, Math.PI * 2);
  ctx.arc(eye2.x, eye2.y, eyeRadius, 0, Math.PI * 2);
  ctx.fill();
}

function drawSnake(
  ctx: CanvasRenderingContext2D,
  snake: SnakePlayer,
  theme: SnakeTheme,
  cellSize: number,
): void {
  if (!snake.alive || snake.segments.length === 0) {
    return;
  }

  const totalSegments = snake.segments.length;
  for (let i = totalSegments - 1; i >= 0; i -= 1) {
    const segment = snake.segments[i];
    const isHead = i === 0;
    const taper = isHead ? 0.08 : 0.12 + (i / Math.max(1, totalSegments)) * 0.1;
    const pad = cellSize * taper;
    const size = cellSize - pad * 2;
    const radius = isHead ? size * 0.36 : size * 0.28;

    ctx.save();
    if (isHead) {
      ctx.shadowColor = theme.glowColor;
      ctx.shadowBlur = cellSize * 0.45;
    }
    ctx.fillStyle = getSegmentColor(theme, i, totalSegments);
    drawRoundedRect(
      ctx,
      segment.x * cellSize + pad,
      segment.y * cellSize + pad,
      size,
      size,
      radius,
    );
    ctx.fill();
    ctx.restore();
  }

  const head = snake.segments[0];
  drawEyes(ctx, head, cellSize, snake.direction, theme.eyeColor);

  // Small tag above head so players always recognize their snake
  const label = snake.isBot ? `B${snake.id.replace('bot', '')}` : snake.id.toUpperCase();
  ctx.save();
  ctx.font = `700 ${Math.max(9, Math.round(cellSize * 0.42))}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.fillText(label, (head.x + 0.5) * cellSize, Math.max(10, head.y * cellSize - 3));
  ctx.restore();
}

export function renderBoard(
  canvas: HTMLCanvasElement,
  state: GameState,
  timeMs: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  const dpr = window.devicePixelRatio || 1;
  const displaySize = canvas.clientWidth || 520;
  const targetPx = Math.round(displaySize * dpr);

  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#090d1a';
  ctx.fillRect(0, 0, displaySize, displaySize);

  drawGrid(ctx, displaySize, state.config.gridSize);

  const cellSize = displaySize / state.config.gridSize;

  for (const tree of state.trees) {
    drawTree(ctx, tree, cellSize);
  }

  for (const food of state.foods) {
    drawFood(ctx, food, cellSize, timeMs);
  }

  for (const human of state.humans) {
    drawHuman(ctx, human, cellSize);
  }

  for (const snake of state.snakes) {
    const theme = getSnakeTheme(state.gameNumber, snake.score, snake.slotIndex);
    drawSnake(ctx, snake, theme, cellSize);
  }

  ctx.restore();
}
