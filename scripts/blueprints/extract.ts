/**
 * Turns the game's blueprints.zip into normalized JSON plus a report.
 *
 *   pnpm blueprints:extract [game folder]
 *
 * Reads the game folder, never writes to it. Output is game data: do not commit it.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  FEATURE_TYPES,
  normalizeArchetype,
  normalizeClass,
  normalizeFeature,
  shortType,
  type Context,
  type Raw,
  type RawBlueprint,
} from "./normalize.ts";
import { buildReport, renderReport, type Problems } from "./report.ts";
import { readZip } from "./zip.ts";

const DEFAULT_GAME =
  "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Pathfinder Second Adventure";
const OUTPUT = join(import.meta.dirname, "../../.blueprint-output/normalized");
const OUTPUT_TYPES = new Set([
  ...FEATURE_TYPES,
  "BlueprintCharacterClass",
  "BlueprintArchetype",
]);

const game = process.argv[2] ?? process.env.WRATH_GAME_DIR ?? DEFAULT_GAME;
const assets = join(game, "Wrath_Data/StreamingAssets");
const readText = (path: string): string =>
  readFileSync(path, "utf8").replace(/^\uFEFF/, "");

const { strings } = JSON.parse(
  readText(join(assets, "Localization/enGB.json")),
) as { strings: Record<string, string> };
const gameVersion = readText(join(assets, "Version.info")).trim();

const kept: RawBlueprint[] = [];
const allTypes = new Map<string, string>();
const deleted = new Set<string>();
for (const entry of readZip(readFileSync(join(game, "blueprints.zip")))) {
  if (!entry.name.endsWith(".jbp")) continue;
  const file = JSON.parse(entry.read().toString("utf8")) as {
    AssetId: string;
    Data: Raw;
    Meta?: { ShadowDeleted?: boolean };
  };
  const type = shortType(file.Data);
  if (allTypes.has(file.AssetId))
    throw new Error(`Duplicate GUID ${file.AssetId}: ${entry.name}`);
  allTypes.set(file.AssetId, type);
  if (file.Meta?.ShadowDeleted) deleted.add(file.AssetId);
  else if (OUTPUT_TYPES.has(type))
    kept.push({ id: file.AssetId, path: entry.name, type, data: file.Data });
}
// A stable order keeps two runs comparable.
kept.sort((a, b) => (a.id < b.id ? -1 : 1));

const problems: Problems = { brokenReferences: [], missingTexts: [] };
const context: Context = {
  strings,
  onReference: (from, field, to) => {
    if (!allTypes.has(to))
      problems.brokenReferences.push({ from, field, to, why: "missing" });
    else if (deleted.has(to))
      problems.brokenReferences.push({ from, field, to, why: "deleted" });
  },
  onMissingText: (from, field, key) =>
    problems.missingTexts.push({ from, field, key }),
};
const ofType = (...types: readonly string[]): RawBlueprint[] =>
  kept.filter((b) => types.includes(b.type));

const features = ofType(...FEATURE_TYPES).map((b) =>
  normalizeFeature(b, context),
);
const classes = ofType("BlueprintCharacterClass").map((b) =>
  normalizeClass(b, context),
);
const archetypes = ofType("BlueprintArchetype").map((b) =>
  normalizeArchetype(b, classes, context),
);
const report = buildReport({
  gameVersion,
  blueprintCount: allTypes.size,
  features,
  classes,
  archetypes,
  problems,
});

mkdirSync(OUTPUT, { recursive: true });
const write = (name: string, value: unknown): void =>
  writeFileSync(join(OUTPUT, name), JSON.stringify(value, null, 1) + "\n");
write("features.json", features);
write("classes.json", classes);
write("archetypes.json", archetypes);
write("report.json", report);
const markdown = renderReport(report);
writeFileSync(join(OUTPUT, "report.md"), markdown);
console.log(`${markdown}\nWritten to ${OUTPUT}`);
