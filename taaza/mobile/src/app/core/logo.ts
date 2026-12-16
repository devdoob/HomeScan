import { Component, input } from '@angular/core';

/**
 * The Taaza logo. The "T" is drawn, not typed: a rounded T whose right arm grows into a leaf.
 * All coordinates are in a 100-unit box (baseline at y = 100, leaf tip at y = 0).
 * The same shapes are used in the app (SVG), on cards and posters (canvas) and for the app icon.
 */
export const LOGO = {
  /** Stem and bar of the T. */
  t: 'M36 30h20v64a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6zM14 14h48v20H14a10 10 0 0 1 0-20z',
  /** The leaf on the right arm. */
  leaf: 'M58 34C58 14 76 2 100 0C100 22 88 34 58 34z',
  leafColor: '#0F7A43',
  /** Where "aaza" starts, and its font size, in the same units. */
  textX: 80,
  textSize: 118,
  text: 'aaza',
  font: (px: number) => `700 ${px}px Inter, system-ui, sans-serif`,
};

/**
 * Draws the wordmark on a canvas with its left edge at x and its baseline at y.
 * `height` is the height of the T. Returns the width drawn.
 */
export function drawWordmark(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, color: string): number {
  const k = height / 100;
  ctx.save();
  ctx.translate(x, y - height);
  ctx.scale(k, k);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(LOGO.t));
  ctx.fillStyle = LOGO.leafColor;
  ctx.fill(new Path2D(LOGO.leaf));
  ctx.restore();
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.font = LOGO.font(LOGO.textSize * k);
  ctx.fillText(LOGO.text, x + LOGO.textX * k, y);
  const w = LOGO.textX * k + ctx.measureText(LOGO.text).width;
  ctx.restore();
  return w;
}

export function wordmarkWidth(ctx: CanvasRenderingContext2D, height: number): number {
  const k = height / 100;
  ctx.save();
  ctx.font = LOGO.font(LOGO.textSize * k);
  const w = LOGO.textX * k + ctx.measureText(LOGO.text).width;
  ctx.restore();
  return w;
}

/** The wordmark as inline SVG. Always left to right, always in Latin letters. */
@Component({
  selector: 'app-logo',
  template: `
    <svg [attr.height]="height()" viewBox="0 0 372 112" role="img" aria-label="Taaza" style="display: block; overflow: visible" direction="ltr">
      <path [attr.d]="logo.t" [attr.fill]="color()" />
      <path [attr.d]="logo.leaf" [attr.fill]="logo.leafColor" />
      <text [attr.x]="logo.textX" y="100" [attr.fill]="color()" font-family="Inter, system-ui, sans-serif" font-weight="700" [attr.font-size]="logo.textSize" direction="ltr" text-anchor="start">aaza</text>
    </svg>
  `,
})
export class LogoComponent {
  readonly height = input(40);
  readonly color = input('#1F1A17');
  readonly logo = LOGO;
}
