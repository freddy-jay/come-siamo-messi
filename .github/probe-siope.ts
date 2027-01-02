import { gzipSync } from "node:zlib";
import { zipEntries, zipEntry, zipText, parseSiopeCsv, forEachZipLine, receiptsUrl, REGISTRY_FILE_URL, SIOPE_HOST } from "../scripts/sync-comuni.ts";
import { fetchOfficialBody } from "../scripts/official-fetch.ts";
const get = (url: string) => fetchOfficialBody(url, async r => ({ b: Buffer.from(await r.arrayBuffer()), m: r.headers.get("last-modified") }), { host: SIOPE_HOST, timeoutMs: 300_000 });
const reg = zipEntries((await get(REGISTRY_FILE_URL)).b);
console.log(reg.map(e => e.name).join(" "));
const codes = parseSiopeCsv(zipText(zipEntry(reg, "ANAG_CODGEST_ENTRATE"), "latin1"));
const fines = codes.filter(r => /codice della strada|multe|sanzion|ammend/i.test(r[2] ?? ""));
for (const r of fines) console.log("COD", r.join("|"));
const wanted = new Set(fines.filter(r => /^3\.02\./.test(r[0] ?? "")).map(r => r[0]));
const ents = new Map(parseSiopeCsv(zipText(zipEntry(reg, "ANAG_ENTI_SIOPE"), "latin1")).map(r => [r[0], r]));
console.log("TIPI", JSON.stringify(Object.fromEntries([...new Set([...ents.values()].map(r => r[8]))].map(t => [t, [...ents.values()].filter(r => r[8] === t).length]))));
const out: Record<string, unknown> = {};
for (let y = 2017; y <= 2026; y += 1) {
  const f = await get(receiptsUrl(y));
  const agg: Record<string, number> = {}; const enti: Record<string, number> = {}; let all = 0;
  await forEachZipLine(zipEntry(zipEntries(f.b), "ENTRATE_"), line => {
    const [e, , m, c, a] = line.replace(/^"|"$/g, "").split('","');
    if (!wanted.has(c)) return;
    const t = ents.get(e)?.[8] ?? "?"; const v = Number(a); all += v;
    const k = `${c}|${t}|${m}`; agg[k] = (agg[k] ?? 0) + v;
    if (y >= 2024) { const q = `${e}|${c}`; enti[q] = (enti[q] ?? 0) + v; }
  });
  console.log("ANNO", y, f.m, (all / 1e8).toFixed(1));
  out[y] = { m: f.m, agg, enti };
}
out.ents = Object.fromEntries([...ents].filter(([k]) => Object.keys((out[2025] as { enti: object }).enti).some(q => q.startsWith(`${k}|`))).map(([k, r]) => [k, r]));
const z = gzipSync(JSON.stringify(out), { level: 9 }).toString("base64");
console.log("SIZE", z.length);
for (let i = 0; i < z.length; i += 8000) console.log("B64:" + z.slice(i, i + 8000));
