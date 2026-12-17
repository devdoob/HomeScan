import { Injectable, inject } from '@angular/core';
import { Lang } from './models';
import { Photos } from './photos';
import { drawWordmark, wordmarkWidth } from './logo';

export interface CardItem {
  name: string;
  photoSrc?: string;
  /** Price in two parts, for example { amount: 'Rs 120', per: '/ kg' }; missing means no price. */
  price?: { amount: string; per: string };
}

export interface CardInput {
  shopName: string;
  area: string;
  headline: string;
  dateText: string;
  items: CardItem[];
  color: string;
  lang: Lang;
  /** False when the shop chose not to use item photos: the card is always a list of names. */
  photos: boolean;
}

const W = 1080;
const PAD = 48;
const GAP = 28;
const TINTS = ['#F3D9B8', '#EBD3A2', '#F1C9A0', '#E8CFAE', '#F5E3C8', '#EED6B0'];
const INK = '#1F1A17';

/** Draws the shareable image. One function, used by every screen that shows or posts a card. */
@Injectable({ providedIn: 'root' })
export class CardRenderer {
  private readonly photos = inject(Photos);

  private family(lang: Lang): string {
    return lang === 'ur' ? 'Inter, "Noto Nastaliq Urdu", serif' : 'Inter, system-ui, sans-serif';
  }

  private async ready(lang: Lang, sample: string): Promise<void> {
    const fam = this.family(lang);
    try {
      await Promise.all([
        document.fonts.load(`700 40px ${fam}`, sample),
        document.fonts.load(`500 40px ${fam}`, sample),
        document.fonts.load('700 40px Inter', 'Made with Taaza'),
        document.fonts.load('500 40px Inter', 'Made with Taaza'),
      ]);
    } catch {
      /* draw with the fallback font */
    }
  }

  /** Square 1080 x 1080 card for the channel. */
  async square(input: CardInput): Promise<HTMLCanvasElement> {
    await this.ready(input.lang, input.shopName + input.headline + input.items.map((i) => i.name).join(''));
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = W;
    const ctx = canvas.getContext('2d')!;
    const rtl = input.lang === 'ur';
    const fam = this.family(input.lang);
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'start';
    ctx.textBaseline = 'middle';
    const startX = rtl ? W - PAD : PAD;
    const endX = rtl ? PAD : W - PAD;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, W);

    // Header band
    const bandH = rtl ? 270 : 230;
    ctx.fillStyle = input.color;
    ctx.fillRect(0, 0, W, bandH);
    ctx.fillStyle = '#FFFFFF';
    this.fit(ctx, input.shopName, W - 2 * PAD, 76, 40, 700, fam);
    ctx.fillText(input.shopName, startX, bandH * (rtl ? 0.34 : 0.38));
    this.fit(ctx, `${input.headline} · ${input.dateText}`, W - 2 * PAD, 40, 26, 500, fam);
    ctx.fillText(`${input.headline} · ${input.dateText}`, startX, bandH * (rtl ? 0.74 : 0.74));

    // Footer
    const footerH = 86;
    const footerY = W - footerH;
    ctx.fillStyle = '#EDE8E2';
    ctx.fillRect(PAD, footerY, W - 2 * PAD, 2);
    ctx.fillStyle = '#5F5650';
    ctx.font = `500 28px ${fam}`;
    if (input.area) ctx.fillText(this.clip(ctx, input.area, 520), startX, footerY + footerH / 2);
    this.madeWith(ctx, rtl ? 'left' : 'right', rtl ? PAD : W - PAD, footerY + footerH / 2);

