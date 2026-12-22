export const meta = {
  name: "blind-reading-a-page",
  description: "Seven blind readers go through each page one section at a time and predict what follows",
  phases: [{ title: "Read", model: "claude-sonnet-5-6" }]
};

// args: the JSON printed by scripts/blind-sections.ts, { next, pages: [{ name, sections }] }.
const { next, pages } = args;
const PERSONAS = [
  "a retired shopkeeper",
  "a high-school student",
  "a nurse",
  "a journalist",
  "a parent of three",
  "an office clerk",
  "a university student"
];
const RULES_SEEN = ["none", "skill descriptions", "rule text"];
const text = { type: "string" };
const section = {
  type: "object",
  properties: {
    page: { type: "string", enum: pages.map(page => page.name) },
    section: { type: "integer" },
    understood: text,
    atOnce: { type: "string", enum: ["yes", "with effort", "no"] },
    confusing: text,
    expectedNext: text,
    nextMatched: { type: "string", enum: ["yes", "partly", "no", "last"] },
    betterNext: text
  },
  required: ["page", "section", "understood", "atOnce", "confusing", "expectedNext", "nextMatched", "betterNext"]
};
const schema = {
  type: "object",
  properties: {
    sections: { type: "array", items: section },
    overall: text,
    rulesSeen: { type: "string", enum: RULES_SEEN },
    projectContext: text
  },
  required: ["sections", "overall", "rulesSeen", "projectContext"]
};

const prompt = (persona, id, order) => `You are ${persona} in Italy, reading a website on your phone, with no expertise in statistics. You read ${order.length === 1 ? "one page" : `${order.length} pages`}, one section at a time, and you cannot see a section before you have said what you expect it to be. Page order: ${order.join(", ")}. Finish one page before starting the next.
To get the first section of a page run: node "${next}" ${id} PAGE
It prints the section's number and the path of one file, an image or a short text. Open it with the Read tool. Then, for every following section, run:
node "${next}" ${id} PAGE "what this section told me" "what I expect or want to see next, and why" yes|partly|no
The last word says whether the section you just read was the one you expected; leave it out after the first section. The command prints the next file. Repeat until it says that was the last section. Run it once per section, never two at the same time. Do not open, list or search any other file.
Your expectation must be your honest first question after what you just read, in your own words, as a normal reader: be specific. Be blunt when a section is not what you expected or does not follow.
At the end report every section, with the number the command printed (each page starts again from 1): 'atOnce' = whether you understood it at once; 'expectedNext' = what you wrote before seeing the next one; 'nextMatched' = whether the next section then answered it ('last' for the final one); 'betterNext' = if it did not match, what should have come there instead, or "fine as is"; 'confusing' = anything unclear, or "nothing". 'overall' = where the reading flows best and where worst, and why. Keep each field under 40 words.
Finally, about your own setup and not the page: 'rulesSeen' = what the instructions you were given before this message contain about the website's project: "rule text" if you can see a CLAUDE.md, a skill's full text, design principles or source code; "skill descriptions" if only the one-line descriptions in a list of skills; otherwise "none". 'projectContext' = quote whatever you can see about the project, even only a folder name or commit titles, or "none". Do not go looking for it.`;

const names = pages.map(page => page.name);
const reports = await parallel(
  PERSONAS.map((persona, index) => () => {
    const start = index % names.length;
    const order = [...names.slice(start), ...names.slice(0, start)];
    return agent(prompt(persona, `r${index + 1}`, order), {
      label: `reader ${index + 1}`,
      phase: "Read",
      agentType: "Explore",
      model: "claude-sonnet-5-6",
      schema
    });
  })
);

const readers = reports.flatMap((report, index) => (report === null ? [] : [{ reader: `r${index + 1}`, persona: PERSONAS[index], ...report }]));
const count = (rows, key, values) => Object.fromEntries(values.map(value => [value, rows.filter(row => row[key] === value).length]));
const table = pages.flatMap(page =>
  Array.from({ length: page.sections }, (_, index) => {
    const rows = readers.flatMap(reader => reader.sections.filter(row => row.page === page.name && row.section === index + 1));
    return {
      page: page.name,
      section: index + 1,
      read: rows.length,
      atOnce: count(rows, "atOnce", ["yes", "with effort", "no"]),
      ...(index + 1 < page.sections ? { nextMatched: count(rows, "nextMatched", ["yes", "partly", "no"]) } : {})
    };
  })
);
return { finished: readers.length, rulesSeen: count(readers, "rulesSeen", RULES_SEEN), table, readers };
