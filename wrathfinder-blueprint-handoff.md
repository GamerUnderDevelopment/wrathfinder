# Handoff: parse Wrath's blueprints for Wrathfinder

**Type:** time-boxed spike. The question to answer is "can we get trustworthy feat data out of the game files?", not "is Wrathfinder finished?"
**Owner:** Cody
**Written:** 2026-12-26
**Corrected:** 2026-12-26, after Phase 1, against game version 2.7.0x. See "Phase 1 findings" at the end.

## The problem

Wrathfinder is a web-based character build planner for *Pathfinder: Wrath of the Righteous*. It is stalled on data: feats, their prerequisites, and the class and archetype features that let a character skip or bend those prerequisites. Scraping the wiki was slow, and prose is a poor source for rules. A wiki manager confirmed that they pull their own data from the game's blueprints.

So we read the blueprints directly. No decompiling should be needed for this spike.

## The one idea to get right

**Whether a prerequisite applies depends on how the feat is being taken, not only on the feat.**

The model must answer this:

> Can this character take feat F **through selection S** at this level?

A plain `feat -> prerequisites` table cannot express that. A Ranger can take a feat from a combat style list without meeting its prerequisites, and still not qualify for the same feat in the ordinary feat slot.

## Where the data is

| What | Where |
|---|---|
| Blueprints | `blueprints.zip` in the game folder: one `.jbp` file (JSON) per blueprint |
| English text | `Wrath_Data/StreamingAssets/Localization/enGB.json`, under the `strings` property |

The Steam folder is `C:\Program Files (x86)\Steam\steamapps\common\Pathfinder Second Adventure` (confirmed on this PC). Read the zip, not the loose `blueprints/` folder beside it: that copy is missing 28 files.

### File format

