# Come siamo messi — how to build with this design system

This design system ships **no components**. `window.ComeSiamoMessi` is empty on purpose: the
source site is server-rendered HTML with one hand-written stylesheet, not a React library. You
build with plain elements (`div`, `section`, `a`, `button`) and the class names and custom
properties below. They are the real names from the shipped `styles.css` — use them verbatim and
do not invent new ones.

## Setup

There is no provider and no root wrapper. Load `styles.css`; it imports the official Italian
government token file and then the site stylesheet. `<body>` already gets `--font-sans` at 16px /
1.55 line-height, `--ink` on `--paper`, and a 3px green-white-red flag bar painted by
`body::before`.

Light and dark are one attribute on the root element: `<html data-theme="dark">` switches every
token. There is no `prefers-color-scheme` rule — the site writes `data-theme` itself. Never
hard-code a hex colour; every colour has a token, and only tokens flip with the theme.

## Styling idiom: custom properties plus named classes

No utility classes exist. There is no `bg-*`, no `gap-*`, no Tailwind preset. You style with
`var(--token)` in inline styles or your own CSS, and you reuse the site's class names for
anything the site already has a shape for.

| Family | Tokens |
| --- | --- |
| Surfaces | `--paper` (page), `--card` (card), `--surface-soft` (tinted band), `--surface-track` (bar track), `--surface-dark` (dark panel) |
| Ink | `--ink`, `--ink-secondary`, `--muted`, `--on-dark`, `--on-primary` |
| Brand | `--primary` (Blu Italia), `--primary-hover`, `--primary-active`, `--primary-strong`, `--primary-light` (links on dark surfaces) |
| Lines | `--line`, `--line-soft`, `--line-strong` |
| Shape | `--radius`, `--radius-rounded`, `--radius-pill`, `--elevation-low`, `--elevation-medium`, `--elevation-high` |
| Type | `--font-sans` and `--font-display` (both Titillium Web), `--font-mono` (Roboto Mono), `--tracking-short`, `--tracking-narrow`, `--tracking-tight` |
| State | `--success`, `--success-bg`, `--success-ink`, `--warning`, `--warning-bg`, `--warning-ink`, `--negative`, `--negative-ink`, `--focus` |

Underneath sits the official public-administration token file, `tokens/tokens-italia.css`, whose
names all carry an it prefix (`--it-color-blue-40` is #0066cc, the Blu Italia the whole site is
built on; also `--it-color-gray-10`, `--it-font-sans`). The site
tokens above are aliases onto those. Prefer the site tokens; reach for an `--it-` name only when
no site token covers the case.

## Layout

A page is `<header class="site-header">`, `<main id="contenuto">`, `<footer>`. Sections are
full-bleed and pad themselves to a 1320px content column:

`padding: 110px max(32px, calc((100% - 1320px) / 2))`

- Opening block: `.hero` with `.hero-copy` inside.
- Section head: `.eyebrow` (kicker; its `<span>` child draws the short blue rule), then
  `.section-heading` holding an `h2` and a `p`. On a dark section use `.method-section` plus
  `.section-heading.light`.
- Cards: `.topic-card` (a whole card that is a link; add `.topic-featured` for the blue one),
  `.question-card`, `.analysis-card`, `.analysis-card-dark`, `.dataset-card`, `.account-kpi`.
- Controls: `.view-switch` wrapping buttons where the current one carries `.active`;
  `.source-link` for a source pill; `.status` plus `.direct` or `.derived` for a data-provenance
  badge; `.skip-link` and `.visually-hidden` for accessibility.

## Rules that are not visual, and still binding

- Every reader-facing string is Italian, in plain language for people with no economics
  background. Never use an em dash.
- Design at 390px first: most readers are on a phone. Nothing may scroll horizontally, and no
  label may be clipped.
- Any interactive target is at least 44px tall.
- Every figure on screen names its source. Charts are Apache ECharts, never another library.

## Where the truth lives

Read `styles.css` and the two files it imports before styling anything: they are the whole
system. `guidelines/docs/design-system-italia.md` records the official Italian design-system rules
this site follows and the deviations it declares.

## One idiomatic block

```jsx
<section style={{ padding: '110px max(32px, calc((100% - 1320px) / 2))', background: 'var(--paper)' }}>
  <p className="eyebrow"><span />Bilancio dello Stato</p>
  <div className="section-heading">
    <h2>Dove vanno i soldi</h2>
    <p>Le spese autorizzate, missione per missione.</p>
  </div>
  <a className="topic-card" href="/previsto-e-speso">
    <small>Conti</small>
    <h3>Previsto e speso</h3>
    <p>Quanto lo Stato aveva autorizzato e quanto ha davvero pagato.</p>
    <b>Apri la pagina</b>
  </a>
</section>
```
