// Drives the design system page: pixel art, sample data, and the clickable sample app.
// All data here is made up. Totals are added up from the same generated sessions, so every screen agrees.
{
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const each = (list, template) => list.map(template).join("");

/* ---------- pixel art ---------- */
const COLORS = { K: "#1b1b3a", W: "#fff6d6", C: "#ffe3a3", T: "#d9a066", O: "#ff8a4c", o: "#c9572b", G: "#3fc7b0", g: "#1f8d80",
  B: "#7f8cff", b: "#3a45d6", Y: "#ffd23f", y: "#d19a00", R: "#e0485e", S: "#101725", M: "#59d1bd", P: "#4a3f7a", N: "#c9ccd6", n: "#8b90a3" };
/** Turns rows of characters into one path per color, merging neighbors so the file stays small. */
function sprite(rows, colors, size, label) {
  const paths = {};
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/([^. ])\1*/g)) (paths[run[1]] ??= []).push(`M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`);
  });
  return `<svg class="px" width="${size}" height="${size * rows.length / rows[0].length}" viewBox="0 0 ${rows[0].length} ${rows.length}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${
    Object.entries(paths).map(([key, parts]) => `<path fill="${colors[key] ?? "currentColor"}" d="${parts.join("")}"/>`).join("")}</svg>`;
}
const ICONS = {
  copy: [".#######....", ".#.....#....", ".#.....#....", ".#..#######.", ".#..#.....#.", ".#..#.....#.", ".####.....#.", "....#.....#.", "....#.....#.", "....#.....#.", "....#######.", "............"],
  check: ["............", "............", "..........##", ".........##.", "........##..", "##.....##...", ".##...##....", "..##.##.....", "...###......", "....#.......", "............", "............"],
  warning: [".....##.....", ".....##.....", "....####....", "....#..#....", "...##..##...", "...##..##...", "..###..###..", "..########..", ".####..####.", ".####..####.", "############", "............"],
  hidden: ["............", "...######...", "..##....##..", "..##....##..", "..##....##..", ".##########.", ".##########.", ".####..####.", ".####..####.", ".##########.", ".##########.", "............"],
  device: ["............", "..########..", "..#......#..", "..#......#..", "..#......#..", "..#......#..", "..#......#..", "..########..", "............", "############", ".##########.", "............"],
  download: [".....##.....", ".....##.....", ".....##.....", ".....##.....", "..#..##..#..", "..########..", "...######...", "....####....", ".....##.....", "............", "############", "............"],
  person: ["....####....", "...######...", "...######...", "...######...", "....####....", "............", "..########..", ".##########.", "############", "############", "............", "............"],
  invite: ["............", "############", "##........##", "#.##....##.#", "#...####...#", "#....##....#", "#..........#", "#..........#", "#..........#", "############", "............", "............"],
  clock: ["...######...", "..#......#..", ".#...##...#.", "#....##....#", "#....##....#", "#....#####.#", "#....#####.#", "#..........#", ".#........#.", "..#......#..", "...######...", "............"],
  close: ["............", ".##......##.", ".###....###.", "..###..###..", "...######...", "....####....", "....####....", "...######...", "..###..###..", ".###....###.", ".##......##.", "............"],
};
const icon = window.LOOK?.icon ?? ((name, size = 18) => sprite(ICONS[name], {}, size));

const FACES = {
  t: ["............", "....##......", "...#####....", "....##......", "....##......", "....##.#....", ".....###....", "............"],
  1: [".....##.....", "....###.....", ".....##.....", ".....##.....", ".....##.....", ".....##.....", "....####....", "............"],
  2: ["....###.....", "...##.##....", "......##....", ".....##.....", "....##......", "...##.......", "...#####....", "............"],
  3: ["...####.....", "......##....", "......##....", "....###.....", "......##....", "......##....", "...####.....", "............"],
};
/** The one mark of the product: a token. It is the logo, the medal and the empty state. */
function pixelToken(face = "t", [body, light, dark] = ["Y", "W", "y"], size = 24, label) {
  const rows = ["...KKKKKK...", ".KKLLLLLLKK.", ".KLBBBBBBDK.", "KLBBBBBBBBDK", "KLBBBBBBBBDK", "KLBBBBBBBBDK", "KLBBBBBBBBDK", "KLBBBBBBBBDK", "KLBBBBBBBBDK", ".KLBBBBBBDK.", ".KKDDDDDDKK.", "...KKKKKK..."]
    .map((row, y) => [...row].map((cell, x) => (FACES[face][y - 2]?.[x] === "#" ? "K" : cell)).join(""));
  return sprite(rows, { ...COLORS, B: COLORS[body], L: COLORS[light], D: COLORS[dark] }, size, label);
}
const token = window.LOOK?.token ?? pixelToken;
const MEDALS = { 1: ["Y", "W", "y"], 2: ["N", "W", "n"], 3: ["O", "C", "o"] };
const rankMark = (rank) => (rank === null ? "" : MEDALS[rank] ? token(rank, MEDALS[rank], 24, `Rank ${rank}`) : `<span class="num" style="padding-left:7px">${rank}</span>`);

const FONT = { 0: ["###", "#.#", "#.#", "#.#", "###"], 1: [".#.", "##.", ".#.", ".#.", "###"], 2: ["###", "..#", "###", "#..", "###"], 3: ["###", "..#", ".##", "..#", "###"],
  4: ["#.#", "#.#", "###", "..#", "..#"], 5: ["###", "#..", "###", "..#", "###"], 6: ["###", "#..", "###", "#.#", "###"], 7: ["###", "..#", ".#.", ".#.", ".#."],
  8: ["###", "#.#", "###", "#.#", "###"], 9: ["###", "#.#", "###", "..#", "###"], ".": [".", ".", ".", ".", "#"], B: ["##.", "#.#", "##.", "#.#", "##."], M: ["#.#", "###", "###", "#.#", "#.#"] };

