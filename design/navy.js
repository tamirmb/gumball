// Artwork for the navy look: one-ink tokens, line icons, and a month of usage drawn as counted dots.
// Load before page.js, which uses window.LOOK in place of its own pixel art.
{
const LINES = {
  copy: '<rect x="9" y="9" width="11" height="11"/><path d="M5 15H3V3h12v2"/>',
  check: '<path d="M4 12.500l5.500 5.500L20 6.500"/>',
  warning: '<path d="M12 3.500L22 20.500H2z"/><path d="M12 10v4.500M12 17.400v.1"/>',
  hidden: '<rect x="4" y="11" width="16" height="10"/><path d="M7.500 11V7.500a4.500 4.500 0 0 1 9 0V11"/>',
  device: '<rect x="4.500" y="4" width="15" height="11"/><path d="M2 19.500h20"/>',
  download: '<path d="M12 3v12M7 10.500l5 5 5-5M4 20.500h16"/>',
  person: '<circle cx="12" cy="8" r="4.500"/><path d="M3.500 21c1-4.500 4.500-6 8.500-6s7.500 1.500 8.500 6"/>',
  invite: '<rect x="2.500" y="5" width="19" height="14"/><path d="M3.500 6l8.500 7.500L20.500 6"/>',
  clock: '<circle cx="12" cy="12" r="9.500"/><path d="M12 6.500V12l4 2.500"/>',
  close: '<path d="M5 5l14 14M19 5L5 19"/>',
};
const icon = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="square" stroke-linejoin="miter" style="flex:none" aria-hidden="true">${LINES[name]}</svg>`;

/** First place is solid, second has a double ring, third a single one. The logo is the solid token. */
function token(face = "t", medal, size = 24, label) {
  const isSolid = face === "t" || String(face) === "1", ink = isSolid ? "var(--paper)" : "currentColor";
  const mark = face === "t"
    ? `<path d="M22.500 12v18q0 5 6.500 5M15.500 20h14" fill="none" stroke="${ink}" stroke-width="5"/>`
    : `<text x="24" y="32.500" text-anchor="middle" font-size="25" font-weight="600" fill="${ink}">${face}</text>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" style="display:block;flex:none" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
    <circle cx="24" cy="24" r="22.500" fill="${isSolid ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.500"/>${String(face) === "2" ? '<circle cx="24" cy="24" r="17.500" fill="none" stroke="currentColor" stroke-width="2"/>' : ""}${mark}</svg>`;
}

/** Each column group is a day and each lit dot is a fixed number of tokens. Unlit dots fill the rest of the board. */
function board(days, perDay, dotValue, rows, kind) {
  const PITCH = 10, columns = days.length * (perDay + 1) - 1, width = columns * PITCH, height = rows * PITCH;
  let lit = "";
  days.forEach(({ tokens }, day) => {
    for (let index = 0; index < Math.round(tokens / dotValue); index++) {
      const x = (day * (perDay + 1) + (index % perDay)) * PITCH + 5, y = height - Math.floor(index / perDay) * PITCH - 5;
      lit += `M${x - 3.6} ${y}a3.600 3.600 0 1 0 7.200 0a3.600 3.600 0 1 0-7.200 0`;
    }
  });
  const peak = days.reduce((best, day, index) => (day.tokens > days[best].tokens ? index : best), 0), top = 1 - Math.ceil(days[peak].tokens / dotValue / perDay) / rows;
  return `<div class="board-art ${kind}"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Tokens per day for the sample group, drawn as dots. ${days[peak].label} is far above every other day.">
    <pattern id="unlit-${kind}" width="${PITCH}" height="${PITCH}" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.300" fill="currentColor"/></pattern>
    <rect width="${width}" height="${height}" fill="url(#unlit-${kind})" opacity=".32"/><path d="${lit}" fill="currentColor"/></svg>
    <p class="flag" style="left:${(((peak + 1) * (perDay + 1)) * PITCH / width) * 100}%;top:${top * 100}%"><b>${days[peak].label}</b><br>One hour here was flagged as unusual.</p>
    <p class="key">One dot is ${dotValue / 1e6}M tokens. ${days[0].label} to ${days.at(-1).label}.</p></div>`;
}
const hero = (leaders, days) => board(days, 3, 4e6, 47, "wide") + board(days, 1, 12e6, 46, "small");

window.LOOK = { icon, token, hero, roles: [["ink", "All text, bars, and anything chosen"], ["muted", "Labels and notes"], ["edge", "Borders and rules"], ["banner", "Full-width color fields"], ["tint", "Hover, and a chosen option"], ["surface", "Row hover and code"]], drop: ["panel", "shadow", "link"], kinds: "kind-1" };
}
