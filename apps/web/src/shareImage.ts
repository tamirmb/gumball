// Draws "My usage" as a picture for social media: the same parts as the page, in the colors it has right now.
// It is drawn on a canvas instead of copied from the page, so it looks the same from any window size.
// The measurements are those of the page in a wide window. See design/brutal.css.
import { formatShare, formatTokens } from "./format.js";
import type { Part } from "./ModelBreakdown.js";
import { findProvider } from "./providers.js";

export interface Highlight {
  label: string;
  value: string;
  note?: string;
}

/** The height follows from the number of models. */
const WIDTH = 1200;
const PIXEL_RATIO = 2;
const PADDING = 56;
const CONTENT_WIDTH = WIDTH - 2 * PADDING;
const RULE = 4;
const SHADOW = 8;

const TITLE_BASELINE = PADDING + 63;
const TILES = { top: TITLE_BASELINE + 37, height: 164 };
const CARD_TOP = TILES.top + TILES.height + 28;
const CARD_INSET = RULE + 24;
/** Where the half ring and the list start, below the heading of the card. */
const BODY_TOP = CARD_TOP + CARD_INSET + 41;
const GAUGE = { left: PADDING + CARD_INSET + 6, width: 480, height: 243.6, scale: 1.2 };
const LIST = { left: PADDING + 576, right: PADDING + 1052, rowHeight: 82 };
const LOGO_SIZE = 48;
const DOT_SIZE = 12;

type Context = CanvasRenderingContext2D;

/** Canvas knows nothing of CSS variables, so an element on the page works them out. */
function readColors(shades: string[]) {
  const probe = document.createElement("span");
  document.body.append(probe);
  const read = (name: string) => {
    probe.style.color = `var(--${name})`;
    return getComputedStyle(probe).color;
  };
  const colors = {
    paper: read("paper"), panel: read("panel"), ink: read("ink"), muted: read("muted"),
    edge: read("edge"), shadow: read("shadow"), shade: read("shade"), series: read("series"),
    shades: new Map(shades.map((shade) => [shade, read(shade)])),
  };
  // The first tile, where ink and paper trade places.
  probe.className = "turned";
  const turned = { panel: read("panel"), ink: read("ink"), muted: read("muted") };
  probe.remove();
  return { ...colors, turned };
}

function shorten(context: Context, text: string, width: number): string {
  if (context.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 0 && context.measureText(`${text.slice(0, end)}…`).width > width) end--;
  return `${text.slice(0, end)}…`;
}

function drawDot(context: Context, x: number, y: number, radius: number) {
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fill();
}

/** The dots that stand for all other models. */
function drawDotPattern(context: Context, width: number, height: number) {
  for (let x = 6; x < width; x += 12) for (let y = 6; y < height; y += 12) drawDot(context, x, y, 3);
}

