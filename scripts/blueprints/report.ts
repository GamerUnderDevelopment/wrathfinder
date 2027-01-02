import type { Archetype, CharacterClass, Feature } from "./normalize.ts";
import type { Prerequisite } from "./specs.ts";

/** The selection behind an ordinary feat slot. */
export const BASIC_FEATS = "247a4068296e8be42890143f451b4b45";

export interface Problems {
  brokenReferences: {
    from: string;
    field: string;
    to: string;
    why: "missing" | "deleted";
  }[];
  missingTexts: { from: string; field: string; key: string }[];
}
interface Extracted {
  gameVersion: string;
  blueprintCount: number;
  features: Feature[];
  classes: CharacterClass[];
  archetypes: Archetype[];
  problems: Problems;
}
interface Coverage {
  total: number;
  understood: number;
}
export interface Report {
  gameVersion: string;
  blueprintCount: number;
  extracted: Record<string, number>;
  prerequisites: Record<string, number>;
  unknownPrerequisites: {
    from: string;
    name: string;
    rawType: string;
    reason: string;
  }[];
  ordinaryFeats: Coverage & {
    /** Following the nested selections too, such as every Rogue talent. */
    withNested: Coverage;
    prerequisites: Record<string, number>;
    unnamed: string[];
  };
  brokenReferences: (Problems["brokenReferences"][number] & { name: string })[];
  missingTexts: (Problems["missingTexts"][number] & { name: string })[];
}

const count = (values: string[]): Record<string, number> => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]));
};
const typeName = (p: Prerequisite): string =>
  p.type === "Unknown" ? `Unknown: ${p.rawType}` : p.type;
const coverage = (features: Feature[]): Coverage => ({
  total: features.length,
  understood: features.filter((f) =>
    f.prerequisites.every((p) => p.type !== "Unknown"),
  ).length,
});

export function buildReport(input: Extracted): Report {
  const { features, classes, archetypes, problems } = input;
  const all = [...features, ...classes, ...archetypes];
  const names = new Map(all.map((item) => [item.id, item.internalName]));
  const named = <T extends { from: string }>(items: T[]) =>
    items.map((item) => ({ ...item, name: names.get(item.from) ?? item.from }));

  const byId = new Map(features.map((f) => [f.id, f]));
  const optionsOf = (id: string): Feature[] =>
    (byId.get(id)?.selection?.features ?? []).flatMap(
      (option) => byId.get(option) ?? [],
    );
  const ordinary = optionsOf(BASIC_FEATS);
  // A Set visits items added while looping, and never the same one twice, so cycles end.
  const nested = new Set(ordinary);
  for (const feature of nested)
    for (const option of optionsOf(feature.id)) nested.add(option);

  return {
    gameVersion: input.gameVersion,
    blueprintCount: input.blueprintCount,
    extracted: {
      ...count(features.map((f) => f.type)),
      BlueprintCharacterClass: classes.length,
      BlueprintArchetype: archetypes.length,
    },
    prerequisites: count(all.flatMap((i) => i.prerequisites.map(typeName))),
    unknownPrerequisites: all.flatMap((item) =>
      item.prerequisites.flatMap((p) =>
        p.type === "Unknown"
          ? {
              from: item.id,
              name: item.internalName,
              rawType: p.rawType,
              reason: p.reason,
            }
          : [],
      ),
    ),
    ordinaryFeats: {
      ...coverage(ordinary),
      withNested: coverage([...nested]),
      prerequisites: count(
        ordinary.flatMap((f) => f.prerequisites.map(typeName)),
      ),
      unnamed: ordinary.filter((f) => !f.name).map((f) => f.internalName),
    },
    brokenReferences: named(problems.brokenReferences),
    missingTexts: named(problems.missingTexts),
  };
}

export function renderReport(report: Report): string {
  const { ordinaryFeats: feats } = report;
  const share = ({ understood, total }: Coverage): string =>
    `${understood} of ${total} (${total ? ((100 * understood) / total).toFixed(1) : "0"}%)`;
  const table = (counts: Record<string, number>): string =>
    [
      "| Type | Count |",
      "|---|---|",
      ...Object.entries(counts).map(([type, n]) => `| ${type} | ${n} |`),
    ].join("\n");
  const list = (items: string[]): string =>
    items.length ? items.map((item) => `- ${item}`).join("\n") : "None.";

  return `# Blueprint extraction report

Game version: ${report.gameVersion}
Blueprints read: ${report.blueprintCount}

## Ordinary feats we can read in full

- Ordinary feat list: ${share(feats)}
- Including nested selections: ${share(feats.withNested)}
- Without a display name: ${feats.unnamed.join(", ") || "none"}

"Read in full" means every prerequisite was parsed. It does not mean we know how the game evaluates it.

${table(feats.prerequisites)}

## Extracted

${table(report.extracted)}

## All prerequisites

${table(report.prerequisites)}

## Unknown prerequisites (${report.unknownPrerequisites.length})

${list(report.unknownPrerequisites.map((p) => `${p.name} \`${p.from}\`: ${p.rawType}, ${p.reason}`))}

## References that lead nowhere (${report.brokenReferences.length})

${list(report.brokenReferences.map((r) => `${r.name} \`${r.from}\`: ${r.field} to \`${r.to}\` (${r.why})`))}

## Missing text (${report.missingTexts.length})

${list(report.missingTexts.map((t) => `${t.name} \`${t.from}\`: ${t.field}`))}
`;
}
