// Draws the last 26 weeks of contributions as alpona flowers: assets/bloom-{dark,light}.svg.
// Usage: GITHUB_TOKEN=... node scripts/bloom.mjs <login>, or node scripts/bloom.mjs --file weeks.json
import { readFileSync, writeFileSync } from "node:fs";

const WEEKS = 26, PITCH = 44, X = 112, Y = 150, W = 1280, H = 510;
const LEVELS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
// Instrument Serif outlines (SIL Open Font License): images in a README can't load fonts.
const glyphs = JSON.parse(readFileSync(new URL("./glyphs.json", import.meta.url)));

async function fetchWeeks(login) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}` },
    body: JSON.stringify({
      query: `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
        weeks{contributionDays{date weekday contributionCount contributionLevel}}}}}}`,
      variables: { login },
    }),
  });
  const body = await res.json();
  const weeks = body.data?.user?.contributionsCollection.contributionCalendar.weeks;
  if (!weeks) throw new Error(`GitHub returned no calendar (${res.status}): ${JSON.stringify(body)}`);
  return weeks;
}

const width = (s, size) => [...s].reduce((n, c) => n + glyphs[c][0], 0) * (size / 1000);
function text(s, size, x, y) {
  const k = size / 1000;
  let at = 0;
  const paths = [...s].map((c) => {
    const p = `<path transform="translate(${at})" d="${glyphs[c][1]}"/>`;
    at += glyphs[c][0];
    return p;
  });
  return `<g class="t" transform="translate(${x} ${y}) scale(${k} ${-k})">${paths.join("")}</g>`;
}

const petals = (n, r, w, turn = 0) =>
  Array.from({ length: n }, (_, i) =>
    `<path transform="rotate(${turn + (i * 360) / n})" d="M0-2C${w}-${r * 0.4} ${w}-${r * 0.75} 0-${r}C-${w}-${r * 0.75}-${w}-${r * 0.4} 0-2Z"/>`).join("");
// Size, petals and fill all grow with the level, so it never depends on colour alone.
const defs = [
  `<g id="l0"><circle r="2.2"/></g>`,
  `<g id="l1" class="o">${petals(4, 10, 4.5)}</g>`,
  `<g id="l2" class="o h">${petals(6, 14, 5)}</g>`,
  `<g id="l3" class="o f">${petals(8, 17, 5)}</g>`,
  `<g id="l4" class="o f">${petals(8, 21, 5.5)}${petals(8, 15, 4, 22.5)}<circle class="c" r="4"/></g>`,
].join("");

function draw(weeks, { bg, ink, line }) {
  const shown = weeks.slice(-WEEKS);
  const days = shown.flatMap((w) => w.contributionDays);
  const total = days.reduce((n, d) => n + d.contributionCount, 0);
  const active = days.filter((d) => d.contributionCount > 0).length;
  const month = (w) => w.contributionDays[0].date.slice(0, 7);
  const months = shown.map((w, i) => {
    if (i > 0 && month(w) === month(shown[i - 1])) return "";
    if (i === 0 && month(shown[1]) !== month(w)) return ""; // no room before the next label
    const name = new Date(`${month(w)}-01T00:00Z`).toLocaleString("en", { month: "short", timeZone: "UTC" });
    return text(name, 26, X + i * PITCH - 10, Y - 34);
  });
  const rows = [["Mon", 1], ["Wed", 3], ["Fri", 5]].map(([s, d]) => text(s, 26, 48, Y + d * PITCH + 8));
  const cells = shown.map((w, i) => `<g class="w" style="animation-delay:${(i * 0.05).toFixed(2)}s">${w.contributionDays
    .map((d) => `<use href="#l${LEVELS.indexOf(d.contributionLevel)}" x="${X + i * PITCH}" y="${Y + d.weekday * PITCH}"/>`).join("")}</g>`);
  const legend = [1, 2, 3, 4].map((l, i) => `<use href="#l${l}" x="${W - 264 + i * 46}" y="${H - 42}"/>`).join("");
  const n = (v, one) => `${v.toLocaleString("en")} ${one}${v === 1 ? "" : "s"}`;
  const headline = `${n(total, "contribution")} on ${n(active, "day")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${headline} in the last ${WEEKS} weeks"><style>
.t{fill:${ink}}use{fill:${line}}.o{fill:none;stroke:${line};stroke-width:1.8;stroke-linejoin:round}.h{fill:${line};fill-opacity:.35}.f{fill:${line};stroke:${bg};stroke-width:1}.c{fill:${bg};stroke:none}
@media (prefers-reduced-motion:no-preference){.w{animation:bloom .7s ease-out backwards}}@keyframes bloom{from{opacity:0}}
</style><defs>${defs}</defs><rect width="${W}" height="${H}" rx="14" fill="${bg}"/>${text(headline, 44, 48, 66)}${text(`Last ${WEEKS} weeks`, 28, W - 48 - width(`Last ${WEEKS} weeks`, 28), 66)}${months.join("")}${rows.join("")}${cells.join("")}${text("Fewer", 26, W - 292 - width("Fewer", 26), H - 34)}${legend}${text("More", 26, W - 94, H - 34)}</svg>\n`;
}

const [arg, file] = process.argv.slice(2);
const weeks = arg === "--file" ? JSON.parse(readFileSync(file)) : await fetchWeeks(arg);
if (weeks.length < WEEKS || weeks.some((w) => w.contributionDays.some((d) => !LEVELS.includes(d.contributionLevel))))
  throw new Error("Unexpected calendar shape; keeping the last good images");
const themes = {
  dark: { bg: "#3D1515", ink: "#D2A7A7", line: "#D39237" },
  light: { bg: "#D2A7A7", ink: "#3D1515", line: "#6D382B" },
};
for (const [name, theme] of Object.entries(themes)) writeFileSync(`assets/bloom-${name}.svg`, draw(weeks, theme));
