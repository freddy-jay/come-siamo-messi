---
name: blind-reading-a-page
description: Use when a page of "Come siamo messi?" is added, or when its sections are added, removed or reordered. Seven blind readers go through the page one section at a time on phone screenshots, say what they understood and what they expect next, and show whether each question leads to the next and whether each drawing is understood.
---

# Blind reading of a page

A single new or changed drawing follows `telling-with-data`, section 4. This skill reads the
whole page, in order, and tests the passage from one question to the next.

## Two rounds

1. **Order round, before building everything.** One text file per page, named after it: each
   planned question with its one-line answer, a blank line between questions.
   The line says all the card will say (every part, the comparison, the year): readers mark
   down what a short answer leaves out, not the order.
   ```sh
   node scripts/blind-sections.ts --plan <page>.txt
   ```
2. **Page round, on the finished page**, served locally (`npm start`).
   ```sh
   node scripts/blind-sections.ts --pages pensioni,lavoro
   ```

Both take several pages, comma-separated, and print a new folder outside the repository. Every
reader reads every page of the round, so the Italian and the English version of a page go in
two separate rounds. Prepare a new folder for every run, a repeat included: the notes of the
last run would end the reading at once.

- **Open every file in `kept/` before calling the readers.** Whatever gives the next question
  away must be gone. The script hides the menu, the footer, the links to other questions and
  «Domanda n di N»; add a selector with `--hide`. A page not built on `.question-thread`
  needs `--sections "<css>"`. Copy into the report the blocks printed as «non mostrati ai lettori».
- Pass the last printed line, as a JSON object, to the workflow:
  `Workflow({ scriptPath: "<repo>/.claude/skills/blind-reading-a-page/readers.js", args: { next, pages } })`.
  It runs seven Sonnet 5.6 readers with different personas, as `Explore` agents (they do not
  receive `CLAUDE.md`), and rotates the page order. A reader gets a section only after writing
  what the previous one said and what they expect next.
- **Check that it was blind.** `rulesSeen` counts what the readers could see, `projectContext`
  quotes it. One reader with `rule text`: the round is not blind, say so and repeat it.
  `skill descriptions` is the known leak: Claude Code lists the project's skills, one line
  each, to every `Explore` agent, and repeating does not remove it. Write the count in the report.
  Fewer than seven `finished` is not a full round either.
- **Count the transitions** from the notes, written before seeing what follows:
  ```sh
  node scripts/blind-counts.ts /tmp/lettura-xxxxxx
  ```
  It prints the table for the report. What each reader expected is in `notes/`, field `expects`.

## What to do with the results

| Result | Action |
|---|---|
| 5 or more of 7 did not expect a section (`no` in the transition to it) | Move it, or add the missing question |
| 5 or more of 7 are confused by the same thing | Change the drawing or its label, never add explanatory text |
| Readers ask for one more section (they always do) | Add it only if most ask for the same thing, official data exists and it fits the page's question. List the rest as ideas |

The workflow's `table` counts `atOnce`. The seven readers mostly agree on it, so use it to compare
sections, not as seven opinions. Confusion is free text: read all seven `confusing` answers and
group them by hand. Stop after two page rounds, unless the last changes altered the order or a
drawing. Otherwise say plainly what was not re-read.

## Report, in the PR body

One table per page, one row per transition (yes, partly, no) with how many understood the
section at once, with effort or not. Then what changed, what was not re-read and what readers
still find hard. State the limits every time:

> Seven copies of one AI model are not seven people, and screenshots do not test sliders,
> buttons or search.

Before an important launch, recommend three to five real people on their own phones.