    // Body
    const top = bandH + 36;
    const bodyH = footerY - top - 24;
    if (input.photos && input.items.length <= 9) await this.grid(ctx, input, top, bodyH, fam, rtl);
    else this.list(ctx, input, top, bodyH, fam, rtl);
    return canvas;
  }

  /**
   * "Made with" plus the Taaza logo. The brand stays in English on every card, whatever the card language.
   * `x` is the left edge, right edge or centre of the group, as `anchor` says.
   */
  madeWith(ctx: CanvasRenderingContext2D, anchor: 'left' | 'right' | 'center', x: number, midY: number, logoH = 30): void {
    const label = 'Made with';
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `500 ${Math.round(logoH * 0.8)}px Inter, system-ui, sans-serif`;
    const gap = logoH * 0.4;
    const labelW = ctx.measureText(label).width;
    const total = labelW + gap + wordmarkWidth(ctx, logoH);
    const left = anchor === 'left' ? x : anchor === 'right' ? x - total : x - total / 2;
    const baseline = midY + logoH * 0.36;
    ctx.fillStyle = '#5F5650';
    ctx.fillText(label, left, baseline);
    ctx.restore();
    drawWordmark(ctx, left + labelW + gap, baseline, logoH, INK);
  }

  /** 1080 x 1920 version for WhatsApp Status: the square card centred on the shop colour. */
  async status(input: CardInput): Promise<HTMLCanvasElement> {
    const square = await this.square(input);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = input.color;
    ctx.fillRect(0, 0, W, 1920);
    ctx.drawImage(square, 0, (1920 - W) / 2);
    return canvas;
  }

  private async grid(ctx: CanvasRenderingContext2D, input: CardInput, top: number, bodyH: number, fam: string, rtl: boolean): Promise<void> {
    const n = input.items.length;
    if (!n) return;
    // 1 item fills the card, 2 to 4 sit in two columns, 5 to 9 in three.
    const cols = n === 1 ? 1 : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    const labelH = rows >= 3 ? (rtl ? 78 : 56) : rtl ? 92 : 66;
    const cellW = (W - 2 * PAD - (cols - 1) * GAP) / cols;
    const cellH = (bodyH - (rows - 1) * GAP) / rows;
    const photoH = cellH - labelH;
    for (let i = 0; i < n; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const visualCol = rtl ? cols - 1 - col : col;
      const x = PAD + visualCol * (cellW + GAP);
      const y = top + row * (cellH + GAP);
      const item = input.items[i];
      ctx.save();
      this.roundRect(ctx, x, y, cellW, photoH, 22);
      ctx.clip();
      ctx.fillStyle = TINTS[i % TINTS.length];
      ctx.fillRect(x, y, cellW, photoH);
      if (item.photoSrc) {
        try {
          const img = await this.photos.loadImage(item.photoSrc);
          this.cover(ctx, img, x, y, cellW, photoH);
        } catch {
          /* keep the tint */
        }
      }
      ctx.restore();
      ctx.fillStyle = INK;
      this.fit(ctx, item.name, cellW, rows >= 3 ? 30 : cols === 3 ? 34 : 40, 20, 700, fam);
      ctx.fillText(item.name, rtl ? x + cellW : x, y + photoH + labelH / 2 + (rtl ? 0 : 4));
      if (item.price) this.priceTag(ctx, item.price, x, y + photoH, cellW, rows >= 3 ? 40 : 52, input.color, fam, rtl);
    }
  }

  /** A price tag on the photo's bottom corner (start side): amount in bold, unit lighter, on the shop colour. */
  private priceTag(ctx: CanvasRenderingContext2D, price: { amount: string; per: string }, x: number, photoBottom: number, cellW: number, h: number, color: string, fam: string, rtl: boolean): void {
    const inset = 12;
    const padX = Math.round(h * 0.36);
    const big = Math.round(h * 0.52);
    const small = Math.round(h * 0.42);
    const gap = Math.round(h * 0.16);
    ctx.save();
    ctx.font = `700 ${big}px ${fam}`;
    const wA = ctx.measureText(price.amount).width;
    ctx.font = `500 ${small}px ${fam}`;
    const wP = ctx.measureText(price.per).width;
    const w = Math.min(cellW - 2 * inset, wA + gap + wP + 2 * padX);
    const left = rtl ? x + cellW - inset - w : x + inset;
    const top = photoBottom - inset - h;
    this.roundRect(ctx, left, top, w, h, h / 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'start';
    const mid = top + h / 2 + (rtl ? -2 : 2);
    const start = rtl ? left + w - padX : left + padX;
    ctx.font = `700 ${big}px ${fam}`;
    ctx.fillText(price.amount, start, mid);
    ctx.font = `500 ${small}px ${fam}`;
    ctx.fillText(price.per, rtl ? start - wA - gap : start + wA + gap, mid);
    ctx.restore();
  }

  /**
   * Ten or more items: names in two columns. When prices are on, each price sits on its own
   * smaller line under the name, so names keep the same large size whether or not they have a price.
   */
  private list(ctx: CanvasRenderingContext2D, input: CardInput, top: number, bodyH: number, fam: string, rtl: boolean): void {
    const items = input.items.slice(0, 24);
    const hasPrices = items.some((i) => !!i.price);
    // A short list (shops that use no photos) reads better as one large column.
    const cols = items.length <= 5 ? 1 : 2;
    const perCol = Math.ceil(items.length / cols);
    const rowH = Math.min(bodyH / perCol, cols === 1 ? 150 : rtl ? 132 : 116);
    const colW = (W - 2 * PAD - (cols - 1) * GAP) / cols;
    let size = Math.round(Math.min(cols === 1 ? 66 : rtl ? 50 : 56, rowH * (hasPrices ? (rtl ? 0.3 : 0.4) : rtl ? 0.4 : 0.5)));
    const dotOf = (s: number) => Math.max(7, Math.round(s * 0.2));
    // One size for every row: shrink until the longest name fits its column.
    const widest = (s: number) => {
      ctx.font = `700 ${s}px ${fam}`;
      return Math.max(...items.map((it) => ctx.measureText(it.name).width));
    };
    while (size > 22 && dotOf(size) * 2 + 20 + widest(size) > colW) size -= 2;
    const dot = dotOf(size);
    const indent = dot * 2 + 20;
    // Nastaliq is tall, so Urdu rows use a smaller price line set closer to its name.
    const priceSize = Math.round(size * (rtl ? 0.6 : 0.66));
    const perSize = Math.round(size * (rtl ? 0.5 : 0.54));
    const nameDy = hasPrices ? -rowH * (rtl ? 0.24 : 0.17) : 0;
    const priceDy = rowH * (rtl ? 0.18 : 0.22);
    const dir = rtl ? -1 : 1;
    const y0 = top + (bodyH - perCol * rowH) / 2;
    items.forEach((item, i) => {
      const col = Math.floor(i / perCol);
      const x = PAD + (rtl ? cols - 1 - col : col) * (colW + GAP);
      const y = y0 + (i % perCol) * rowH + rowH / 2;
      const startX = rtl ? x + colW : x;
      ctx.fillStyle = input.color;
      ctx.beginPath();
      ctx.arc(startX + dir * dot, y + nameDy, dot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.font = `700 ${size}px ${fam}`;
      ctx.fillText(this.clip(ctx, item.name, colW - indent), startX + dir * indent, y + nameDy);
      if (!item.price) return;
      ctx.fillStyle = input.color;
      ctx.font = `700 ${priceSize}px ${fam}`;
      const amountW = ctx.measureText(item.price.amount).width;
      ctx.fillText(item.price.amount, startX + dir * indent, y + priceDy);
      ctx.fillStyle = '#5F5650';
      ctx.font = `500 ${perSize}px ${fam}`;
      ctx.fillText(item.price.per, startX + dir * (indent + amountW + priceSize * 0.35), y + priceDy);
    });
  }

  /** Sets the largest font from max down to min at which the text fits the width. */
  private fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, max: number, min: number, weight: number, fam: string): void {
    let size = max;
    ctx.font = `${weight} ${size}px ${fam}`;
    while (size > min && ctx.measureText(text).width > maxW) {
      size -= 2;
      ctx.font = `${weight} ${size}px ${fam}`;
    }
  }

  private clip(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
    let t = text;
    while (t.length > 3 && ctx.measureText(t).width > maxW) t = t.slice(0, -2);
    return t === text ? text : t.trimEnd() + '…';
  }

  private cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number): void {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / scale;
    const sh = h / scale;
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
