// Artwork for the second look: round tokens, line icons, and the leaderboard drawn as stacks of chips.
// Load before page.js, which uses window.LOOK in place of its own pixel art.
{
const INK = "#1f1633";
const BODY = { Y: "#ffc52e", N: "#ddd6ee", O: "#ff9c6e" };
const LINES = {
  copy: '<rect x="9" y="9" width="11" height="11"/><path d="M5 15H3V3h12v2"/>',
  check: '<path d="M4 12.500l5.500 5.500L20 6.500"/>',
  warning: '<path d="M12 3.500L22 20.500H2z"/><path d="M12 10v4.500M12 17.400v.1"/>',
  hidden: '<rect x="4" y="11" width="16" height="10"/><path d="M7.500 11V7.500a4.500 4.500 0 0 1 9 0V11"/>',
  device: '<rect x="4.500" y="4" width="15" height="11"/><path d="M2 19.500h20"/>',
  download: '<path d="M12 3v12M7 10.500l5 5 5-5M4 20.500h16"/>',
  person: '<circle cx="12" cy="8" r="4.500"/><path d="M3.500 21c1-4.500 4.500-6 8.500-6s7.500 1.500 8.500 6"/>',
  invite: '<rect x="2.500" y="5" width="19" height="14"/><path d="M3.500 7l8.500 6.500L20.500 7"/>',
  clock: '<circle cx="12" cy="12" r="9.500"/><path d="M12 6.500V12l4 2.500"/>',
  close: '<path d="M5 5l14 14M19 5L5 19"/>',
};
const icon = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="square" stroke-linejoin="miter" style="flex:none" aria-hidden="true">${LINES[name]}</svg>`;

function token(face = "t", [body] = ["Y"], size = 24, label) {
  const mark = face === "t"
    ? `<path d="M23 12.500v17q0 5 6.500 5M16 20h14" fill="none" stroke="${INK}" stroke-width="5.500" stroke-linecap="round"/>`
    : `<text x="24" y="33" text-anchor="middle" font-size="26" font-weight="800" fill="${INK}">${face}</text>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" style="display:block;flex:none" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
    <circle cx="24" cy="24" r="22" fill="${BODY[body]}" stroke="${INK}" stroke-width="3.500"/><circle cx="24" cy="24" r="18.200" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="7 12.060"/>${mark}</svg>`;
}

/** The first five people as stacks of chips, so the picture is a real leaderboard. */
function hero(leaders) {
  const RADIUS = 52, TILT = 17, THICK = 19, BASE = 398;
  const colors = [["#ffc52e", "#fff"], ["#ff8d66", "#fff"], ["#ffffff", "#6a35f0"], ["#7fdcc0", "#fff"], ["#ff9fc6", "#fff"]];
  const order = [3, 1, 0, 2, 4], highest = leaders[0].value;
  const stacks = order.map((rank, place) => {
    const { name, value, label } = leaders[rank], [body, stripe] = colors[rank], x = 64 + place * 128, chips = Math.max(2, Math.round((value / highest) * 15));
    let drawing = "";
    for (let index = 0; index < chips; index++) {
      const y = BASE - index * THICK, left = x - RADIUS + [0, 3, -2, 1, -3][(index * 3 + rank) % 5];
      const side = `M${left} ${y - THICK}v${THICK}a${RADIUS} ${TILT} 0 0 0 ${RADIUS * 2} 0v${-THICK}a${RADIUS} ${TILT} 0 0 1 ${-RADIUS * 2} 0z`;
      const stripes = [[14, 12, 11.5], [43, 18, 16.5], [77, 12, 13]].map(([from, width, drop]) => `<rect x="${left + from}" y="${y - THICK + drop}" width="${width}" height="${THICK}" fill="${stripe}"/>`).join("");
      drawing += `<path d="${side}" fill="${body}"/>${stripes}<path d="${side}" fill="none" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"/>`;
      // Every chip gets its top, so none shows through where the next one sits slightly to the side.
      drawing += `<ellipse cx="${left + RADIUS}" cy="${y - THICK}" rx="${RADIUS}" ry="${TILT}" fill="${body}" stroke="${INK}" stroke-width="3.500"/>`;
      if (index === chips - 1) drawing += `<ellipse cx="${left + RADIUS}" cy="${y - THICK}" rx="${RADIUS * 0.62}" ry="${TILT * 0.6}" fill="none" stroke="${INK}" stroke-width="3"/>`;
    }
    return `${drawing}<text x="${x}" y="${BASE - chips * THICK - TILT - 13}" class="amount">${label}</text><text x="${x}" y="${BASE + 51}">${name}</text>`;
  });
  return `<svg viewBox="0 0 640 470" role="img" aria-label="Stacks of chips for the sample group's first five people: ${leaders.map(({ name, label }) => `${name} ${label}`).join(", ")}">${stacks.join("")}</svg>`;
}

window.LOOK = { icon, token, hero, roles: [["ink", "Text and outlines"], ["gold", "The main button, and your own mark"], ["lilac", "Selected tab or switch"], ["link", "Links, focus and checked boxes"]] };
}
