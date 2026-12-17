// "{Competition} right now" (src/components/CompetitionNow.tsx): on a league, a cup and a continental page, in
// every language, on a phone and a desktop: the section in the server HTML, its lines built from the page's own
// data, the model paragraph, the related competitions, and the FAQ's new questions in the page and its JSON-LD.
//
//   BASE_URL=http://localhost:3000 node e2e/competition-now.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

async function step(name, fn) {
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

const PAGES = [
  // A league: the table's leader, the games left, the odds; its FAQ asks who is favourite.
  { slug: "brasileirao", kind: "league", faq: { en: "Who is favourite to win the", pt: "Quem é o favorito para vencer", es: "¿Quién es el favorito para ganar" } },
  // A cup: its round; its FAQ asks which round it's in.
  { slug: "fa-cup", kind: "cup", faq: { en: "What round is the", pt: "Em que fase está", es: "¿En qué ronda está" } },
  // A continental competition: the leagues whose places lead to it.
  { slug: "copa-libertadores", kind: "continental", faq: { en: "How many games are left in the", pt: "Quantos jogos faltam na", es: "¿Cuántos partidos quedan en" } },
];

(async () => {
  const browser = await chromium.launch();
  try {
    for (const { slug, kind, faq } of PAGES) {
      for (const locale of ["en", "pt", "es"]) {
        await step(`${locale} ${slug}: the section in the server HTML, its FAQ questions in the page and its JSON-LD`, async () => {
          const html = await (await fetch(`${BASE_URL}/${locale}/${slug}`)).text();
          assert.ok(html.includes('data-testid="competition-now"'), "the section");
          assert.ok(html.includes('data-testid="competition-model"'), "how FootSimu models it");
          assert.equal(html.match(/<h1[\s>]/g)?.length, 1, "one H1");
          // The FAQ's structured data holds the same questions as the page.
          const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
          const graph = ld.flatMap((x) => x["@graph"] ?? [x]);
          const faqPage = graph.find((x) => x["@type"] === "FAQPage");
          assert.ok(faqPage, "FAQPage");
          const questions = faqPage.mainEntity.map((q) => q.name);
          const asked = questions.find((q) => q.startsWith(faq[locale]));
          assert.ok(asked, `${locale}: ${faq[locale]}… in ${questions.join(" | ")}`);
          assert.ok(html.includes(asked.replace(/'/g, "&#x27;")), "the question on the page too");
          // Sentences, not templates: the competition's name never after a colon or in brackets.
          const name = graph.find((x) => x["@type"] === "WebApplication")?.about?.name;
          assert.ok(name, "the competition's name");
          const section = html.slice(html.indexOf('data-testid="competition-now"'), html.indexOf("</section>", html.indexOf('data-testid="competition-now"')));
          for (const text of [...questions, ...faqPage.mainEntity.map((q) => q.acceptedAnswer.text), section])
            assert.ok(!text.includes(`: ${name}`) && !text.includes(`(${name})`), `${locale}: "${name}" after a colon or in brackets: ${text.slice(0, 160)}`);
          // A continental competition's games aren't league games.
          if (kind === "continental") assert.doesNotMatch(section, /league games|jogos da liga|partidos de liga/, locale);
          if (kind === "continental") assert.ok(html.includes('data-testid="competition-related-feeders"'), "the leagues whose places lead to it");
          else assert.ok(html.includes('data-testid="competition-related-country"'), "the country's other competitions");
        });
      }
      for (const phone of [false, true]) {
        await step(`${slug} on a ${phone ? "phone" : "desktop"}: the lines shown, no sideways scroll`, async () => {
          const width = phone ? 390 : 1280;
          const ctx = await browser.newContext(phone ? { viewport: { width, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } });
          const p = await ctx.newPage();
          await p.goto(`${BASE_URL}/en/${slug}`);
          // A league or cup page keeps the section in its Info & FAQ tab (issues #257, #258).
          if (await p.locator("#tab-info").count()) await p.locator("#tab-info").click();
          const section = p.getByTestId("competition-now");
          // The Info tab groups secondary content into native disclosures.
          const summary = section.locator(":scope > summary");
          if (await summary.count() && !(await section.evaluate(el => el.open))) await summary.click();
          await section.scrollIntoViewIfNeeded();
          assert.ok(await section.isVisible());
          const lines = await section.locator('[data-testid="competition-now-lines"] li').allInnerTexts();
          assert.ok(lines.length >= 1, "at least one line");
          // No placeholder: every line has its words and numbers filled in.
          for (const line of lines) assert.doesNotMatch(line, /\{|\}|undefined|NaN/, line);
          if (kind === "league") assert.ok(lines.some((l) => /^\d+ of \d+ league games played, \d+ left\.$/.test(l)), lines.join(" | "));
          if (kind === "cup") assert.ok(lines.some((l) => / of \d+ ties decided\.$/.test(l)), lines.join(" | "));
          assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width, "no sideways scroll");
          await ctx.close();
        });
      }
    }
  } finally {
    await browser.close();
  }
  console.log("competition-now: all good");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