export async function drawShareImage({ highlights, parts, outlines, total, period }: {
  highlights: Highlight[];
  parts: Part[];
  /** One for each part, in the 400 by 203 box of the half ring. */
  outlines: string[];
  total: number;
  period: string;
}): Promise<Blob> {
  const style = getComputedStyle(document.body);
  const font = (weight: number, size: number) => `${weight} ${size}px ${style.fontFamily}`;
  const mono = (weight: number, size: number) => `${weight} ${size}px ${style.getPropertyValue("--mono")}`;
  // A canvas does not wait for fonts, and silently uses another one instead.
  await Promise.all([font(900, 20), font(400, 20), mono(400, 20), mono(500, 20)].map((name) => document.fonts.load(name)));

  const colors = readColors(parts.map(({ shade }) => shade).filter((shade) => shade !== "rank-others"));
  const bodyHeight = Math.max(GAUGE.height, parts.length * LIST.rowHeight);
  const cardHeight = BODY_TOP - CARD_TOP + bodyHeight + CARD_INSET;
  const height = Math.ceil(CARD_TOP + cardHeight + PADDING);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * PIXEL_RATIO;
  canvas.height = height * PIXEL_RATIO;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw images");
  context.scale(PIXEL_RATIO, PIXEL_RATIO);

  const write = (text: string, x: number, y: number, look: {
    font: string; color: string; align?: CanvasTextAlign; spacing?: number; wordSpacing?: number; maxWidth?: number;
  }) => {
    context.font = look.font;
    context.fillStyle = look.color;
    context.textAlign = look.align ?? "left";
    context.letterSpacing = `${look.spacing ?? 0}px`;
    context.wordSpacing = `${look.wordSpacing ?? 0}px`;
    context.fillText(look.maxWidth ? shorten(context, text, look.maxWidth) : text, x, y);
  };
  /** Draws in the coordinates of a small picture placed at x and y. */
  const place = (x: number, y: number, scale: number, draw: () => void) => {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    draw();
    context.restore();
  };
  /** An outlined box as wide as the page, with a hard shadow. */
  const drawBox = (top: number, boxHeight: number, shadow: string) => {
    context.fillStyle = shadow;
    context.fillRect(PADDING + SHADOW, top + SHADOW, CONTENT_WIDTH, boxHeight);
    context.fillStyle = colors.edge;
    context.fillRect(PADDING, top, CONTENT_WIDTH, boxHeight);
    context.fillStyle = colors.panel;
    context.fillRect(PADDING + RULE, top + RULE, CONTENT_WIDTH - 2 * RULE, boxHeight - 2 * RULE);
  };

  context.fillStyle = colors.paper;
  context.fillRect(0, 0, WIDTH, height);

  // The title. The name of the site takes the place of the period switch.
  write("My usage", PADDING, TITLE_BASELINE, { font: font(900, 88), color: colors.ink, spacing: -4.84, wordSpacing: 8.8 });
  const brandLook = { font: font(900, 26), color: colors.ink, spacing: -1.17 };
  const brandMiddle = TITLE_BASELINE - 31;
  context.font = brandLook.font;
  context.letterSpacing = `${brandLook.spacing}px`;
  const brandLeft = PADDING + CONTENT_WIDTH - context.measureText("tokencount").width;
  write("tokencount", brandLeft, brandMiddle + 8, brandLook);
  // The same mark as Token in artwork.tsx.
  place(brandLeft - 44, brandMiddle - 16, 32 / 48, () => {
    context.fillStyle = colors.ink;
    drawDot(context, 24, 24, 23.75);
    context.strokeStyle = colors.paper;
    context.lineWidth = 5;
    context.stroke(new Path2D("M22.5 12v18q0 5 6.5 5M15.5 20h14"));
  });

  // The tiles
  drawBox(TILES.top, TILES.height, colors.shade);
  // On whole pixels, because the outline would shine through a blurred edge.
  const tileLeft = (index: number) => PADDING + RULE + Math.round((index * (CONTENT_WIDTH - RULE)) / highlights.length);
  highlights.forEach(({ label, value, note }, index) => {
    const left = tileLeft(index);
    const look = index === 0 ? colors.turned : colors;
    if (index > 0) {
      context.fillStyle = colors.edge;
      context.fillRect(left - RULE, TILES.top, RULE, TILES.height);
    }
    context.fillStyle = look.panel;
    context.fillRect(left, TILES.top + RULE, tileLeft(index + 1) - RULE - left, TILES.height - 2 * RULE);
    write(label, left + 16, TILES.top + 37, { font: font(800, 15), color: look.muted });
    write(value, left + 16, TILES.top + 106, { font: font(900, 51.2), color: look.ink, spacing: -2.8 });
    if (note) write(note, left + 16, TILES.top + 133, { font: font(400, 13), color: look.muted });
  });

  // The card with the models
  drawBox(CARD_TOP, cardHeight, colors.shadow);
  write("Models", PADDING + CARD_INSET, CARD_TOP + CARD_INSET + 19, { font: font(800, 19.2), color: colors.ink, spacing: -0.38 });

  // The half ring
  const gaugeTop = BODY_TOP + (bodyHeight - GAUGE.height) / 2;
  place(GAUGE.left, gaugeTop, GAUGE.scale, () => {
    context.strokeStyle = colors.edge;
    context.lineWidth = RULE / GAUGE.scale;
    parts.forEach(({ shade }, index) => {
      const outline = new Path2D(outlines[index]);
      const color = colors.shades.get(shade);
      context.fillStyle = color ?? colors.series;
      if (color) {
        context.fill(outline);
      } else {
        context.save();
        context.clip(outline);
        drawDotPattern(context, 400, 203);
        context.restore();
      }
      context.stroke(outline);
    });
  });
  const gaugeCenter = GAUGE.left + GAUGE.width / 2;
  const gaugeBottom = gaugeTop + GAUGE.height;
  write(formatTokens(total), gaugeCenter, gaugeBottom - 29, { font: font(900, 44), color: colors.ink, align: "center", spacing: -2.2 });
  write(period, gaugeCenter, gaugeBottom - 3, { font: font(400, 14), color: colors.muted, align: "center" });

  // The list
  const listTop = BODY_TOP + (bodyHeight - parts.length * LIST.rowHeight) / 2;
  parts.forEach(({ name, note, model, tokens, shade }, index) => {
    const top = listTop + index * LIST.rowHeight + 8;
    const color = colors.shades.get(shade);
    place(LIST.left, top, 1, () => {
      context.fillStyle = color ?? colors.series;
      if (color) context.fillRect(0, 0, LOGO_SIZE, LOGO_SIZE);
      else place(6, 6, 1, () => drawDotPattern(context, LOGO_SIZE - 12, LOGO_SIZE - 12));
      context.strokeStyle = colors.edge;
      context.lineWidth = 3;
      context.strokeRect(1.5, 1.5, LOGO_SIZE - 3, LOGO_SIZE - 3);
    });
    if (model !== undefined) {
      // Same as .logo in theme.css: the two lightest shades need ink on top.
      const logoColor = shade === "rank-4" || shade === "rank-5" ? colors.ink : colors.panel;
      const provider = findProvider(model);
      if (provider) {
        place(LIST.left + 11, top + 11, 26 / 24, () => {
          context.fillStyle = logoColor;
          context.fill(new Path2D(provider.logo), "evenodd");
        });
      } else {
        write("?", LIST.left + LOGO_SIZE / 2, top + 33, { font: font(700, 24), color: logoColor, align: "center" });
      }
    }

    const textLeft = LIST.left + LOGO_SIZE + 12;
    const maxWidth = LIST.right - textLeft - 80;
    write(name, textLeft, top + 20, { font: font(700, 16), color: colors.ink, maxWidth });
    write(note, textLeft, top + 39, { font: font(400, 13), color: colors.muted, maxWidth });
    write(formatTokens(tokens), LIST.right, top + 20, { font: mono(500, 16), color: colors.ink, align: "right" });
    write(formatShare(tokens, total), LIST.right, top + 39, { font: mono(400, 13), color: colors.muted, align: "right" });

    // Like .bar in navy.css, dots are squeezed a little so that a whole number of them fits.
    const barWidth = (LIST.right - LIST.left) * (tokens / total);
    const dots = Math.max(1, Math.round(barWidth / DOT_SIZE));
    const dotWidth = barWidth / dots;
    context.fillStyle = colors.series;
    for (let dot = 0; dot < dots; dot++) {
      drawDot(context, LIST.left + (dot + 0.5) * dotWidth, top + 60, Math.min(dotWidth, DOT_SIZE) * 0.43);
    }
  });

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image could not be made"))), "image/png"),
  );
}

export function downloadFile(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // Some browsers only start reading the file a moment later.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
