import { useState, type CSSProperties } from "react";
import { Icon } from "./artwork.js";
import { Button } from "./components.js";
import { useFeedback } from "./feedback.js";
import { formatModel, formatShare, formatTokens } from "./format.js";
import { findProvider, NEUTRAL_COLOR, pickColors, pickInk } from "./providers.js";
import { downloadFile, drawShareImage, type Highlight } from "./shareImage.js";
import type { ModelTotal } from "./usage.js";

/** The rest are counted together. */
const TOP_MODELS = 4;
const DAY = 86_400_000;

/** The half ring sits in a 400 by 203 box, with room for its outline. */
const CENTER = 200;
const OUTER_RADIUS = 195;
const INNER_RADIUS = 112;
/** Thinner than this, a segment would be all outline. The list has the exact shares. */
const SMALLEST_SHARE = 0.015;

export interface Part {
  key: string;
  /** Missing when several models are counted together. */
  model?: string;
  name: string;
  note: string;
  tokens: number;
  color: string;
}

/** The styles in theme.css color a part of the ring and its row in the list with this. */
const paint = (color: string) => ({ "--part": color }) as CSSProperties;

function Logo({ model }: { model: string }) {
  const provider = findProvider(model);
  if (!provider) return "?";
  return (
    <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd">
      <path d={provider.logo} />
    </svg>
  );
}

function splitIntoParts(models: ModelTotal[]): Part[] {
  const top = models.slice(0, TOP_MODELS);
  const colors = pickColors(top.map(({ model }) => model));
  const parts = top.map(({ model, tokens }, index): Part => ({
    key: model,
    model,
    name: formatModel(model),
    note: findProvider(model)?.name ?? "Unknown provider",
    tokens,
    color: colors[index]!,
  }));
  const others = models.slice(TOP_MODELS);
  if (others.length > 0) {
    parts.push({
      key: "others",
      name: "Every other model",
      note: others.map(({ model }) => formatModel(model)).join(", "),
      tokens: others.reduce((sum, { tokens }) => sum + tokens, 0),
      color: NEUTRAL_COLOR,
    });
  }
  return parts;
}

/** Outlines a piece of the half ring. 0 is its left end and 1 its right end. */
function drawSegment(start: number, end: number): string {
  const at = (radius: number, position: number) => {
    const angle = Math.PI * (1 - position);
    return `${(CENTER + radius * Math.cos(angle)).toFixed(2)} ${(CENTER - radius * Math.sin(angle)).toFixed(2)}`;
  };
  return [
    `M${at(OUTER_RADIUS, start)}`,
    `A${OUTER_RADIUS} ${OUTER_RADIUS} 0 0 1 ${at(OUTER_RADIUS, end)}`,
    `L${at(INNER_RADIUS, end)}`,
    `A${INNER_RADIUS} ${INNER_RADIUS} 0 0 0 ${at(INNER_RADIUS, start)}Z`,
  ].join("");
}

function drawSegments(parts: Part[], total: number): string[] {
  const widths = parts.map(({ tokens }) => Math.max(tokens / total, SMALLEST_SHARE));
  const fullWidth = widths.reduce((sum, width) => sum + width, 0);
  let end = 0;
  return widths.map((width) => {
    const start = end;
    end += width / fullWidth;
    return drawSegment(start, end);
  });
}

function formatPeriod(days: number): string {
  // The period reaches back from now, so two dates would make one day look like two.
  if (days === 1) return "Last 24 hours";
  const format = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${format(Date.now() - days * DAY)} to ${format(Date.now())}`;
}

/** A half ring split by model, above or next to a ranked list that doubles as its legend. */
export function ModelBreakdown({ models, days, highlights }: {
  models: ModelTotal[];
  days: number;
  /** The numbers above the breakdown, which the exported image repeats. */
  highlights: Highlight[];
}) {
  const [pickedKey, setPickedKey] = useState<string>();
  const { toast } = useFeedback();
  const total = models.reduce((sum, { tokens }) => sum + tokens, 0);
  if (total === 0) return null;
  const parts = splitIntoParts(models);
  const outlines = drawSegments(parts, total);
  const picked = parts.find(({ key }) => key === pickedKey);
  const pickOnHover = (key: string) => ({
    onPointerEnter: () => setPickedKey(key),
    onPointerLeave: () => setPickedKey(undefined),
  });
  const exportImage = async () => {
    try {
      const image = await drawShareImage({ highlights, parts, outlines, total, period: formatPeriod(days) });
      downloadFile(image, `gumball-${days === 1 ? "1-day" : `${days}-days`}.png`);
    } catch {
      toast("The image could not be made. Try another browser.");
    }
  };
  return (
    <figure className="stack-2">
      <figcaption className="row between">
        <h3>Models</h3>
        <Button isSmall onClick={exportImage}><Icon name="download" size={16} />Export image</Button>
      </figcaption>
      <div className="models">
        <div className="gauge">
          <svg
            viewBox="0 0 400 203"
            role="img"
            aria-label={parts.map(({ name, tokens }) => `${name} ${formatShare(tokens, total)}`).join(", ")}
          >
            <pattern id="gauge-dots" width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="6" cy="6" r="3" />
            </pattern>
            {parts.map(({ key, model, color }, index) => (
              <path
                key={key}
                d={outlines[index]}
                className={[model === undefined && "is-others", picked && picked.key !== key && "is-faded"].filter(Boolean).join(" ")}
                style={paint(color)}
                {...pickOnHover(key)}
              />
            ))}
          </svg>
          <p>
            <b>{formatTokens(picked?.tokens ?? total)}</b>
            <span>{picked ? `${picked.name}, ${formatShare(picked.tokens, total)}` : formatPeriod(days)}</span>
          </p>
        </div>
        <ol>
          {parts.map(({ key, model, name, note, tokens, color }) => (
            <li key={key} className={picked?.key === key ? "is-picked" : undefined} style={paint(color)} {...pickOnHover(key)}>
              <span className={model === undefined ? "logo is-others" : "logo"} style={{ color: pickInk(color) }}>{model !== undefined && <Logo model={model} />}</span>
              <span><b>{name}</b><small className="muted">{note}</small></span>
              <span className="num"><b>{formatTokens(tokens)}</b><small className="muted">{formatShare(tokens, total)}</small></span>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}
