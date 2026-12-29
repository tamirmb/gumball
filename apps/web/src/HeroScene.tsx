// The picture behind the home page's headline: a month of usage as a skyline of gumballs.
// The dots around the mouse light up, and the bar below or above it turns gold and rises a little.
import { useEffect, useRef } from "react";
import { SAMPLE_DAYS } from "./sampleUsage.js";

const PITCH = 10;
const COLUMNS = 160;
const ROWS = 56;
/** Empty sky above the picture, for when the section is taller. The section cuts off what it does not need. */
const EXTRA_SKY = 300 * PITCH;
const COLUMNS_PER_DAY = 5;
const TALLEST_BAR = 19;
/** Hangs in the sky like a sun. */
const TOKEN = { column: 126, row: 21, radius: 10.6 };
/** Everything further out than this is the token's darker rim. */
const RIM = 9.5;
/** The G pressed into its middle. */
const LETTER = [
  "  #####  ",
  " ####### ",
  "##     ##",
  "##       ",
  "##       ",
  "##   ####",
  "##   ####",
  "##     ##",
  "##     ##",
  " ####### ",
  "  #####  ",
];

/** How far the light around the mouse reaches, in dots, from the brightest ring outward. */
const LIGHT_RINGS = [3, 6, 9];
const HILL_LIGHT_RADIUS = 6;
/** How many dots the bar at the mouse rises. */
const RISE = 2;

const BUSIEST_DAY = Math.max(...SAMPLE_DAYS);

function heightOfBar(column: number): number {
  if (column % COLUMNS_PER_DAY === COLUMNS_PER_DAY - 1) return 0;
  const day = Math.floor(column / COLUMNS_PER_DAY) % SAMPLE_DAYS.length;
  return Math.round((SAMPLE_DAYS[day]! / BUSIEST_DAY) * TALLEST_BAR);
}

const heightOfHill = (column: number) => Math.round(17 + 5 * Math.sin(column / 13) + 3 * Math.sin(column / 5.3 + 2));

type Layer = "sky" | "token" | "imprint" | "hill" | "skyline";

function isImprinted(column: number, row: number): boolean {
  if (Math.hypot(column, row) > RIM) return true;
  return LETTER[row + (LETTER.length - 1) / 2]?.[column + (LETTER[0]!.length - 1) / 2] === "#";
}

function layerAt(column: number, row: number): Layer {
  const height = ROWS - row;
  if (height <= heightOfBar(column)) return "skyline";
  if (height <= heightOfHill(column)) return "hill";
  const [x, y] = [column - TOKEN.column, row - TOKEN.row];
  if (Math.hypot(x, y) > TOKEN.radius) return "sky";
  return isImprinted(x, y) ? "imprint" : "token";
}

/** A line without length, which its round ends turn into a circle. */
const drawDot = (column: number, row: number) => `M${(column + 0.5) * PITCH} ${(row + 0.5) * PITCH}h0`;

/** One path per layer. */
function drawLayers(): Record<Layer, string> {
  const paths: Record<Layer, string> = { sky: "", token: "", imprint: "", hill: "", skyline: "" };
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      paths[layerAt(column, row)] += drawDot(column, row);
    }
  }
  return paths;
}

const LAYERS = Object.entries(drawLayers());

/** What lights up around a point: the sky in rings, then the hills, then the bar. */
function drawLight(middleColumn: number, middleRow: number): string[] {
  const rings = LIGHT_RINGS.map(() => "");
  let hill = "";
  let bar = "";
  const reach = LIGHT_RINGS.at(-1)!;
  for (let row = Math.ceil(middleRow - reach); row <= Math.min(ROWS - 1, middleRow + reach); row += 1) {
    for (let column = Math.max(0, Math.ceil(middleColumn - reach)); column <= Math.min(COLUMNS - 1, middleColumn + reach); column += 1) {
      const distance = Math.hypot(column - middleColumn, row - middleRow);
      const ring = LIGHT_RINGS.findIndex((radius) => distance <= radius);
      const layer = layerAt(column, row);
      if (layer === "sky" && ring >= 0) rings[ring] += drawDot(column, row);
      if (layer === "hill" && distance <= HILL_LIGHT_RADIUS) hill += drawDot(column, row);
    }
  }
  const firstColumn = Math.floor(Math.round(middleColumn) / COLUMNS_PER_DAY) * COLUMNS_PER_DAY;
  for (let column = firstColumn; column < firstColumn + COLUMNS_PER_DAY - 1; column += 1) {
    for (let height = 1; height <= heightOfBar(column) + RISE; height += 1) bar += drawDot(column, ROWS - height);
  }
  return [...rings, hill, bar];
}

export function HeroScene() {
  const scene = useRef<SVGSVGElement>(null);
  const light = useRef<SVGGElement>(null);

  // Changes the picture directly, because rendering on every movement would be slow.
  useEffect(() => {
    const svg = scene.current!;
    // The headline and setup lie on top of the picture, so only the section sees every movement.
    const section = svg.parentElement!;
    const follow = (event: PointerEvent) => {
      const matrix = svg.getScreenCTM();
      if (event.pointerType !== "mouse" || !matrix) return;
      const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const column = Math.min(COLUMNS - 1, Math.max(0, x / PITCH - 0.5));
      drawLight(column, y / PITCH - 0.5).forEach((path, part) => light.current!.children[part]!.setAttribute("d", path));
      svg.classList.add("is-lit");
    };
    const stop = () => svg.classList.remove("is-lit");
    section.addEventListener("pointermove", follow);
    section.addEventListener("pointerleave", stop);
    return () => {
      section.removeEventListener("pointermove", follow);
      section.removeEventListener("pointerleave", stop);
    };
  }, []);

  return (
    <svg ref={scene} className="scene" aria-hidden viewBox={`0 0 ${COLUMNS * PITCH} ${ROWS * PITCH}`} preserveAspectRatio="xMaxYMax slice">
      <pattern id="sky-dots" width={PITCH} height={PITCH} patternUnits="userSpaceOnUse">
        <path className="sky" d={drawDot(0, 0)} />
      </pattern>
      <rect y={-EXTRA_SKY} width={COLUMNS * PITCH} height={EXTRA_SKY} fill="url(#sky-dots)" />
      {LAYERS.map(([layer, path]) => <path key={layer} className={layer} d={path} />)}
      <g ref={light} className="light">
        {LIGHT_RINGS.map((radius) => <path key={radius} />)}
        <path className="lit-hill" />
        <path className="lit-bar" />
      </g>
    </svg>
  );
}
