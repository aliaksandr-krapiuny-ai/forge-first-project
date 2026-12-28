/** Canvas helpers of the skins. */
import type { PowerKind } from '../rules.ts';

export type Ctx = CanvasRenderingContext2D;

export function circle(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** A filled outline through pairs of coordinates. */
export function polygon(ctx: Ctx, color: string, points: number[]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
  ctx.fill();
}

/** A line through pairs of coordinates. */
export function line(ctx: Ctx, color: string, width: number, points: number[]) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
  ctx.stroke();
}

export function heart(ctx: Ctx, x: number, y: number, size: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + size);
  ctx.bezierCurveTo(x - size * 1.7, y - size * 0.1, x - size * 0.8, y - size * 1.3, x, y - size * 0.4);
  ctx.bezierCurveTo(x + size * 0.8, y - size * 1.3, x + size * 1.7, y - size * 0.1, x, y + size);
  ctx.fill();
}

/** A five-pointed star. */
export function star(ctx: Ctx, x: number, y: number, r: number, color: string) {
  const points: number[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 === 0 ? r : r * 0.42;
    points.push(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  polygon(ctx, color, points);
}

/** Fills the playfield with a gradient from the top colour to the bottom one. */
export function sky(ctx: Ctx, width: number, height: number, top: string, bottom: string) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

/** The `pickup-*` colour and the mark of each Power-up, the same in every holiday. */
export const powerLook: Record<PowerKind, [color: string, mark: string]> = {
  rapid: ['#ff9f1c', 'R'],
  spread: ['#4cc9f0', 'S'],
  shield: ['#80ed99', 'D'],
  life: ['#ff6b9a', '♥'],
  strong: ['#ffffff', '★'],
};

/** The mark on a drop. */
export function letter(ctx: Ctx, value: string, x: number, y: number) {
  ctx.fillStyle = '#0b1026';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(value, x, y + 5);
}
