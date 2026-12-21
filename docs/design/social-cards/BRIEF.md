# Design brief: one link-preview image per page (X, WhatsApp, LinkedIn, Facebook)

Today every page shares one image, public/og-image.png (1200x630: tricolour stripe, logo, "Segui il denaro pubblico."). The owner wants one card per page showing that page's own question and answer figure. Design only: no change to production pages, meta tags or build scripts; Claude will wire the generator afterwards.

Read CLAUDE.md first (principles 1, 3, 4, 8, 11; Colours, One colour one meaning, Type controls stylesheet) and .claude/skills/telling-with-data. Use the site's own self-hosted fonts (@font-face in public/styles.css) and colour tokens (public/vendor/tokens-italia.css, the :root blocks of public/styles.css). Keep the brand: tricolour stripe, logo mark (public/logo.png), Blu Italia.

What a card must do:
- Read at thumbnail size: X shows it about 500 px wide, WhatsApp smaller. Question and figure legible at 25% scale. At most ~12 words besides the site name.
- One question per card (the page's h1 / NAV_LINKS question), one answer figure in the primary colour with unit and year, the site name/domain. Optionally one tiny honest drawing of that figure (a share as a bar of 100, two values on one zero scale) if readable at thumbnail size; never decorative.
- Honesty: figure and wording come from the page's own title/lead, never invented. "Spese autorizzate", not "ha speso".
- Keep text 60 px from every edge; avoid the bottom-right corner where X may overlay the domain.
- Works for long and short questions (wrap to at most 3 lines, then shrink one step). Italian and English.
- One fixed theme (no dark mode); pick what reads best on both X light and dark timelines.

Sample data (take each question word for word from NAV_LINKS in src/site/app/nav.ts, English from src/site/i18n/en.ts):
- / home: "Come siamo messi?", no single figure: brand variant
- /pensioni: 15,85 € ogni 100 € di PIL
- /debito-pubblico: 3.097,1 mld € a fine 2025
- /lavoro: 63,2% tra i 15 e i 64 anni
- /ricchezza: Media 450.767 €, mediana 178.262 €
- /previsto-e-speso: Pagati 89,6 € ogni 100 € autorizzati
- /vocabolario: no figure: text-only variant
- /en/pensioni: €15.85 per €100 of GDP

Deliverable on branch codex/social-cards-design from main:
1. docs/design/social-cards/card.html: ONE self-contained 1200x630 template taking content from the query string (?q=...&figure=...&unit=...&lang=it|en&variant=figure|brand|text), fonts from the repo, no external requests. It will be screenshotted with Playwright at 1200x630, deviceScaleFactor 1.
2. docs/design/social-cards/README.md: layout and why, type sizes, colours as token names, long-text behaviour, the three variants, open issues.
3. PNG renders of every sample in docs/design/social-cards/shots/ (1200x630) plus one contact sheet showing each at 500 px wide.
Every PNG under 1 MB. Commit with a Verified: trailer, push the branch, no PR, no merge.
