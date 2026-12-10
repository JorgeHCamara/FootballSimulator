// A club page's Honours block (#235): counted from the Past Winners files and nothing else.
// - The block is after the season chances section, with the lead sentence and one row per competition that links that
//   competition's Past Winners page; the counts are those of the history files (read here straight from the JSON).
// - It is in the server HTML, in EN, PT and ES, with no dash as punctuation.
// - A league whose country has no history file (MLS, Primeira Liga) has none on any club page, nor has a club the
//   history doesn't know (every club of a sample build is fictional).
// - Issue #244: after the league rows come the domestic cup and the continental titles (src/data/honours/cups-continental.json),
//   in the groups League, Domestic cup and Continental: a group label only when the block has more than one group, no empty
//   group, a cup or continental row that is plain text (no link) with a hyphen for the runner-up and the third, a note
//   ("Incl. European Cup") only when the counted titles include the older era, and the counts those of the file.
// A sample build has no real clubs, so the checks on Arsenal, Flamengo and Real Madrid run when those pages exist (a
// build with the real data) and are skipped, said so, otherwise.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/club-honours.cjs

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const HISTORY = join(__dirname, "..", "src", "data", "history");
const CUPS = JSON.parse(readFileSync(join(__dirname, "..", "src", "data", "honours", "cups-continental.json"), "utf8"));

