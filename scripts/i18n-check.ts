import { readFileSync } from "node:fs";

// Fails when a text exists in one language only, or when its {variables} differ (PRD UI-12).
type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]): [string, string][] =>
    typeof value === "string" ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`),
  );
}

const load = (locale: string) =>
  new Map(flatten(JSON.parse(readFileSync(new URL(`../src/messages/${locale}.json`, import.meta.url), "utf8"))));
const variables = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort().join();

const en = load("en");
const bn = load("bn");
const problems: string[] = [];
for (const key of new Set([...en.keys(), ...bn.keys()])) {
  const a = en.get(key)?.trim();
  const b = bn.get(key)?.trim();
  if (!a) problems.push(`${key}: no English text`);
  else if (!b) problems.push(`${key}: no Bangla text`);
  else if (variables(a) !== variables(b)) problems.push(`${key}: different variables`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${en.size} texts, all in English and Bangla.`);
