/**
 * Writes the small extract the test cases run on:
 *
 *   node scripts/blueprints/fixture.ts
 *
 * Needs the output of pnpm blueprints:extract. It keeps only the rules of the
 * blueprints named in cases.ts: no display names, no descriptions, and lists cut
 * down to those same blueprints.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ID } from "./__tests__/cases.ts";
import type { GameData } from "./evaluate.ts";
import type {
  Archetype,
  CharacterClass,
  Feature,
  LevelEntry,
} from "./normalize.ts";

const OUTPUT = join(import.meta.dirname, "../../.blueprint-output/normalized");
export const FIXTURE = join(
  import.meta.dirname,
  "__tests__/cases.fixture.json",
);

export interface Extract {
  features: Feature[];
  classes: CharacterClass[];
  archetypes: Archetype[];
}

const byId = <T extends { id: string }>(items: T[]): Map<string, T> =>
  new Map(items.map((item) => [item.id, item]));
export const toGameData = (extract: Extract): GameData => ({
  features: byId(extract.features),
  classes: byId(extract.classes),
  archetypes: byId(extract.archetypes),
});

/** The full extraction on this PC, or null if it has not been run. */
export function readExtract(): Extract | null {
  if (!existsSync(join(OUTPUT, "features.json"))) return null;
  const read = (name: string): unknown =>
    JSON.parse(readFileSync(join(OUTPUT, `${name}.json`), "utf8"));
  return {
    features: read("features") as Feature[],
    classes: read("classes") as CharacterClass[],
    archetypes: read("archetypes") as Archetype[],
  };
}

export function trim(full: Extract): Extract {
  const wanted = new Set<string>(Object.values(ID));
  for (const { id, progression } of full.classes)
    if (wanted.has(id) && progression) wanted.add(progression);

  const known = (ids: string[]): string[] => ids.filter((id) => wanted.has(id));
  const levels = (entries: LevelEntry[]): LevelEntry[] =>
    entries
      .map((e) => ({ level: e.level, features: known(e.features) }))
      .filter((e) => e.features.length > 0);
  const pick = <T extends Feature | CharacterClass | Archetype>(items: T[]) =>
    items
      .filter((item) => wanted.has(item.id))
      .map((item) => ({ ...item, name: null, description: null }));

  return {
    features: pick(full.features).map((f) => ({
      ...f,
      ...(f.selection && {
        selection: { ...f.selection, features: known(f.selection.features) },
      }),
      ...(f.progression && {
        progression: { ...f.progression, levels: levels(f.progression.levels) },
      }),
    })),
    classes: pick(full.classes).map((c) => ({
      ...c,
      prerequisites: [],
      archetypes: known(c.archetypes),
    })),
    archetypes: pick(full.archetypes).map((a) => ({
      ...a,
      prerequisites: [],
      addFeatures: levels(a.addFeatures),
      removeFeatures: levels(a.removeFeatures),
    })),
  };
}

if (process.argv[1] === import.meta.filename) {
  const full = readExtract();
  if (!full) throw new Error("Run pnpm blueprints:extract first");
  writeFileSync(FIXTURE, JSON.stringify(trim(full), null, 1) + "\n");
}