/** A counting machine with the sample group's month on its screen, and stacks of what it counted. */
function drawMachine(reading) {
  const shapes = [];
  const box = (x, y, width, height, color) => shapes.push(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${COLORS[color]}"/>`);
  const stack = (x, count, body, light, dark) => {
    for (let index = 0; index < count; index++) {
      const y = 78 - 4 - index * 4, shift = (index * 7) % 5 === 2 ? 1 : 0;
      box(x + shift, y, 18, 4, "K"); box(x + 1 + shift, y, 16, 3, body); box(x + 2 + shift, y, 3, 3, light); box(x + 13 + shift, y, 4, 3, dark);
      for (const ridge of [7, 10]) box(x + ridge + shift, y, 1, 3, dark);
    }
    const top = 78 - count * 4;
    box(x + 1, top - 2, 16, 2, "K"); box(x + 3, top - 3, 12, 1, "K"); box(x + 3, top - 2, 12, 2, light); box(x + 5, top - 1, 8, 1, body);
  };
  // Hopper, with tokens waiting in it.
  for (const [x, y, body, dark] of [[60, 9, "O", "o"], [82, 9, "G", "g"], [71, 6, "Y", "y"]]) {
    box(x + 1, y, 10, 10, "K"); box(x, y + 1, 12, 8, "K"); box(x + 1, y + 1, 10, 8, body); box(x + 2, y + 1, 3, 2, "W"); box(x + 8, y + 3, 2, 5, dark);
  }
  box(52, 14, 50, 5, "K"); box(53, 15, 48, 3, "R"); box(56, 19, 42, 4, "K"); box(57, 19, 40, 3, "o");
  // Body.
  box(48, 23, 58, 55, "K"); box(50, 25, 54, 51, "C"); box(50, 25, 54, 2, "W"); box(97, 27, 7, 49, "T"); box(50, 73, 54, 3, "T");
  box(54, 30, 40, 21, "K"); box(56, 32, 36, 17, "S"); box(56, 32, 36, 1, "P");
  const letters = [...reading], width = letters.reduce((sum, letter) => sum + FONT[letter][0].length * 2 + 2, -2);
  let left = 56 + Math.round((36 - width) / 2);
  for (const letter of letters) {
    FONT[letter].forEach((row, y) => [...row].forEach((cell, x) => cell === "#" && box(left + x * 2, 36 + y * 2, 2, 2, "M")));
    left += FONT[letter][0].length * 2 + 2;
  }
  ["b", "O", "G", "Y"].forEach((color, index) => { box(55 + index * 10, 55, 7, 5, "K"); box(56 + index * 10, 55, 5, 4, color); });
  box(58, 65, 32, 8, "K"); box(60, 67, 28, 5, "P"); box(64, 68, 14, 3, "Y"); box(64, 68, 4, 3, "W"); box(75, 68, 3, 3, "y");
  // Lever.
  box(106, 40, 6, 6, "K"); box(106, 42, 5, 2, "n"); box(110, 26, 4, 18, "K"); box(111, 27, 2, 16, "N"); box(107, 17, 10, 10, "K"); box(108, 18, 8, 8, "R"); box(109, 19, 3, 2, "W");
  stack(4, 7, "O", "C", "o"); stack(26, 12, "B", "W", "b"); stack(114, 8, "Y", "W", "y"); stack(136, 5, "G", "W", "g");
  // Desk.
  box(0, 78, 158, 8, "K"); box(1, 79, 156, 3, "O"); box(1, 82, 156, 3, "o"); box(8, 86, 142, 3, "K");
  for (const [x, y, color] of [[12, 30, "Y"], [126, 20, "M"], [146, 42, "W"], [36, 12, "W"]]) { box(x + 2, y, 1, 5, color); box(x, y + 2, 5, 1, color); }
  return `<svg class="px" viewBox="0 0 158 89" role="img" aria-label="Pixel art of a token counting machine reading ${reading}, between four stacks of tokens">${shapes.join("")}</svg>`;
}

/* ---------- sample data ---------- */
const TODAY = Date.UTC(2026, 11, 17), DAY = 86_400_000, NOW_HOUR = 16;
const MODELS = {
  "claude-opus-5-6": { name: "Opus 5.6", input: 4, output: 20, read: 0.2, share: 0.46 },
  "claude-sonnet-5-6": { name: "Sonnet 5.6", input: 2, output: 10, read: 0.1, share: 0.33 },
  "claude-haiku-5-5": { name: "Haiku 5.5", input: 0.1, output: 0.5, read: 0.01, share: 0.17 },
  "gateway-custom": { name: "gateway-custom", share: 0.04 },
};
const APPS = { cli: { name: "Terminal", share: 0.58 }, "claude-vscode": { name: "VS Code", share: 0.27 }, "claude-desktop": { name: "Desktop app", share: 0.15 } };
const KINDS = ["Cache read", "Cache write", "Output", "Input"];
const GROUPS = {
  acme: { name: "Acme", children: ["engineering", "design", "data"] },
  engineering: { name: "Engineering", parent: "acme", children: ["platform", "mobile"], role: "" },
  platform: { name: "Platform", parent: "engineering", children: [], role: "Admin" },
  mobile: { name: "Mobile", parent: "engineering", children: [], role: "" },
  design: { name: "Design", parent: "acme", children: [], role: "", open: true },
  data: { name: "Data", parent: "acme", children: [], role: "" },
};
const PEOPLE = [
  ["Sam Okafor", "platform", 1.15], ["Alex Lindqvist", "platform", 1.5, "sudo_alex"], ["Priya Raman", "platform", 0.9], ["Jonas Weber", "platform", 0.5],
  ["Riley Tanaka", "mobile", 1.25], ["Mei Chen", "mobile", 0.75], ["Diego Santos", "mobile", 0.35], ["Hana Novak", "engineering", 0.6],
  ["Theo Martin", "design", 0.45], ["Ines Duarte", "design", 0.3], ["Omar Haddad", "data", 1.0], ["Lucia Ferri", "data", 0.65], ["Kofi Mensah", "data", 0.2], ["Noor Aziz", "data", 0], ["Wren Baker", null, 0],
].map(([name, group, weight, nickname], id) => ({ id, name, group, weight, nickname, isMe: id === 0, role: ["Owner", "Admin"][id] ?? "Member", email: `${name.split(" ")[0].toLowerCase()}@acme.example` }));

const SESSIONS = [];
{
  let seed = 20261217;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const choose = (options) => { let roll = random(); for (const [key, { share }] of Object.entries(options)) if ((roll -= share) < 0) return key; return Object.keys(options)[0]; };
  const add = (person, day, hour, model, app, responses, kinds) => {
    const price = MODELS[model], [read, write, output, input] = kinds;
    SESSIONS.push({ person: person.id, day, hour, model, app, responses, kinds, tokens: read + write + output + input,
      cost: price.input ? (read * price.read + write * price.input * 1.25 + output * price.output + input * price.input) / 1e6 : 0 });
  };
  for (let ago = 89; ago >= 0; ago--) {
    const day = TODAY - ago * DAY, isWeekend = [0, 6].includes(new Date(day).getUTCDay());
    for (const person of PEOPLE) {
      if (!person.weight || random() > (isWeekend ? 0.1 : 0.84)) continue;
      const count = Math.max(1, Math.round(person.weight * (1 + random() * 3.4) * (1.15 - ago / 260)));
      for (let index = 0; index < count; index++) {
        const responses = Math.round(12 + random() ** 2 * 130), hour = 8 + Math.floor(random() * 11);
        const read = 35_000 + random() * 45_000, write = 2_500 + random() * 3_500;
        if (ago === 0 && hour > NOW_HOUR) continue;
        add(person, day, hour, choose(MODELS), choose(APPS), responses, [read, write, 450 + random() * 600, 60 + random() * 220].map((value) => Math.round(value * responses)));
      }
    }
  }
  add(PEOPLE[6], Date.UTC(2026, 11, 9), 2, "claude-haiku-5-5", "cli", 2140, [402_600_000, 9_100_000, 1_310_000, 420_000]);
}

const isBelow = (group, ancestor) => group === ancestor || (group !== null && GROUPS[group].parent !== undefined && isBelow(GROUPS[group].parent, ancestor));
const membersOf = (id) => PEOPLE.filter(({ group }) => id === "acme" || (group && isBelow(group, id)));
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const count = (list, pick) => new Set(list.map(pick)).size;
const total = (list) => ({ cost: sum(list, (s) => s.cost), tokens: sum(list, (s) => s.tokens), responses: sum(list, (s) => s.responses), sessions: list.length,
  unpriced: sum(list.filter(({ model }) => !MODELS[model].input), (s) => s.tokens), days: count(list, (s) => s.day), people: count(list, (s) => s.person) });

/* ---------- number and date formats, the same rules as the app's format.ts ---------- */
const dollars = (value) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const plain = (value) => value.toLocaleString("en-US");
const short = (value) => value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
const priced = (usage) => (usage.tokens > 0 && usage.unpriced === usage.tokens ? "Unpriced" : usage.cost > 0 && usage.cost < 0.01 ? "&lt;$0.01" : dollars(usage.cost));
const show = (usage, metric) => (metric === "cost" ? priced(usage) : short(usage.tokens));
const date = (day, options = { month: "short", day: "numeric" }) => new Date(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
const isoDay = (day) => new Date(day).toISOString().slice(0, 10);
const niceCeiling = (value) => { if (value <= 0) return 1; const power = 10 ** Math.floor(Math.log10(value)); return [1, 2, 2.5, 5, 10].find((step) => step * power >= value * 0.999) * power; };

/* ---------- component templates ---------- */
const button = (label, attributes = "", kind = "") => `<button type="button" class="btn ${kind}" ${attributes}>${label}</button>`;
const seg = (key, value, options, label) => `<div class="seg" role="group" aria-label="${label}">${each(Object.entries(options), ([option, name]) =>
  `<button type="button" id="${key}-${option}" data-set="${key}" data-value="${option}" aria-pressed="${option === String(value)}">${name}</button>`)}</div>`;
const select = (key, value, options, label) => `<select class="select auto" id="pick-${key}" data-pick="${key}" aria-label="${label}">${each(Object.entries(options), ([option, name]) =>
  `<option value="${option}" ${option === value ? "selected" : ""}>${name}</option>`)}</select>`;
/** Text columns come first. The rest are numbers, right aligned so that digits line up. */
const table = (headers, texts, rows, kind = "rows") => `<div class="scroll"><table class="table ${kind}"><thead><tr>${each(headers, (header, column) => `<th ${headers[column] !== undefined && column >= texts ? 'class="r"' : ""}>${header}</th>`)}</tr></thead><tbody>${
  each(rows, ({ cells, me }) => `<tr ${me ? 'class="me"' : ""}>${each(cells, (cell, column) => `<td data-l="${headers[column]}" data-s="${headers[column].toLowerCase()}" ${column >= texts ? 'class="r"' : ""}>${cell}</td>`)}</tr>`)}</tbody></table></div>`;
const section = (title, body) => `<section class="sec"><h2>${title}</h2>${body}</section>`;
const tile = (label, value, note = "") => `<div ${value === "Hidden" ? 'class="is-hidden"' : ""}><dt>${label}</dt><dd class="v">${value}</dd>${note && `<dd>${note}</dd>`}</div>`;
const bar = (share, isHidden = false) => `<span class="bar ${isHidden ? "hidden" : ""}" aria-hidden="true"><span style="width:${share * 100}%"></span></span>`;
const barList = (title, items) => { const highest = Math.max(...items.map(({ value }) => value), 0) || 1; return `<figure class="stack-2"><h3>${title}</h3><ul class="bars">${
  each(items, (item) => `<li><div><span>${item.name}</span><span class="num">${item.label}</span></div>${bar(item.value / highest)}</li>`)}</ul></figure>`; };
const terminal = (lines, copy) => `<div class="term"><pre>${lines}</pre>${copy ? button("Copy", `data-copy="${copy}"`, "sm") : ""}</div>`;
const nameForm = (id, label, action, value = "", hint = "") => `<form class="inline-form" data-toast="Saved"><label class="field">${label}<input class="input" id="${id}" maxlength="100" value="${value}">${hint && `<small>${hint}</small>`}</label><button class="btn">${action}</button></form>`;
const check = (label, attributes) => `<label class="check"><input type="checkbox" ${attributes}><span>${label}</span></label>`;
const confirmForm = (id, target, action) => `<form class="inline-form" data-toast="In the real app, this would be gone now"><label class="field">Type ${target} to confirm<input class="input" id="${id}" autocomplete="off" data-confirm="${target}"></label><button class="btn danger solid" disabled>${action}</button></form>`;

function trendChart(title, points, metric, isPrivate) {
  const valueOf = (point) => (isPrivate && point.usage.people > 0 && point.usage.people < 3 ? null : point.usage[metric]);
  const ceiling = niceCeiling(Math.max(...points.map((point) => valueOf(point) ?? 0)));
  const tick = (value) => (metric === "tokens" ? short(value) : value >= 10_000 ? `$${short(value)}` : dollars(value).replace(/\.00$/, ""));
  const every = Math.ceil(points.length / 6);
  const describe = (point) => (valueOf(point) === null ? "Hidden: fewer than 3 people active" : show(point.usage, metric));
  const peak = points.reduce((best, point) => ((valueOf(point) ?? 0) > (valueOf(best) ?? 0) ? point : best));
  return `<figure class="stack-2"><div class="row between"><h3>${title}</h3><span class="small muted">Highest: ${peak.long}, ${describe(peak)}</span></div>
    <div class="chart"><div class="y" aria-hidden="true">${each([1, 0.5, 0], (share) => `<span>${tick(ceiling * share)}</span>`)}</div>
    <div class="plot"><div class="cols">${each(points, (point, index) => {
      const value = valueOf(point);
      return `<button type="button" aria-label="${point.long}: ${describe(point)}" data-tip="${describe(point)}|${point.long}|${point.usage.people} active" data-at="${(index + 0.5) / points.length}">${
        value === null ? '<span class="hidden"></span>' : `<span style="height:${(value / ceiling) * 100}%;min-height:${value > 0 ? 2 : 0}px"></span>`}</button>`; })}</div><div class="tip" hidden></div></div>
    <div class="x" aria-hidden="true">${each(points, (point, index) => `<span ${(index / every) % 2 === 1 ? 'class="alt"' : ""}>${index % every === 0 ? point.label : ""}</span>`)}</div></div>
    <details><summary>Show as table</summary>${table(["When", metric === "cost" ? "Cost" : "Tokens", "Active people"], 1, points.map((point) => ({ cells: [point.long, describe(point), point.usage.people] })))}</details></figure>`;
}

function kindStrip(list) {
  const parts = KINDS.map((name, index) => ({ name, index, value: sum(list, (s) => s.kinds[index]) })), all = sum(parts, (part) => part.value) || 1;
  const share = (value) => `${((value / all) * 100).toFixed(1)}%`;
  return `<figure class="stack-2"><h3>Kinds of token</h3><div class="strip" role="img" aria-label="${parts.map((part) => `${part.name} ${share(part.value)}`).join(", ")}">${
    each(parts, (part) => `<span style="flex:${part.value / all} 1 0;background:var(--kind-${part.index + 1})"></span>`)}</div><ul class="bars">${
    each(parts, (part) => `<li><div><span><i class="swatch" style="background:var(--kind-${part.index + 1})"></i>${part.name}</span><span class="num">${short(part.value)} <span class="muted">${share(part.value)}</span></span></div></li>`)}</ul></figure>`;
}

/* ---------- sample app ---------- */
const PERIODS = { today: "Today", week: "This week", month: "This month", "30days": "Last 30 days", all: "All time", custom: "Custom range" };
const state = { screen: "leaderboard", group: "acme", period: "30days", metric: "cost", rank: "people", model: "", app: "", days: "30", role: "manager", width: "full", shows: false, from: "2026-11-18", to: "2026-12-17", rows: 8, share: {}, invite: false };
const start = () => ({ today: TODAY, week: TODAY - 3 * DAY, month: Date.UTC(2026, 11, 1), "30days": TODAY - 29 * DAY, all: 0, custom: Date.parse(state.from) })[state.period];
const isPrivate = () => state.role === "member" && !state.shows;

function topbar(active) {
  const link = (screen, label) => `<button type="button" class="navlink" data-go="${screen}" ${active === screen ? 'aria-current="page"' : ""}>${label}</button>`;
  return `<header class="topbar"><a class="brand" href="#sample-app">${token()}tokencount</a><nav aria-label="Main">${link("usage", "My usage")}${link("leaderboard", "Acme")}${link("new-group", "New group")}</nav>
    <div class="row account">${link("account", "sam@acme.example")}${button("Sign out", 'data-go="sign-in"', "sm")}</div></header>`;
}
const page = (active, body) => `<div class="app-in">${topbar(active)}<div class="stack-3">${body}</div></div>`;
const gate = (body) => `<div class="gate"><div class="brand">${token()}tokencount</div><div class="panel lift stack-2">${body}</div></div>`;

function selected() {
  const members = new Set(membersOf(state.group).map(({ id }) => id)), end = state.period === "custom" ? Date.parse(state.to) : TODAY;
  const inPeriod = SESSIONS.filter((s) => members.has(s.person) && s.day >= start() && s.day <= end);
  return { inPeriod, list: inPeriod.filter((s) => (!state.model || s.model === state.model) && (!state.app || s.app === state.app)) };
}

function leaderboard(list) {
  const { metric, group, rank } = state, children = GROUPS[group].children, isByPeople = rank === "people" || children.length === 0;
  if (isByPeople && isPrivate()) return `<div class="empty">${icon("hidden", 36)}<h3>Only managers can see each person's usage here</h3><p>The overview shows the group as a whole.</p>${button("Open the overview", 'data-go="overview"')}</div>`;
  const entries = isByPeople
    ? membersOf(group).map((person) => ({ person, usage: total(list.filter((s) => s.person === person.id)) })).filter(({ usage }) => usage.sessions > 0)
        .map(({ person, usage }) => ({ usage, me: person.isMe, name: `${person.nickname ? (state.role === "manager" ? `${person.name} <span class="muted">(${person.nickname})</span>` : person.nickname) : person.name}${person.isMe ? ' <span class="tag you">You</span>' : ""}`, details: [usage.days, usage.sessions, plain(usage.responses)] }))
    : children.map((id) => { const usage = total(list.filter((s) => isBelow(PEOPLE[s.person].group, id))), isHidden = isPrivate() && usage.people > 0 && usage.people < 3;
        return { usage: isHidden ? null : usage, name: `<button type="button" class="linkish" data-group="${id}">${GROUPS[id].name}</button>`, details: [`${usage.people} of ${membersOf(id).length}`, ...(isHidden ? ["Hidden", "Hidden"] : [usage.sessions, plain(usage.responses)])] }; });
  if (entries.length === 0) return `<div class="empty">${token("t", MEDALS[2], 36)}<h3>No shared usage in this period</h3><p>Try a longer period, or clear the model and app filters.</p></div>`;
  entries.sort((left, right) => (right.usage?.[metric] ?? -1) - (left.usage?.[metric] ?? -1));
  const highest = entries[0].usage?.[metric] || 1, other = metric === "cost" ? "tokens" : "cost", titles = { cost: "Cost", tokens: "Tokens" };
  const hidden = '<span class="tag hidden"><span>Hidden</span></span>';
  return table(["Rank", "Name", titles[metric], "", titles[other], isByPeople ? "Active days" : "Active people", "Sessions", "Responses"], 4, entries.map(({ usage, name, details, me }, index) => ({ me, cells: [
    rankMark(usage ? index + 1 : null), name, usage ? `<b class="num">${show(usage, metric)}</b>` : hidden, bar(usage ? usage[metric] / highest : 0, !usage), usage ? show(usage, other) : "Hidden", ...details] })), "board")
    + (isByPeople ? "" : `<p class="small muted">Someone in two subgroups counts toward both.${entries.some(({ usage }) => !usage) ? " Totals are hidden where fewer than 3 people were active." : ""}</p>`);
}

function trendPoints(list) {
  const step = (key, label, long, match) => ({ key, label, long, usage: total(list.filter(match)) });
  if (state.period === "today") return Array.from({ length: NOW_HOUR + 1 }, (_, hour) => step(hour, `${String(hour).padStart(2, "0")}:00`, `${String(hour).padStart(2, "0")}:00`, (s) => s.hour === hour));
  if (state.period === "all") return [8, 9, 10, 11].map((month) => step(month, date(Date.UTC(2026, month, 1), { month: "short" }), date(Date.UTC(2026, month, 1), { month: "long", year: "numeric" }), (s) => new Date(s.day).getUTCMonth() === month));
  const first = start(), last = state.period === "custom" ? Date.parse(state.to) : TODAY;
  return Array.from({ length: Math.max(1, Math.round((last - first) / DAY) + 1) }, (_, index) => { const day = first + index * DAY; return step(day, date(day), date(day, { weekday: "short", month: "short", day: "numeric" }), (s) => s.day === day); });
}

function overview(list) {
  const usage = total(list), members = membersOf(state.group), { metric } = state, isHidden = isPrivate() && usage.people > 0 && usage.people < 3;
  const mix = (key, names) => Object.keys(names).map((id) => ({ name: names[id].name, usage: total(list.filter((s) => s[key] === id)) })).filter((item) => item.usage.tokens > 0)
    .map((item) => ({ name: item.name, value: item.usage[metric], label: show(item.usage, metric) })).sort((left, right) => right.value - left.value);
  const tiles = `<dl class="tiles">${tile("Cost", isHidden ? "Hidden" : priced(usage), !isHidden && usage.unpriced ? `${short(usage.unpriced)} tokens have no known price` : "")}${tile("Tokens", isHidden ? "Hidden" : short(usage.tokens))}${
    tile("Active people", `${usage.people} of ${members.length}`, `${members.filter(({ weight }) => weight).length} sharing usage`)}${tile("Sessions", isHidden ? "Hidden" : plain(usage.sessions), isHidden ? "" : `${plain(usage.responses)} responses`)}</dl>`;
  if (isHidden) return `${tiles}<p class="note">${icon("hidden")}Totals are hidden because fewer than 3 people were active in this period.</p>`;
  if (!usage.tokens) return `${tiles}<p class="note">No shared usage in this period.</p>`;
  const unit = { today: "hour", all: "month" }[state.period] ?? "day", points = trendPoints(list);
  return `<div class="stack-3">${tiles}${points.length > 1 ? trendChart(`${metric === "cost" ? "Cost" : "Tokens"} per ${unit}`, points, metric, isPrivate()) : ""}<div class="two">${barList("Models", mix("model", MODELS))}${barList("Apps", mix("app", APPS))}</div>${kindStrip(list)}</div>`;
}

const optionsIn = (list, key, names, everything) => ({ "": everything, ...Object.fromEntries(Object.keys(names).filter((id) => list.some((s) => s[key] === id) || state[key] === id).map((id) => [id, names[id].name])) });
function usageTab(tab) {
  const { inPeriod, list } = selected(), isManager = state.role === "manager";
  const unusual = isManager && ["acme", "engineering", "mobile"].includes(state.group) && list.find((s) => s.responses === 2140);
  return `<div class="stack-2"><div class="toolbar">${seg("period", state.period, PERIODS, "Period")}${state.period === "custom" ? `<div class="row"><label class="row small">From <input class="input" style="width:auto" type="date" id="from" data-date="from" min="2026-09-19" max="2026-12-17" value="${state.from}"></label><label class="row small">To <input class="input" style="width:auto" type="date" id="to" data-date="to" min="2026-09-19" max="2026-12-17" value="${state.to}"></label></div>` : ""}
    <div class="row">${seg("metric", state.metric, { cost: "Cost", tokens: "Tokens" }, "Metric")}${tab === "leaderboard" && GROUPS[state.group].children.length ? seg("rank", state.rank, { people: "People", subgroups: "Subgroups" }, "Rank") : ""}
    ${select("model", state.model, optionsIn(inPeriod, "model", MODELS, "All models"), "Model")}${select("app", state.app, optionsIn(inPeriod, "app", APPS, "All apps"), "App")}</div></div>
    ${tab === "leaderboard" ? leaderboard(list) : overview(list)}
    <div class="row between" style="margin-top:24px"><p class="small muted prose">${state.metric === "cost" ? "Cost is what this usage would cost at Claude API prices, not what anyone was billed. " : ""}Days follow Europe/London time.</p>${isManager ? button(`${icon("download", 16)}Download CSV`, 'data-toast="The real app downloads a CSV here"', "sm") : ""}</div></div>
    ${unusual ? section(`Unusual usage <span class="tag warn">1</span>`, `<p class="prose">These hours look too high to be right. They still count in the totals. Only managers see this list.</p>${
      table(["Name", "Hour", "Why", "Tokens", "Responses"], 3, [{ cells: ["Diego Santos", "Dec 9, 2026, 2:00 AM", "More than one person can use in an hour", short(unusual.tokens), plain(unusual.responses)] }])}`) : ""}`;
}

function peopleTab() {
  const isManager = state.role === "manager", isTop = state.group === "acme", people = isTop ? PEOPLE : PEOPLE.filter(({ group }) => group === state.group), children = GROUPS[state.group].children;
  const below = (ids, depth = 0) => ids.flatMap((id) => [[id, depth], ...below(GROUPS[id].children, depth + 1)]);
  const roleOf = (person) => (isTop ? person.role : person.isMe ? "Admin" : "Member");
  const roles = (person) => (isManager ? select(`role-${person.id}`, roleOf(person), Object.fromEntries((isTop ? ["Owner", "Admin", "Member"] : ["Admin", "Member"]).map((role) => [role, role])), `Role of ${person.name}`) : `<span class="tag">${roleOf(person)}</span>`);
  const list = isManager
    ? table(isTop ? ["Name", "Email", "Sharing usage", "Role", ""] : ["Name", "Role", ""], isTop ? 4 : 2, people.map((person) => ({ me: person.isMe, cells: [person.name + (person.isMe ? ' <span class="tag you">You</span>' : ""),
        ...(isTop ? [person.email, person.weight ? '<span class="tag ok">Sharing</span>' : '<span class="tag">Not yet</span>'] : []), roles(person), button(person.isMe && !isTop ? "Leave" : "Remove", `data-ask="remove" data-name="${person.name}"`, "sm")] })))
    : table(["Name", "Role"], 2, people.map((person) => ({ me: person.isMe, cells: [person.name + (person.isMe ? ' <span class="tag you">You</span>' : ""), roles(person)] })));
  return `${section("People", people.length ? list : "<p>Nobody is directly in this group yet.</p>")}
    ${children.length || isManager ? section("Subgroups", `${children.length ? table(["Name", "Your role", "People", ""], 2, below(children).map(([id, depth]) => ({ cells: [`<button type="button" class="linkish" style="margin-left:${depth * 24}px" data-group="${id}">${GROUPS[id].name}</button>`,
      GROUPS[id].role ? `<span class="tag">${GROUPS[id].role}</span>` : "", membersOf(id).length, GROUPS[id].open ? button("Join", `data-toast="You joined ${GROUPS[id].name}"`, "sm") : ""] }))) : ""}${isManager ? nameForm("new-subgroup", "New subgroup", "Add") : ""}`) : ""}
    ${isManager ? section("Invites", `<p>An invite link works for 7 days and up to 25 people.</p>${state.invite ? `<div class="panel lift stack-2"><h3>Copy this link now. It will not be shown again.</h3><div class="copyline"><code>https://tokens.acme.example/invite?token=k3Vq9xT2mB7r</code>${button(`${icon("copy", 16)}Copy`, 'data-copy="https://tokens.acme.example/invite?token=k3Vq9xT2mB7r"')}</div></div>` : button(`${icon("invite", 16)}Create invite link`, 'data-set="invite" data-value="yes"', "primary")}${
      table(["Expires", "Places left", ""], 1, [{ cells: ["Dec 22, 2026, 9:14 AM", 18, button("Cancel", 'data-toast="Invite canceled"', "sm")] }])}`) : ""}`;
}

function settingsTab() {
  const group = GROUPS[state.group], isTop = state.group === "acme", isManager = state.role === "manager";
  if (!isTop) return section("Settings", `${nameForm("group-name", "Group name", "Rename", group.name)}${check(`Anyone in Acme can join this subgroup`, group.open ? 'id="self-join" checked' : 'id="self-join"')}
      <label class="field" style="max-width:28rem">Inside${select("parent", group.parent, Object.fromEntries(Object.entries(GROUPS).filter(([id]) => !isBelow(id, state.group)).map(([id, { name }]) => [id, name])), "Inside")}</label>`)
    + `<section class="zone"><h2>Delete subgroup</h2><p>People stay in Acme.</p>${button(`Delete ${group.name}`, `data-ask="subgroup" data-name="${group.name}"`, "danger")}</section>`;
  return `${section("Your nickname", `<p class="prose">Members see it on leaderboards instead of your name. People who manage the group still see your name too.</p>${nameForm("nickname", "Nickname", "Save")}`)}
    ${isManager ? `${section("Settings", `${nameForm("group-name", "Group name", "Rename", "Acme")}<div>${check("Anyone with an acme.example Google account can join without an invite", 'id="domain-join" checked')}${check("Members can see each person's usage", `id="shows" data-shows ${state.shows ? "checked" : ""}`)}</div>
      <label class="field" style="max-width:28rem">Timezone for days, weeks and months${select("zone", "Europe/London", { "Europe/London": "Europe/London", "America/New_York": "America/New_York", UTC: "UTC" }, "Timezone")}</label>`)}
      <section class="zone"><h2>Delete group</h2><p class="prose">This deletes Acme and all of its subgroups for everyone in it, and cannot be undone. People keep their accounts and their own usage.</p>${confirmForm("delete-group", "Acme", "Delete Acme")}</section>` : ""}`;
}

function groupPage(tab) {
  const group = GROUPS[state.group], ancestors = []; for (let id = group.parent; id; id = GROUPS[id].parent) ancestors.unshift(id);
  const canSet = state.group === "acme" || state.role === "manager", tabs = { leaderboard: "Leaderboard", overview: "Overview", people: "People", ...(canSet && { settings: "Settings" }) }, current = tabs[tab] ? tab : "leaderboard";
  return page("leaderboard", `<div class="stack-2">${ancestors.length ? `<nav class="crumbs" aria-label="Parent groups">${each(ancestors, (id) => `<button type="button" class="linkish" data-group="${id}">${GROUPS[id].name}</button><span>/</span>`)}</nav>` : ""}
    <h1 class="typed">${group.name}</h1>${group.children.length ? `<nav class="row" aria-label="Subgroups">${each(group.children, (id) => `<button type="button" class="btn sm" data-group="${id}">${GROUPS[id].name}</button>`)}</nav>` : ""}
    <nav class="tabs" aria-label="Group pages">${each(Object.entries(tabs), ([id, name]) => `<button type="button" id="tab-${id}" data-go="${id}" ${id === current ? 'aria-current="page"' : ""}>${name}</button>`)}</nav></div>
    ${current === "people" ? peopleTab() : current === "settings" ? settingsTab() : usageTab(current)}`);
}

const DEVICES = [["studio-mac", "Studio Mac", "Last sync 4 minutes ago", '<span class="tag ok">Up to date</span>', "shared"], ["thinkpad", "ThinkPad", "Last sync Dec 8, 2026, 6:02 PM", '<span class="tag warn">Quiet for 9 days</span>', "private"], ["old-laptop", "Old laptop", "Last sync Oct 21, 2026, 11:40 AM", '<span class="tag">Unlinked</span>', "private"]];
function usagePage() {
  const mine = SESSIONS.filter((s) => s.person === 0 && s.day > TODAY - Number(state.days) * DAY), usage = total(mine);
  const groups = Object.values(Object.groupBy(mine, (s) => `${s.day}|${s.model}|${s.app}`)).map((list) => ({ list, day: list[0].day, ...total(list) })).sort((left, right) => right.day - left.day || right.tokens - left.tokens);
  const cells = (list, usage) => [plain(usage.responses), ...[3, 2, 0, 1].map((kind) => plain(sum(list, (s) => s.kinds[kind]))), plain(usage.tokens)];
  return page("usage", `<section class="stack-2"><div class="row between"><h1>My usage</h1>${seg("days", state.days, { 7: "7 days", 30: "30 days", 90: "90 days" }, "Period")}</div>
    <dl class="tiles three">${tile("Tokens", short(usage.tokens), plain(usage.tokens))}${tile("Responses", plain(usage.responses))}${tile("Active days", `${usage.days} of ${state.days}`)}</dl>
    ${table(["Day", "Model", "App", "Responses", "Input", "Output", "Cache read", "Cache write", "Total"], 3, groups.slice(0, state.rows).map((row) => ({ cells: [isoDay(row.day), MODELS[row.list[0].model].name, APPS[row.list[0].app].name, ...cells(row.list, row)] })), "sticky")}
    ${groups.length > state.rows ? button(`Show all ${groups.length} rows`, 'data-set="rows" data-value="999"') : ""}</section>
    ${section("Devices", `<div>${each(DEVICES, ([id, name, sync, tag, share]) => { const value = state.share[id] ?? share; return `<div class="device">${icon("device", 36)}<div><h3>${name} ${tag}</h3><p class="small muted">${sync}</p></div>
      <div class="row">${tag.includes("Unlinked") ? "" : button("Unlink", `data-ask="unlink" data-name="${name}"`, "sm")}${button("Delete", `data-ask="device" data-name="${name}"`, "sm danger")}</div>
      <div class="shares"><label>Acme <select class="select auto" id="share-${id}" data-share="${id}" data-name="${name}"><option value="private" ${value === "private" ? "selected" : ""}>Not shared</option>${value === "shared" ? '<option value="shared" selected>Shared since 11/16/2026</option>' : tag.includes("Unlinked") ? "" : '<option value="now">Share from now on</option><option value="history">Share, including the last 30 days</option>'}</select></label></div></div>`; })}</div>`)}
    ${section("Groups", table(["Name", ""], 1, [{ cells: ['<button type="button" class="linkish" data-group="acme">Acme</button>', button("Leave Acme", 'data-ask="leave" data-name="Acme"', "sm")] }, { cells: ["Acme Research", button("Join Acme Research", 'data-toast="You joined Acme Research"', "sm")] }]))}`);
}

const SETUP = ["npm install -g https://tokens.acme.example/collector.tgz", "tokencount login --server https://tokens.acme.example", "tokencount sync", "tokencount install-hook"];
/** Each screen of the app: its name in the picker, its address, how it is drawn, and what is different from the prototype. */
const SCREENS = {
  "sign-in": ["Sign in", "/", () => gate(`<h1>Sign in</h1><p>See how your group uses Claude Code.</p>${button("Continue with Google", 'data-go="usage" style="width:100%"', "primary")}`), "The form sits in a raised panel, with one main button on the page."],
  device: ["Link a device", "/device", () => gate(`<h1>Link a device</h1><p>Only approve this if you just ran <code>tokencount login</code> and your terminal shows the same code.</p><input class="input code-input" id="login-code" aria-label="Login code" autocomplete="off" value="KTRX-48BN">
      <p class="small muted">The device can then upload token counts, models, session IDs and times to your account. It never sends messages, code or file names.</p>
      <fieldset><legend class="field" style="margin-bottom:8px">Share this device's usage with Acme?</legend><div class="options">${each(["Yes, including the last 30 days", "Yes, from now on", "No, keep it private"], (label, index) => `<label class="check"><input type="radio" name="share" id="share-choice-${index}" data-answer><span>${label}</span></label>`)}</div></fieldset>
      <div class="row">${button("Approve", 'data-go="linked" data-needs-answer disabled', "primary")}${button("Deny", 'data-go="denied"')}</div>`), "The code is the largest thing here, so it is easy to compare with the terminal. Approve stays off until the sharing question has an answer."],
  linked: ["Device linked", "/device", () => gate(`${icon("check", 48)}<h1>Device linked</h1><p>You can close this page and return to your terminal.</p>${button("Go to my usage", 'data-go="usage"')}`), "A finished step gets a picture and one way onward."],
  denied: ["Login denied", "/device", () => gate(`${icon("close", 48)}<h1>Login denied</h1><p>The device was not linked to your account.</p>${button("Go to my usage", 'data-go="usage"')}`), "Same layout as success. Denying is a normal choice, so nothing turns red."],
  invite: ["Invite", "/invite", () => gate(`<h1>Join <span class="typed">Acme</span></h1><p>You will join Acme and its subgroup Platform.</p><p class="note">${icon("hidden")}<span>Joining does not share your usage. You choose that separately for each device.</span></p>${button("Join Acme", 'data-go="leaderboard" style="width:100%"', "primary")}`), "The privacy promise is a note of its own instead of the end of a paragraph."],
  "invite-expired": ["Expired invite", "/invite", () => gate(`<h1>Invite not available</h1><p class="note bad">${icon("warning")}<span>This invite has expired or was already used. Ask for a new one.</span></p>${button("Go to my usage", 'data-go="usage"')}`), "Errors say what happened and what to do next."],
  start: ["First run", "/", () => page("usage", `<section class="stack-2"><h1>My usage</h1><div class="empty">${token("t", MEDALS[1], 48)}<h3>No usage yet</h3><p>Link a computer to start counting. You need Node.js 22.13 or later.</p></div></section>${section("Link this computer", `${terminal(SETUP.map((line) => `<i>$ </i>${line}`).join("\n"), SETUP.join("\n"))}
      <p class="prose">The last command keeps your usage up to date while you use Claude Code. Only token counts are sent, never prompts, code or file names. To see exactly what would be sent, run <code>tokencount sync --dry-run --json</code>.</p>`)}`), "Setup comes first on an empty page, and all four commands copy at once."],
  usage: ["My usage", "/", usagePage, "Three totals sit above the table, which starts short. Each device is a card with a sync status, so one that stopped syncing stands out."],
  leaderboard: ["Leaderboard", "/groups/acme", () => groupPage("leaderboard"), "Period, metric and ranking are one-press switches instead of dropdowns. The top three get tokens, and your own row is tinted."],
  overview: ["Overview", "/groups/acme?tab=overview", () => groupPage("overview"), "The four totals share one ruled block. Kinds of token becomes a single split bar, because cache reads dwarf the rest."],
  people: ["People", "/groups/acme?tab=people", () => groupPage("people"), "Sharing status and roles read as tags. Creating an invite is the one main button."],
  settings: ["Settings", "/groups/acme?tab=settings", () => groupPage("settings"), "Deleting is fenced off in red at the bottom. Turn on “Members can see each person's usage”, then view as a member."],
  "new-group": ["New group", "/new-group", () => page("new-group", `<section class="stack-2"><h1>New group</h1><p class="prose">You will be its owner. You can invite people and add subgroups, such as departments and teams, next.</p><form class="inline-form" data-toast="Group created"><label class="field">Group name<input class="input" id="new-group-name" maxlength="100"></label><button class="btn primary">Create</button></form></section>`), "The field has a visible label instead of only a placeholder."],
  account: ["Account", "/account", () => page("account", `<h1>Account</h1>${section("Your data", `<p>Everything stored about you, including your usage per hour, as a JSON file.</p>${button(`${icon("download", 16)}Download my data`, 'data-toast="The real app downloads a JSON file here"')}`)}
      <section class="zone"><h2>Delete account</h2><p class="prose">This erases your account, devices and usage, and removes you from every group and leaderboard. A group with nobody else in it is deleted too. It cannot be undone. Backups are overwritten within about 30 days.</p>${confirmForm("delete-account", "sam@acme.example", "Delete my account")}</section>`), "Exporting is a plain button. Deleting uses the same red fence as groups."],
  offline: ["Server unreachable", "/", () => gate(`<h1>Cannot reach tokencount</h1><p class="note bad">${icon("warning")}<span>Check your connection and reload the page.</span></p>`), "The full-page version of an error note."],
};
const ASKS = {
  unlink: (name) => [`Unlink ${name}?`, "Usage it already uploaded is kept, and stays shared.", "Unlink", ""],
  device: (name) => [`Delete ${name}?`, "This also deletes all usage it uploaded. It cannot be undone.", "Delete", "danger solid"],
  private: (name) => [`Stop sharing ${name}?`, "Acme will no longer see any usage from it.", "Stop sharing", ""],
  leave: (name) => [`Leave ${name}?`, "It will no longer see any of your usage.", "Leave", ""],
  remove: (name) => [`Remove ${name}?`, "They lose access to Acme and all of its subgroups.", "Remove", "danger solid"],
  subgroup: (name) => [`Delete ${name}?`, "People stay in Acme.", "Delete", "danger solid"],
};
const GROUP_TABS = ["leaderboard", "overview", "people", "settings"];

function render() {
  const [name, path, draw, note] = SCREENS[state.screen], focused = document.activeElement?.id, scroll = $("#picker").scrollLeft;
  $("#app").innerHTML = draw();
  $("#path").textContent = `tokens.acme.example${GROUP_TABS.includes(state.screen) && state.group !== "acme" ? path.replace("acme", `acme/${state.group}`) : path}`;
  $("#screen-note").textContent = `${name}: ${note}`;
  $("#stage").dataset.width = state.width;
  $("#picker").innerHTML = each(Object.entries(SCREENS), ([id, [label]]) => `<button type="button" id="screen-${id}" data-go="${id}" aria-pressed="${id === state.screen}">${label}</button>`);
  $("#picker").scrollLeft = scroll;
  $("#view-options").innerHTML = seg("role", state.role, { manager: "As owner", member: "As member" }, "See the app as") + seg("width", state.width, { full: "Desktop", phone: "Phone" }, "Width");
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

let toastTimer;
function toast(message) {
  $("#toasts").innerHTML = `<div class="toast">${icon("check", 16)}<span></span></div>`;
  $("#toasts span").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("#toasts").innerHTML = ""; }, 2600);
}
function ask(kind, name) {
  const [title, body, action, style] = ASKS[kind](name), dialog = $("#ask");
  dialog.innerHTML = `<form method="dialog" class="dialog"><h2 class="typed" id="ask-title">${title}</h2><p>${body}</p><div class="row"><button class="btn ${style || "primary"}" value="yes">${action}</button><button class="btn" value="no" autofocus>Cancel</button></div></form>`;
  dialog.returnValue = "no";
  dialog.onclose = () => { if (dialog.returnValue === "yes") { if (kind === "private") state.share[dialog.dataset.device] = "private"; toast("Done. The sample data stays as it is."); } render(); };
  dialog.showModal();
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-go],[data-group],[data-set],[data-ask],[data-toast]:not(form),[data-copy]");
  if (!target) return;
  const { go, group, set, value, ask: question, toast: message, copy, name } = target.dataset;
  if (copy) { try { await navigator.clipboard.writeText(copy); toast("Copied"); } catch { toast("Copying is blocked here. Select the text instead."); } return; }
  if (question) return ask(question, name);
  if (message) return toast(message);
  if (go) { if (target.closest(".topbar, #picker") || !GROUP_TABS.includes(go)) state.group = "acme"; state.screen = go; state.rows = 8; state.invite = false; }
  if (group) { state.group = group; if (!GROUP_TABS.includes(state.screen)) state.screen = "leaderboard"; state.invite = false; }
  if (set) state[set] = set === "rows" ? Number(value) : value;
  render();
  if ((go || group) && $("#stage").getBoundingClientRect().top < 0) $("#sample-app").scrollIntoView();
});
document.addEventListener("change", ({ target }) => {
  const { pick, share, date: key, shows, answer } = target.dataset;
  if (pick === "model" || pick === "app") { state[pick] = target.value; render(); }
  else if (pick) toast("Saved");
  if (share && target.value === "private") { $("#ask").dataset.device = share; ask("private", target.dataset.name); }
  else if (share) { state.share[share] = "shared"; render(); toast("Now shared with Acme"); }
  if (key && target.value) { state[key] = target.value; if (state.from > state.to) [state.from, state.to] = [state.to, state.from]; render(); }
  if (shows !== undefined) { state.shows = target.checked; toast("Saved"); }
  if (answer !== undefined) $("[data-needs-answer]").disabled = false;
});
document.addEventListener("input", ({ target }) => { const { confirm } = target.dataset; if (confirm) $("button", target.form).disabled = target.value.toLowerCase() !== confirm.toLowerCase(); });
document.addEventListener("submit", (event) => { if (event.target.method === "dialog") return; event.preventDefault(); toast(event.target.dataset.toast ?? "Saved"); });