const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  const note = await fn();
  console.log(note ?? "ok");
}

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const history = (slug) => JSON.parse(readFileSync(join(HISTORY, `${slug}.json`), "utf8"));
/** A club's (titles, runner-ups, thirds) in one history file, by ESPN id, counted here from the JSON. */
function counts(slug, id) {
  const out = { titles: 0, runnerUps: 0, thirds: 0 };
  const has = (p) => p && (p.footsimuId === id || (p.tiedWith ?? []).some((t) => t.footsimuId === id));
  for (const s of history(slug).seasons) {
    if (s.champion && s.champion.footsimuId === id) out.titles++;
    if (has(s.runnerUp)) out.runnerUps++;
    if (has(s.third)) out.thirds++;
  }
  return out;
}
const honoursOf = (html) => {
  const m = html.match(/<section[^>]*data-testid="club-honours"[\s\S]*?<\/section>/);
  return m ? m[0] : null;
};
const rowsOf = (block) =>
  [...block.matchAll(/<tr[^>]*data-testid="club-honours-row"[^>]*data-league="([^"]+)"[^>]*data-group="([^"]+)"[\s\S]*?<\/tr>/g)].map((m) => {
    const cells = [...m[0].matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((c) => c[1]);
    return {
      slug: m[1],
      group: m[2],
      href: (m[0].match(/<a[^>]*href="([^"]+)"/) ?? [])[1],
      name: text((m[0].match(/<th[^>]*>([\s\S]*?)<\/th>/) ?? [])[1] ?? ""),
      titles: Number(cells[0]),
      runnerUps: cells[1] === "-" ? null : Number(cells[1]),
      thirds: cells[2] === "-" ? null : Number(cells[2]),
    };
  });
const groupLabelsOf = (block) => [...block.matchAll(/<tr[^>]*data-testid="club-honours-group"[^>]*data-group="([^"]+)"[\s\S]*?<\/tr>/g)].map((m) => [m[1], text(m[0])]);
const clubLinks = async (lang, league) => {
  const html = await (await fetch(`${BASE_URL}/${lang}/${league}`)).text();
  return [...new Set([...html.matchAll(new RegExp(`href="(/${lang}/${league}/team/[a-z0-9-]+)"`, "g"))].map((m) => m[1]))];
};

(async () => {
  await step("a league without a history file (MLS, Primeira Liga): no league rows; a block only from cup or continental titles, and none without them", async () => {
    let withBlock = 0;
    for (const league of ["mls", "primeira-liga"]) {
      const links = await clubLinks("en", league);
      assert.ok(links.length > 5, `${league}: club pages found`);
      for (const link of links) {
        const res = await fetch(`${BASE_URL}${link}`);
        assert.equal(res.status, 200, link);
        const block = honoursOf(await res.text());
        if (!block) continue;
        withBlock++;
        const rows = rowsOf(block);
        assert.ok(rows.length > 0, `${link}: no empty block`);
        for (const r of rows) {
          assert.notEqual(r.group, "league", `${link}: no league row without a history file`);
          assert.ok(r.titles > 0, `${link}: ${r.slug} has no row without a title`);
        }
        assert.deepEqual(groupLabelsOf(block).length === 0 || new Set(rows.map((r) => r.group)).size > 1, true, `${link}: a group label only with several groups`);
      }
    }
    return withBlock > 0 ? `ok (${withBlock} clubs with cup or continental titles)` : "ok (none: a sample build's clubs are fictional)";
  });

  await step("a club the history doesn't know has no block, and no empty heading (sample clubs are fictional)", async () => {
    for (const league of ["premier-league", "la-liga", "brasileirao"]) {
      const links = await clubLinks("en", league);
      assert.ok(links.length > 5, `${league}: club pages found`);
      const real = links.filter((l) => /\/(arsenal|flamengo|real-madrid)$/.test(l));
      for (const link of links.filter((l) => !real.includes(l)).slice(0, 4)) {
        const html = await (await fetch(`${BASE_URL}${link}`)).text();
        assert.equal(honoursOf(html), null, `${link}: no honours block`);
        assert.doesNotMatch(html, /Honours<\/h2>/, `${link}: no empty heading`);
      }
    }
  });

  const REAL = [
    { lang: "en", league: "premier-league", slug: "arsenal", id: 359, lead: /^Arsenal have been English top-flight champions \d+ times, most recently in \d{4}\/\d{2}\.$/, includes: /^Incl\. .*Football League First Division/ },
    { lang: "pt", league: "brasileirao", slug: "flamengo", id: 819, lead: /^Flamengo tem \d+ títulos do Brasileirão Série A, o último em \d{4}\.$/, includes: null },
    { lang: "es", league: "la-liga", slug: "real-madrid", id: 86, lead: /^Real Madrid suma \d+ títulos de La Liga, el último en \d{4}\/\d{2}\.$/, includes: null },
  ];
  for (const c of REAL) {
    await step(`/${c.lang}/${c.league}/team/${c.slug}: the block after the chances, with the history's counts and a link to Past Winners`, async () => {
      const res = await fetch(`${BASE_URL}/${c.lang}/${c.league}/team/${c.slug}`);
      if (res.status === 404) return "skipped (no real club on this build)";
      assert.equal(res.status, 200);
      const html = await res.text();
      const block = honoursOf(html);
      assert.ok(block, "the honours block");
      assert.ok(html.indexOf('data-testid="club-chances"') < html.indexOf('data-testid="club-honours"'), "after the season chances");
      const lead = text((block.match(/data-testid="club-honours-lead"[^>]*>([\s\S]*?)<\/p>/) ?? [])[1] ?? "");
      assert.match(lead, c.lead);
      // The lead's count is the history's titles in that file (all its seasons, predecessors included).
      assert.equal(Number(lead.match(/\b(\d+) (?:times|títulos)/)[1]), counts(c.league, c.id).titles, "the lead's count is the history's");
      // A file that counts predecessor competitions says so under the competition's name; one that doesn't says nothing (the league rows only: a Champions League row has its own note).
      const note = [...block.matchAll(/<tr[^>]*data-group="league"[\s\S]*?<\/tr>/g)].flatMap((m) => [...m[0].matchAll(/data-testid="club-honours-includes"[^>]*>([\s\S]*?)<\/span>/g)].map((x) => x[1]))[0];
      if (c.includes) assert.match(text(note ?? ""), c.includes, "the predecessor note");
      else assert.equal(note, undefined, "no predecessor note");
      assert.doesNotMatch(text(block), /[–—]/, "no dash as punctuation");
      const all = rowsOf(block);
      const rows = all.filter((r) => r.group === "league");
      assert.ok(rows.length >= 1);
      assert.equal(rows[0].slug, c.league);
      assert.deepEqual(all.map((r) => r.group), [...all.map((r) => r.group)].sort((a, b) => ["league", "cup", "continental"].indexOf(a) - ["league", "cup", "continental"].indexOf(b)), "League, Domestic cup, Continental");
      for (const r of rows) {
        assert.equal(r.href, `/${c.lang}/${r.slug}/past-winners`, `${r.slug}: links its Past Winners page`);
        const want = counts(r.slug, c.id);
        assert.deepEqual({ titles: r.titles, runnerUps: r.runnerUps, thirds: r.thirds }, want, `${r.slug}: the history's counts`);
      }
      // The linked page exists.
      assert.equal((await fetch(`${BASE_URL}${rows[0].href}`)).status, 200);
    });
  }

  // The cup and continental titles (issue #244), by club and language, against the file's counts.
  const NAMES = { cl: { en: "Champions League", pt: "Liga dos Campeões", es: "Liga de Campeones" }, copadelrey: { en: "Copa del Rey", pt: "Copa del Rey", es: "Copa del Rey" }, facup: { en: "FA Cup", pt: "FA Cup", es: "FA Cup" }, lib: { en: "Copa Libertadores", pt: "Copa Libertadores", es: "Copa Libertadores" }, cdb: { en: "Copa do Brasil", pt: "Copa do Brasil", es: "Copa do Brasil" } };
  const GROUPS = { en: { cup: "Domestic cup", continental: "Continental" }, pt: { cup: "Copa nacional", continental: "Continental" }, es: { cup: "Copa nacional", continental: "Continental" } };
  for (const c of REAL) {
    for (const lang of ["en", "pt", "es"]) {
      await step(`/${lang}/${c.league}/team/${c.slug}: the cup and continental titles, in groups, with the file's counts`, async () => {
        const res = await fetch(`${BASE_URL}/${lang}/${c.league}/team/${c.slug}`);
        if (res.status === 404) return "skipped (no real club on this build)";
        const block = honoursOf(await res.text());
        assert.ok(block, "the honours block");
        const club = CUPS.clubs[String(c.id)];
        const all = rowsOf(block);
        const extra = all.filter((r) => r.group !== "league");
        const wanted = Object.keys(CUPS.competitions).filter((k) => club && club[k]);
        assert.deepEqual(extra.map((r) => r.slug).sort(), [...wanted].sort(), "one row per competition the club has a title in, none for the others");
        const labels = groupLabelsOf(block);
        const groups = new Set(all.map((r) => r.group));
        assert.equal(labels.length, groups.size > 1 ? groups.size : 0, "a label per group, only when there are several");
        for (const [group, label] of labels) {
          assert.ok(all.some((r) => r.group === group), `${group}: no empty group`);
          if (group !== "league") assert.equal(label, GROUPS[lang][group]);
        }
        for (const r of extra) {
          assert.equal(r.href, undefined, `${r.slug}: plain text, no link`);
          assert.equal(r.titles, club[r.slug].titles, `${r.slug}: the file's count`);
          assert.equal(r.runnerUps, null);
          assert.equal(r.thirds, null);
          assert.ok(r.titles > 0, "no row for a competition without a title");
          if (NAMES[r.slug]) assert.equal(r.name.startsWith(NAMES[r.slug][lang]), true, `${r.slug}: ${NAMES[r.slug][lang]}`);
        }
        // The note appears only when an older-era title is counted: Real Madrid's Champions League has the European Cup in it.
        const includes = (block.match(/data-testid="club-honours-includes"[^>]*>([\s\S]*?)<\/span>/g) ?? []).map(text);
        if (c.id === 86) assert.ok(includes.some((t) => /(Incl\.|Inclui|Incluye) (European Cup|Taça dos Campeões Europeus|Copa de Europa)/.test(t)), "Incl. European Cup");
        assert.doesNotMatch(text(block), /[–—]/, "no dash as punctuation");
      });
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
