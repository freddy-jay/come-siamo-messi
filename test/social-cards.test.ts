import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { must } from "../src/site/errors.ts";
import { escapeHtml } from "../src/site/text.ts";
import { sitePages } from "../scripts/build-preloads.ts";
import { cardHtml, fingerprint, imageOf, MAX_BYTES, pageOf, readRendered, withSocialImage } from "../scripts/build-social-cards.ts";
import { SITE_ORIGIN } from "../scripts/site.ts";
import { SOCIAL_CARDS } from "../scripts/social-cards/registry.ts";

// L'anteprima che X, WhatsApp e LinkedIn mostrano di ogni pagina: l'immagine dichiarata esiste, è pubblicata,
// ha le dimensioni che dice, non pesa troppo, e le sue cifre sono quelle degli snapshot di oggi.
const PUBLIC = new URL("../public/", import.meta.url);
const REDO = "npm run build:social, poi guarda le immagini";

function metaOf(html: string, name: string): string | undefined {
  return new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(html)?.[1];
}

void test("ogni pagina con un'anteprima dichiara la stessa immagine per og e per X, con le dimensioni vere", () => {
  const published: unknown = JSON.parse(readFileSync(new URL("../site-assets.json", import.meta.url), "utf8"));
  assert.ok(Array.isArray(published));
  let checked = 0;
  for (const page of sitePages()) {
    const html = readFileSync(new URL(page, PUBLIC), "utf8");
    if (/<meta name="robots" content="[^"]*noindex/.test(html)) continue;
    checked += 1;
    const meta = (name: string): string => must(metaOf(html, name), `${page}: ${name}`);
    const image = new URL(meta("og:image"));
    assert.equal(image.origin, SITE_ORIGIN);
    assert.equal(meta("twitter:card"), "summary_large_image");
    assert.equal(meta("twitter:image"), meta("og:image"), `${page}: twitter:image`);
    assert.equal(meta("twitter:image:alt"), meta("og:image:alt"), `${page}: twitter:image:alt`);
    const file = image.pathname.slice(1);
    assert.ok(published.includes(file), `${file} manca in site-assets.json`);
    const bytes: Buffer = readFileSync(new URL(file, PUBLIC));
    assert.ok(bytes.length <= MAX_BYTES, `${file}: ${bytes.length} byte, il massimo è ${MAX_BYTES}`);
    assert.equal(meta("og:image:width"), String(bytes.readUInt32BE(16)), `${page}: larghezza`);
    assert.equal(meta("og:image:height"), String(bytes.readUInt32BE(20)), `${page}: altezza`);
  }
  assert.ok(checked >= 40, `solo ${checked} pagine controllate`);
});

void test("ogni anteprima è disegnata con i dati di oggi, e la sua descrizione è nella pagina", async () => {
  const rendered = readRendered();
  for (const name of Object.keys(SOCIAL_CARDS))
    for (const lang of ["it", "en"] as const) {
      const { html, alt } = await cardHtml(name, lang);
      const file = imageOf(name, lang);
      const mark = fingerprint(html);
      assert.equal(rendered[file], mark, `${file} non è aggiornata: ${REDO}`);
      const page = readFileSync(new URL(pageOf(name, lang), PUBLIC), "utf8");
      assert.equal(metaOf(page, "og:image"), `${SITE_ORIGIN}/${file}?d=${mark.slice(0, 8)}`, `${file}: ${REDO}`);
      assert.equal(metaOf(page, "og:image:alt"), escapeHtml(alt), `${file}: ${REDO}`);
      assert.ok(alt.length >= 40, `${file}: descrizione troppo corta`);
    }
});

void test("withSocialImage riscrive i meta senza raddoppiarli", () => {
  const image = { url: `${SITE_ORIGIN}/social/x.png?d=1`, width: 1200, height: 630, alt: 'Un "disegno"' };
  const once = withSocialImage(
    `<head>\n    <meta property="og:url" content="u">\n    <meta property="og:image" content="old">\n    <meta name="twitter:card" content="x">\n</head>`,
    image
  );
  assert.equal(withSocialImage(once, image), once);
  assert.equal(once.match(/og:image"/g)?.length, 1);
  assert.equal(metaOf(once, "og:image:alt"), "Un &quot;disegno&quot;");
});
