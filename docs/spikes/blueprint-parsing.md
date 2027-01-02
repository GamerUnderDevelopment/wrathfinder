# Spike: reading feat data from the game files

**Question:** can we get trustworthy feat data out of the game files?
**Answer: go.** Two things to settle first: Owlcat's terms for publishing the data, and a wider comparison with the game.
**Date:** 2026-12-27. **Game version:** 2.7.0x. **Branch:** `spike/blueprint-parsing`.

## Why go

| Evidence | Result |
|---|---|
| The 12 test cases from the handoff | All give the expected answer, on the real data |
| Ordinary feats whose prerequisites we read in full | 276 of 276 (goal: 95%) |
| Prerequisites not understood, all blueprints | 1 of 4,536, on an unused-looking Lich skeleton class |
| Extracted records that differ from the raw files (separate check) | 0 of 10,719 |
| Ordinary feats answered "depends" for a fully described level 8 Fighter, Rogue or Wizard | 1 of 276 each |

The answer depends on the slot as well as the feat, as the handoff said. The data carries everything needed for that.

**What this does not prove.** The 12 cases check the ideas, not every feat. In the game itself, only these were seen: Weapon Specialization for Warpriest and Eldritch Knight in both slots, Magus rounding down, and Loremaster's secret skipping prerequisites. The remaining expected answers come from the rules and the data.

## How to run it

| Command | What it does |
|---|---|
| `pnpm blueprints:extract` | Game files to JSON and a report in `.blueprint-output/normalized/` (git-ignored), about 7 seconds. Needs Node 24 |
| `node scripts/blueprints/fixture.ts` | Rebuilds the small test fixture after a game update |
| `pnpm test` | Runs the 12 cases on the fixture, and again on the full extraction if it is there |

The code is in `scripts/blueprints/`: `zip.ts` and `normalize.ts` read, `specs.ts` lists every rule type we understand, `evaluate.ts` holds `canTake` and `grantedFeatures`.

## What the files look like

The full description is in `wrathfinder-blueprint-handoff.md`, corrected against the real files. In short:

- `blueprints.zip` holds 236,661 JSON files, one per blueprint, each with a unique GUID. English text is in `enGB.json`.
- Rules are components on a blueprint. 28 prerequisite types are in use.
- Something new after a game update is kept raw and reported, and the checker answers "depends" for it.

## Corrections to the handoff

| The handoff said | The files say |
|---|---|
| Seven prerequisite types to start with | They cover 77% of ordinary feats. All 28 are now handled |
| Archetypes name their parent class | They do not. The class lists its archetypes |
| `PrerequisiteParametrizedFeature` is the "same weapon" rule | It checks one fixed value. The rule is `m_Prerequisite` on the feat |
| `m_ForSelection` limits a "counts as Fighter" rule to one slot | It limits nothing: seen in the game |
| Whitelisting is a general mechanism | Only Extra Domain uses it |

## Readings we rely on

| Reading | Basis |
|---|---|
| Counted levels stack with real levels | The game's own descriptions |
| Counted levels round down | Seen in the game (Magus) |
| Every `All` rule plus one `Any` rule | Data only, but it fits throughout |
| `ForcedTrue` overrides the rest | Data only. Affects classes, not feats |
| `Amount: 0` means at least one | Data only (Paladin's gods) |
| `OnlyNew` and `OnlyRankUp` mean what they say | Names only |
| A missing boolean is false | Assumption |

## Open questions

To check in the game. The checker answers "depends" for these:

1. Warpriest 4 / Fighter 4: is Improved Critical offered? It needs base attack 8 and the character has 7.
2. Proficient with only part of a listed group: is Shield Focus offered with bucklers only, and Martial Weapon Proficiency with some martial weapons?
3. Loremaster's combat feat secret: Weapon Specialization for a weapon without Weapon Focus?

Gaps in what we extract, to fill before building on this:

- **Proficiencies.** The caller has to list them. The data has them in about 160 components.
- **Weapon types**, such as which weapons are one-handed piercing. Needed for Fencing Grace, Slashing Grace and Point-Blank Master.
- **Features given by other features.** `grantedFeatures` follows class levels, archetypes and progressions only. Of the 206 features that ordinary feats ask about, 24 are given some other way: by races, or by components such as `AddFacts`.
- **Races, spellbooks and base attack tables** are not extracted.
- Eldritch Knight's text says its levels also add to an arcane class. No such rule was found in what we extract.

## Proposed schema

A proposal only. Nothing was changed in this spike.

```ts
// Imported from the game. Replaced as a whole on each import.
export const gameFeatures = pgTable("game_features", {
  id: text("id").primaryKey(), // the blueprint's GUID
  type: text("type").notNull(),
  internalName: text("internal_name").notNull(),
  name: text("name"),
  ranks: integer("ranks").notNull(),
  // Prerequisites, counts-as rules, parameter rules, progression levels.
  rules: jsonb("rules").$type<FeatureRules>().notNull(),
});

export const gameSelectionOptions = pgTable(
  "game_selection_options",
  {
    selectionId: text("selection_id").notNull().references(() => gameFeatures.id),
    featureId: text("feature_id").notNull().references(() => gameFeatures.id),
  },
  (t) => [primaryKey({ columns: [t.selectionId, t.featureId] })],
);

// One row per pick. The slot is stored, because the answer depends on it.
export const characterChoices = pgTable("character_choices", {
  id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
  characterId: bigint("character_id", { mode: "bigint" })
    .notNull()
    .references(() => characters.id, { onDelete: "cascade" }),
  characterLevel: integer("character_level").notNull(),
  // No foreign keys: a saved build must survive a re-import.
  selectionId: text("selection_id").notNull(),
  featureId: text("feature_id").notNull(),
  parameter: text("parameter"), // the weapon, school and so on
});
```

Classes and archetypes get tables like `game_features`, plus a join table, because six archetypes belong to two classes. A `game_imports` table should record the game version.

**Why rules are JSON and not tables:** there are 28 types with different fields, some nested, and the checker always reads a feat's rules as a whole. The TypeScript types in `specs.ts` keep them checked.

## Suggested next steps

1. Check Owlcat's terms. The rules (IDs and numbers) and the texts (names and descriptions) may need separate answers.
2. Extract proficiencies, weapon types, races and `AddFacts`.
3. Compare the full feat list with the game for three or four real characters, one of them multiclass. That tests far more than single cases do.
4. Turn the schema into a ticket.