const showTip = ({ target }) => {
  const column = target.closest?.("[data-tip]"); if (!column) return;
  const tip = $(".tip", column.closest(".plot")), [value, when, active] = column.dataset.tip.split("|"), at = Number(column.dataset.at);
  tip.innerHTML = `<b>${value}</b>${when}<br>${active}`; tip.hidden = false;
  tip.style.left = at < 0.5 ? `calc(${at * 100}% + 14px)` : "auto"; tip.style.right = at < 0.5 ? "auto" : `calc(${(1 - at) * 100}% + 14px)`;
};
const hideTip = ({ target }) => { const plot = target.closest?.(".plot"); if (plot) $(".tip", plot).hidden = true; };
document.addEventListener("pointerover", showTip); document.addEventListener("focusin", showTip);
document.addEventListener("pointerout", hideTip); document.addEventListener("focusout", hideTip);

/* ---------- design system specimens ---------- */
const COLOR_ROLES = [["paper", "Page background"], ["panel", "Panels, fields and buttons"], ["surface", "Row hover, code and quiet notes"], ["ink", "Text, selected switches"], ["muted", "Labels and notes"], ["line", "Between rows"], ["edge", "2px borders"], ["shadow", "Hard shadows"],
  ["link", "Links, focus and the primary button"], ["banner", "Full-width color fields"], ["tint", "Your row, chosen option"], ["danger", "Deleting and field errors"], ["ok", "Syncing, sharing"], ["warn", "Needs a look"], ["bad", "Something failed"]];
