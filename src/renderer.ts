import { getSegmentColor } from './colors.ts';
import type { Direction, GameState, Point, SnakeTheme } from './types.ts';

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

function drawFood(
  ctx: CanvasRenderingContext2D,
  food: Point,
  cellSize: number,
  timeMs: number,
  snakeHue: number,
): void {
  const pulse = 0.88 + 0.12 * Math.sin(timeMs / 180);
  const cx = (food.x + 0.5) * cellSize;
  const cy = (food.y + 0.5) * cellSize;
  const radius = cellSize * 0.34 * pulse;
  const foodHue = (snakeHue + 180) % 360;

  ctx.save();
  ctx.shadowColor = `hsla(${foodHue}, 95%, 64%, 0.7)`;
  ctx.shadowBlur = cellSize * 0.6;
  ctx.fillStyle = `hsl(${foodHue} 92% 62%)`;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.arc(cx - radius * 0.28, cy - radius * 0.28, radius * 0.26, 0, Math.PI * 2);
  ctx.fill();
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
  const eyeRadius = Math.max(1.8, cellSize * 0.095);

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

export function renderBoard(
  canvas: HTMLCanvasElement,
  state: GameState,
  theme: SnakeTheme,
  timeMs: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  const dpr = window.devicePixelRatio || 1;
  const displaySize = canvas.clientWidth || 480;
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

  if (state.food) {
    drawFood(ctx, state.food, cellSize, timeMs, theme.headHue);
  }

  const totalSegments = state.snake.length;
  for (let i = totalSegments - 1; i >= 0; i -= 1) {
    const segment = state.snake[i];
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

  if (state.snake.length > 0) {
    drawEyes(ctx, state.snake[0], cellSize, state.direction, theme.eyeColor);
  }

  ctx.restore();
}