- Each file has `AssetId` (the blueprint's GUID) and `Data` (the blueprint).
- `$type` looks like `"<type guid>, <ShortName>"`. Use the short name after the last comma. Every one of the 699,195 `$type` values in the zip follows this pattern. Five short names (none of them prerequisites) are shared by two type GUIDs, so keep the GUID too.
- References to other blueprints are strings: `!bp_<guid>`. In the blueprint types we use, null is JSON `null`; a bare `!bp_` never appears there.
- Rules live mostly in the blueprint's component list (`Components` in the JSON; modding docs call it `ComponentsArray`).
- **Skip components with `"m_Flags": "Disabled"`.** Otherwise `m_Flags` is `0` or absent. No prerequisite is disabled in this version.
- **Newer fields are often missing**, not set to a default. Treat a missing boolean (`IsFeatureSelectionWhiteList`, `ExceptWhiteListed`, `Not`) as `false`. This is an assumption.
- `Meta.ShadowDeleted: true` marks 38 features and selections as deleted. `Meta` itself is often absent.
- `PrototypeLink` names a parent blueprint. Children appear to be written out in full already, so do not merge the parent in.
- Text fields such as `m_DisplayName` hold an `m_Key` to look up in `strings`. If `m_Key` is empty, use `Shared.stringkey`. `Shared` may be null, and many internal features have no text at all.

**Key everything by GUID, never by name.** Nothing guarantees that internal names or display names are unique, and near-duplicates are common.

## What to extract

| Blueprint type | Fields that matter |
|---|---|
| `BlueprintFeature` | components, `Groups`, `Ranks`, `IsClassFeature` |
| `BlueprintParametrizedFeature` | as above, plus `ParameterType`, `m_Prerequisite`, `WeaponSubCategory`, `RequireProficiency`, `IgnoreParameterFeaturePrerequisites` |
| `BlueprintFeatureSelection` | `m_AllFeatures` (always filled; ignore `m_Features`, which is empty in 180 of 460 and differs in 42), components (a selection can have its own prerequisites), `IgnorePrerequisites`, `ExceptWhiteListed`, `Mode`, `Group`, `Group2`, `Obligatory` |
| `BlueprintProgression` | `LevelEntries` (each has `Level`, `m_Features`), `m_Classes` (objects: `m_Class`, `AdditionalLevel`), `m_Archetypes` (objects: `m_Archetype`, `AdditionalLevel`), `m_AlternateProgressionClasses` (empty in every file) |
| `BlueprintCharacterClass` | `m_Progression`, `m_Archetypes`, `m_BaseAttackBonus`, `PrestigeClass`, `IsMythic`, components |
| `BlueprintArchetype` | `AddFeatures`, `RemoveFeatures` (both lists of level entries), `m_BaseAttackBonus` (null means keep the class's), components. **There is no `m_ParentClass`:** find the parent through the class's `m_Archetypes`. |

Selections can contain other selections, so walk them recursively and guard against cycles. (No cycles exist in 2.7.0x, but the ordinary feat list contains 21 nested selections.)

### Prerequisites

These are components whose type starts with `Prerequisite`. All but `PrerequisiteConditionForWeaponCategory` share four fields:

- `Group`: `All`, `Any` or `ForcedTrue` (7 uses, all on classes: Dragon Disciple and six mythic paths; meaning unknown). Expected meaning: every `All` must pass, plus at least one `Any` if there are any. **Not settled by the data:** 56 of the 276 ordinary feats mix both, so it matters.
- `CheckInProgression`
- `HideInUI`
- `IsFeatureSelectionWhiteList`: see the exceptions below.

Start with these types. They fully cover 212 of the 276 entries in the ordinary feat list (77%), so they are not enough for the 95% goal:

| Type | Own fields |
|---|---|
| `PrerequisiteFeature`, `PrerequisiteNoFeature` | `m_Feature` |
| `PrerequisiteFeaturesFromList` | `m_Features`, `Amount` (how many are needed; 10 components say `0`, meaning unknown) |
| `PrerequisiteStatValue` | `Stat`, `Value` (base attack bonus is a stat here too) |
| `PrerequisiteClassLevel` | `m_CharacterClass`, `Level`, `Not` |
| `PrerequisiteArchetypeLevel` | `m_CharacterClass`, `m_Archetype`, `Level` |
| `PrerequisiteParametrizedFeature` | `m_Feature`, `ParameterType` and one **fixed** value, such as `DuelingSword`. Only 3 uses. It is not the "same weapon" rule: that is `m_Prerequisite` on the parametrized feat itself |

21 more are used (counts at the end). The next ones that matter for ordinary feats are `PrerequisiteCondition` (a nested and/or condition tree, 16 feats), `PrerequisiteNotProficient` (12), `PrerequisiteProficiency` (8), `PrerequisiteFullStatValue` (7) and `PrerequisiteNoClassLevel` (6). Do not drop an unknown type silently: save it raw and count it.

### Exceptions: how a character gets around prerequisites

| Mechanism | Where it lives | Effect |
|---|---|---|
| Ignore prerequisites | `IgnorePrerequisites` on the **selection** | Feats taken through it skip their checks |
| Whitelist | `ExceptWhiteListed` on the selection, with `IsFeatureSelectionWhiteList` on a prerequisite | Prerequisites marked this way **still apply**, even though the selection ignores the rest. **Used by exactly one selection**, the mythic ability Extra Domain |
| Counts as another class | `ClassLevelsForPrerequisites` on a granted feature: `m_ActualClass`, `m_FakeClass`, `Modifier`, `Summand`, `m_ForSelection` | Levels in the actual class count toward the fake one. `levels * Modifier + Summand`, **rounded down** (Cody, in game, Magus). 7 features have it |
| Stands in for a stat | `ReplaceStatForPrerequisites` on a granted feature: `OldStat`, `NewStat`, `m_CharacterClass`, `SpecificNumber`, `Policy` (`NewStat`, `ClassLevel` or `MagusBaseAttack` in use). 3 features have it: Warpriest, Sword Saint, Kinetic Knight | Another stat, class levels or a fixed number replaces or adds to a stat, for prerequisite checks only |

**`m_ForSelection` does not appear to restrict anything (checked in the game, see below).** All six "counts as Fighter" rules point at the ordinary feat list, `BasicFeatSelection` (`247a4068296e8be42890143f451b4b45`). None points at the class's own bonus feat list. Read literally, a Warpriest counts as a Fighter in ordinary feat slots but **not** in Warpriest bonus feats, which is the reverse of what the tabletop rule would suggest. The game shows otherwise.

**Cody's in-game checks (2026-12-27):** Eldritch Knight is offered Weapon Specialization in **both** the ordinary and the bonus slot. Warpriest is offered it in **both** too: the ordinary slot at level 5 and the bonus slot at level 6. So the field is neither "only in this selection" nor "everywhere except this selection". Rule to code: **`m_ForSelection` does not restrict anything**, and the rule applies in every slot. Extract the field anyway. Still unchecked: whether the Eldritch Knight tested had any Fighter levels.

## Plan

**Phase 1: look before building.** Open the zip and print one full example of each blueprint type above. Correct this document wherever the real files disagree. Count blueprints by type and prerequisite components by type.

**Phase 2: extract.** Write a repeatable TypeScript script that produces normalized JSON, plus a report listing unknown prerequisite types, references that lead nowhere, and missing text.

**Phase 3: evaluate.** Write a small pure function, roughly `canTake(character, featId, selectionId) -> { allowed, reasons[] }`. The reasons matter: the app will need to say *why* a feat is unavailable.

**Phase 4: prove it** on the cases below, as Vitest tests.

**Then stop and report.** Do not change the database schema, write migrations or touch the UI in this spike.

## Test cases

The GUIDs come from a modding library, so check that each exists in Cody's version of the game. The last column is what we **expect**, based on the rules. If the data disagrees, do not bend the code to match this table: record the difference for Cody to check in the game.

| # | Case | GUID | Expected |
|---|---|---|---|
| 1 | Power Attack, ordinary feat slot | `9972f33f977fc724c838e59641b2fca5` via `247a4068296e8be42890143f451b4b45` | Normal prerequisites apply. The data asks only for Strength 13, with no base attack |
| 2 | Improved Two-Weapon Fighting, ordinary slot | `9af88f3ed8a017b45a6837eab7437629` | Refused without Dexterity 17, base attack 6 and Two-Weapon Fighting |
| 3 | The same feat, Ranger two-weapon style, level 6 | via `59d5445392ac62245a5ece9b01c05ee8` | Allowed anyway |
| 4 | Monk bonus feats, level 6 | selection `b993f42cb119b4f40ac423ae76394374` | Skips prerequisites |
| 5 | Magus taking Weapon Specialization | feat `31470b17e8446ae4ea0dacd6c5817d86`, feature `2b636b9e8dd7df94cbd372c52237eebf` | Half of Magus levels count as Fighter. Expected in every slot: see `m_ForSelection` |
| 6 | Sword Saint, same question | feature `9ab2ec65977cc524a99600babc7fe3b6` | Magus levels minus 3, gained at level 7 |
| 7 | Eldritch Scion, same question | feature `eadc14e84c7e3c34684252b5c6459a45` | Separate feature, same values as Magus (0.5) |
| 8 | Warpriest bonus feats | feature `2e134d80fef14a44aae9c087215c15af`, selection `303fd456ddb14437946e344bad9a893b` | Has both exception types, but the class level one points at the ordinary list, not this selection. Cody saw Weapon Specialization offered here at Warpriest 6, and in the ordinary slot at Warpriest 5 |
| 9 | Eldritch Knight, Diverse Training | feature `983e8ad193160b44da80b38af4927e75` | Counts as Fighter levels |
| 10 | Weapon Specialization with a different weapon than Weapon Focus | focus `1e1f627d26ad36f43bbd26cc2bf8ac7e` | Refused: the weapon must match |
| 11 | Critical Mastery (`Amount` 2 of 5). Only Diva Strike and Diva Advance also qualify | `fc85925cd241dd0408ab2f4cb171b7e3` | Needs that many from the list |
| 12 | Extra Domain, the only selection with `ExceptWhiteListed` on. It offers domains, not feats | `213a8480d22206b45acbfa0619ca5aaf` | Whitelisted prerequisites still apply |

Cases 3, 5 and 12 are the ones most likely to expose a bad model. If those three hold up, the approach is sound.

## Done means

1. One command goes from `blueprints.zip` to normalized JSON.
2. Every test case passes, or is listed as an open question with the raw data beside it.
3. The report shows how many ordinary feats use only prerequisite types we understand. Aim for 95% or more.
4. `docs/spikes/blueprint-parsing.md` records what the files really look like, corrections to this handoff, open questions, a proposed schema, and a clear **go or no-go**.

A well-explained no-go is a successful result.

## Working rules

- **Never load the zip or whole folders into your context.** It holds a very large number of files. Use scripts, and print samples and counts.
- **Never modify anything in the game folder.** Read only.
- **Do not commit game files or bulk extracted text.** Put output in a git-ignored folder. Keep test fixtures small. Cody will check Owlcat's terms before anything is published.
- **Match the project:** TypeScript, Vitest (not Jest), Drizzle (not Prisma). Read `docs/` first (the repo has no `CLAUDE.md`), and use its ticket naming.
- **Work on a branch.** Commit at the end of each phase.
- **Say what you know versus what you assume.** Quote the raw JSON for anything surprising.
- **Ask Cody** when a question can only be settled in the game. Group those questions rather than asking one at a time.

## How sure is this document?

| Confidence | What |
|---|---|
| Confirmed in the game files (Phase 1) | File locations, `.jbp` format, reference and text lookup rules, type and field names as corrected above, every test case GUID |
| Expected, not confirmed | `All`/`Any` logic, every "Expected" result above |
| Unknown | `ForcedTrue`, `Amount: 0`, what `CheckInProgression` and `Mode` (`Default`, `OnlyNew`, `OnlyRankUp`) change in practice, whether any rule exists only in game code |

If something can only be answered from game code, write it down as an open question. Do not start decompiling without asking.

## References

- BubblePrints, a blueprint viewer. Useful for checking results by eye, and its importer shows how to read the zip: https://github.com/factubsio/BubblePrints
- BlueprintCore, a modding library with field names and lists of known GUIDs: https://github.com/WittleWolfie/WW-Blueprint-Core
- Owlcat Modding Wiki, background on how blueprints work (written for an early version of the game): https://github.com/WittleWolfie/OwlcatModdingWiki/wiki
- TabletopTweaks, a rules-fix mod. It replaces the game's own "counts as Fighter" rule for Magus and Warpriest, which hints that the original has quirks. Do not copy its behavior as if it were the base game: https://github.com/Vek17/TabletopTweaks-Base

## Phase 1 findings

Source: `blueprints.zip`, game version 2.7.0x. 236,661 blueprints of 334 types. All parse as JSON, with no duplicate GUIDs. Mods are installed on this PC, but the zip itself is what was read.

### Blueprints by type

Only the types we use. The full list is in the git-ignored `.blueprint-output/phase1/counts.json`, next to one full example of each.

| Type | Count |
|---|---|
| `BlueprintFeature` | 9,085 |
| `BlueprintProgression` | 633 |
| `BlueprintFeatureSelection` | 460 |
| `BlueprintArchetype` | 213 |
| `BlueprintParametrizedFeature` | 127 |
| `BlueprintCharacterClass` | 74 |

### Prerequisite components by type

4,548 components of 28 types, counted across all blueprints.

| Type | Count |
|---|---|
| `PrerequisiteFeature` | 1,233 |
| `PrerequisiteNoFeature` | 849 |
| `PrerequisiteNoArchetype` | 509 |
| `PrerequisiteClassLevel` | 448 |
| `PrerequisiteStatValue` | 286 |
| `PrerequisiteFeaturesFromList` | 194 |
| `PrerequisiteClassSpellLevel` | 188 |
| `PrerequisiteArchetypeLevel` | 163 |
| `PrerequisiteCondition` | 162 |
| `PrerequisiteNoClassLevel` | 160 |
| `PrerequisiteAlignment` | 79 |
| `PrerequisiteProficiency` | 45 |
| `PrerequisiteIsPet` | 44 |
| `PrerequisiteNotProficient` | 36 |
| `PrerequisiteConditionForWeaponCategory` | 28 |
| `PrerequisitePet` | 24 |
| `PrerequisiteAnySpellsInSpellbook` | 21 |
| `PrerequisiteEtude` | 16 |
| `PrerequisiteMainCharacter` | 13 |
| `PrerequisiteFullStatValue` | 12 |
| `PrerequisiteCasterTypeSpellLevel` | 12 |
| `PrerequisiteSelectionPossible` | 5 |
| `PrerequisitePlayerHasFeature` | 5 |
| `PrerequisiteCharacterLevel` | 4 |
| `PrerequisiteParametrizedFeature` | 3 |
| `PrerequisiteParametrizedWeaponSubcategory` | 3 |
| `PrerequisiteCasterType` | 3 |
| `PrerequisiteMythicLevel` | 3 |

### Other surprises

- 88 selections ignore prerequisites. Most are short style lists, but some are huge: Loremaster's combat feat list (152 entries) and Golden Dragon's level 2 feats (268).
- Ranger's level 6 style list requires having the level 2 list of the same style. That prerequisite sits on the selection, not on the feat.
- Four archetypes belong to no class (`ElementalMasterArchetype`, `FighterSwordAndBoard`, `BodyguardArchetype`, `CauldronWitchArchetype`) and look unused. Six Bard archetypes belong to two classes, `BardClass` and `BardClass_Penta`.
- 26 distinct references from the scanned feature-related blueprints lead nowhere.

### Questions to check in the game

1. Warpriest bonus feat, Warpriest level 6, no Fighter levels, with Weapon Focus: is Weapon Specialization offered in the **bonus** feat slot? In an **ordinary** slot? **Answered: both** (ordinary at level 5, bonus at level 6).
2. Same question for Magus from level 10, when the rule is gained.
3. Magus level 11, in whichever slot question 2 shows the rule works: is Disruptive (needs Fighter 6) offered? Half of 11 is 5.5, so yes means it rounds up. **Answered: it rounds down.**
4. Eldritch Knight, no Fighter levels, enough Eldritch Knight levels for the feat: does Diverse Training count in an **ordinary** slot, the Eldritch Knight bonus slot, or both? **Answered: both.**
5. Loremaster's combat feat secret: does it really offer feats you do not qualify for? **Answered: yes, any combat feat, prerequisites ignored.** This confirms `IgnorePrerequisites`.

## Phase 2 results

Run `pnpm blueprints:extract` (needs Node 24, takes about 7 seconds). Pass another game folder as an argument if needed. It writes `features.json`, `classes.json`, `archetypes.json`, `report.json` and `report.md` to the git-ignored `.blueprint-output/normalized/`.

- **Ordinary feats:** 276 of 276 have every prerequisite parsed, and 633 of 633 when nested selections are followed. Parsed means the data was read in full. Whether we *evaluate* it correctly is Phase 3.
- **Unknown prerequisites:** 1 of 4,536. `MythicLichSkeletonFighterClass` has a `PrerequisiteClassLevel` with no class. It is kept raw.
- **References that lead nowhere:** 5, four of them on that same class. The fifth is on the Separatist version of the Scalykind domain.
- **Missing text:** 103 entries. No ordinary feat lacks a name.
- An unknown type, field or value is kept raw and listed in the report. Deleted blueprints and disabled components are left out.
- Two runs give identical files. A separate Python check of every record found no differences from the raw data.

`PrerequisiteConditionForWeaponCategory` and some conditions depend on what the character has equipped, or on story progress. Phase 3 must decide how to answer those for a planner.

## Phase 3 results

`canTake(data, character, featId, selectionId, parameter?)` in `scripts/blueprints/evaluate.ts` answers `allowed`, `refused` or `depends`, with reasons. `depends` covers equipment, story progress, anything the caller left out, and rules we have not settled. `grantedFeatures` works out what class levels and archetypes give.

A trial run of all 12 test cases on the real data matched the Expected column. They become proper tests in Phase 4.

**Settled by the game's own texts:** "counts as Fighter" levels stack with real Fighter levels (Magus, Sword Saint, Eldritch Knight).

**Read from the data, not confirmed in the game:**

- `All`/`Any`: every `All` plus one `Any`. It gives sensible rules throughout, such as Pummeling Bully: both feats, plus base attack 9 or Monk 5.
- `ForcedTrue`: passing it overrides the rest. All 7 uses say "already has a level in this class" or close to it.
- `Amount: 0`: at least one. Paladin lists its gods this way.
- `Mode`: `OnlyNew` refuses what you have, `OnlyRankUp` refuses what you do not.
- `CheckInProgression` is not used.

**Answered `depends` until checked in the game:**

1. Warpriest 4 / Fighter 4 (base attack 7), choosing a feat that needs base attack 8, such as Improved Critical: is it offered? Yes means class levels replace only Warpriest's share of base attack.
2. Proficient with some but not all of a listed group (bucklers only, looking at Shield Focus): is it offered? And with some martial weapons, is Martial Weapon Proficiency offered?
3. Loremaster's combat feat secret, Weapon Specialization: can you pick a weapon you have no Weapon Focus in?

**Not in the data we extract:** which weapons belong to a type such as "one-handed piercing", and Eldritch Knight's text about adding levels to an arcane class.

## Phase 4 results

All 12 cases pass as tests in `scripts/blueprints/__tests__/cases.test.ts`. Findings, proposed schema and the decision (**go**) are in `docs/spikes/blueprint-parsing.md`.