const hex = (color) => { const [r, g, b] = color.match(/[\d.]+/g).map(Number); return `#${[r, g, b].map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`; };
function drawColors() {
  const chip = ([name, use]) => `<li><span class="chip" style="background:var(--${name})"></span><b>${name}</b><code></code><small class="muted">${use}</small></li>`;
  const changed = window.LOOK?.roles ?? [];
  $("#colors").innerHTML = each([...new Map([...COLOR_ROLES, ...changed])].filter(([name]) => !window.LOOK?.drop?.includes(name)), chip);
  $("#chart-colors").innerHTML = each([["series", "Any single series"], ["kind-2", "Cache write"], ["kind-3", "Output"], ["kind-4", "Input"]], chip);
  for (const item of $$("#colors li, #chart-colors li")) $("code", item).textContent = hex(getComputedStyle($(".chip", item)).backgroundColor);
}
const sample = SESSIONS.filter((s) => s.day > TODAY - 30 * DAY);
const leaders = PEOPLE.map((person) => ({ name: person.name.split(" ")[0], value: total(sample.filter((s) => s.person === person.id)).cost })).sort((left, right) => right.value - left.value).slice(0, 5);
const heroDays = Array.from({ length: 30 }, (_, index) => { const day = TODAY - (29 - index) * DAY; return { label: date(day), tokens: total(sample.filter((s) => s.day === day)).tokens }; });
$("#hero-art").innerHTML = window.LOOK ? window.LOOK.hero(leaders.map((leader) => ({ ...leader, label: `$${Math.round(leader.value)}` })), heroDays) : drawMachine(short(total(sample).tokens));
for (const holder of $$("[data-icon]")) holder.innerHTML = icon(holder.dataset.icon, Number(holder.dataset.size ?? 18));
for (const holder of $$("[data-token]")) holder.innerHTML = token(holder.dataset.token, MEDALS[holder.dataset.medal ?? 1], Number(holder.dataset.size ?? 24));
$("#icons").innerHTML = each(Object.keys(ICONS), (name) => `<li>${icon(name, 36)}<small>${name}</small></li>`);
$("#space").innerHTML = each([4, 8, 12, 16, 24, 32, 48, 72], (size, index) => `<li><code>--s${index + 1}</code><span class="num">${size}px</span><i style="width:${size}px"></i></li>`);
$("#demo-setup").innerHTML = terminal(`<i>$ </i>tokencount status
Account:    sam@acme.example
Server:     https://tokens.acme.example
Device:     Studio Mac
Last sync:  12/17/2026, 4:21:07 PM
Waiting:    0 hourly totals

<i>$ </i>tokencount sync
Uploaded 14 hourly totals.
<b>Warning: 1 had an impossible date. Check this machine's clock.</b>`, "tokencount status");
{
  const days = Array.from({ length: 14 }, (_, index) => TODAY - (13 - index) * DAY);
  const list = SESSIONS.filter((s) => s.day >= days[0] && isBelow(PEOPLE[s.person].group, "engineering")), usage = total(list);
  $("#demo-trend").innerHTML = trendChart("Cost per day", days.map((day) => ({ label: date(day), long: date(day, { weekday: "short", month: "short", day: "numeric" }), usage: total(list.filter((s) => s.day === day)) })), "cost", true);
  $("#demo-tiles").innerHTML = `<dl class="tiles">${tile("Cost", priced(usage), usage.unpriced ? `${short(usage.unpriced)} tokens have no known price` : "")}${tile("Tokens", short(usage.tokens))}${tile("Active people", `${usage.people} of 8`, "8 sharing usage")}${tile("Sessions", "Hidden")}</dl>`;
  $("#demo-bars").innerHTML = barList("Apps", Object.keys(APPS).map((id) => { const part = total(list.filter((s) => s.app === id)); return { name: APPS[id].name, value: part.cost, label: priced(part) }; }));
  $("#demo-strip").innerHTML = kindStrip(list);
  const rows = PEOPLE.slice(0, 4).map((person) => ({ person, usage: total(sample.filter((s) => s.person === person.id)) })).sort((left, right) => right.usage.cost - left.usage.cost);
  $("#demo-board").innerHTML = table(["Rank", "Name", "Cost", "", "Tokens", "Active days", "Sessions", "Responses"], 4, [...rows.map(({ person, usage }, index) => ({ me: person.isMe, cells: [rankMark(index + 1), person.name + (person.isMe ? ' <span class="tag you">You</span>' : ""), `<b class="num">${priced(usage)}</b>`, bar(usage.cost / rows[0].usage.cost), short(usage.tokens), usage.days, usage.sessions, plain(usage.responses)] })),
    { cells: ["", "Design", '<span class="tag hidden"><span>Hidden</span></span>', bar(0, true), "Hidden", "2 of 2", "Hidden", "Hidden"] }], "board");
}
$("#theme").addEventListener("click", () => {
  const root = document.documentElement, isDark = getComputedStyle(root).colorScheme.includes("dark") && (root.dataset.theme === "dark" || matchMedia("(prefers-color-scheme: dark)").matches && root.dataset.theme !== "light");
  root.dataset.theme = isDark ? "light" : "dark";
});
const themeWatcher = new MutationObserver(drawColors);
themeWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", drawColors);
drawColors();

// When a new version of the page is published, open copies keep the screen they were on.
const boot = (saved) => { Object.assign(state, saved); render(); };
window.claude?.hot?.snapshot?.(() => state);
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});
}
