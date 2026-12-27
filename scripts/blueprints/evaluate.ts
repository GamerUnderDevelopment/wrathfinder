/**
 * Can this character take this feat through this selection, and if not, why not?
 *
 * Pure: everything comes from the arguments. An answer is only "allowed" or
 * "refused" when the data and the character settle it. Anything else, such as
 * equipment, story progress or a detail the caller left out, is "depends".
 */
import type {
  Archetype,
  CharacterClass,
  Feature,
  LevelEntry,
} from "./normalize.ts";
import type { Condition, Prerequisite } from "./specs.ts";

export interface GameData {
  features: ReadonlyMap<string, Feature>;
  classes: ReadonlyMap<string, CharacterClass>;
  archetypes: ReadonlyMap<string, Archetype>;
}

export interface HeldFeature {
  id: string;
  /** For parametrized feats: the weapon category, spell school and so on. */
  parameter?: string;
  /** Defaults to 1. */
  rank?: number;
}

/** Leave an optional field out when it is not known: rules on it then give "depends". */
export interface Character {
  /** Mythic classes included. */
  classes: { id: string; level: number; archetypes?: string[] }[];
  /** By the game's names, such as Strength, BaseAttackBonus, SkillMobility. */
  stats: Record<string, number>;
  /**
   * Everything held: feats, class features, and the selections they were taken
   * through. grantedFeatures gives the part that comes from class levels.
   */
  features: HeldFeature[];
  /** Such as "NeutralGood". */
  alignment?: string;
  armorProficiencies?: string[];
  weaponProficiencies?: string[];
  spellcasting?: {
    classId: string;
    arcane: boolean;
    spontaneous: boolean;
    maxSpellLevel: number;
  }[];
  isMainCharacter?: boolean;
  /** Defaults to false. */
  isPet?: boolean;
  /** Such as "AnimalCompanion". */
  pets?: string[];
}

export type Verdict = "allowed" | "refused" | "depends";
export interface Reason {
  verdict: "refused" | "depends";
  message: string;
  /** The rules behind it: several when any one of them would do. */
  prerequisites: Prerequisite[];
}
export interface Answer {
  verdict: Verdict;
  /** What stands in the way or is undecided. Empty when allowed. */
  reasons: Reason[];
  /** The selection skips the feat's prerequisites, or all but the whitelisted ones. */
  prerequisitesIgnored: boolean;
}

interface Outcome {
  verdict: Verdict;
  message: string;
}

const outcome = (
  met: boolean | undefined,
  message: string,
  unknown = "not known for this character",
): Outcome =>
  met === undefined
    ? { verdict: "depends", message: `${message} (${unknown})` }
    : { verdict: met ? "allowed" : "refused", message };

const not = (o: Outcome): Outcome => ({
  verdict:
    o.verdict === "depends"
      ? "depends"
      : o.verdict === "allowed"
        ? "refused"
        : "allowed",
  message: `Not: ${o.message}`,
});

function allOf(verdicts: Verdict[]): Verdict {
  if (verdicts.includes("refused")) return "refused";
  return verdicts.includes("depends") ? "depends" : "allowed";
}
function anyOf(verdicts: Verdict[]): Verdict {
  if (verdicts.includes("allowed")) return "allowed";
  return verdicts.includes("depends") ? "depends" : "refused";
}

const MEDIUM_ATTACK = "4c936de4249b61e419a3fb775b9f2581";
const LOW_ATTACK = "0538081888b2d8c41893d25d098dee99";

class Evaluator {
  private readonly data: GameData;
  private readonly character: Character;
  private readonly parameter: string | undefined;

  constructor(data: GameData, character: Character, parameter?: string) {
    this.data = data;
    this.character = character;
    this.parameter = parameter;
  }

  name(id: string): string {
    const found =
      this.data.features.get(id) ??
      this.data.classes.get(id) ??
      this.data.archetypes.get(id);
    return found?.name ?? found?.internalName ?? id;
  }

  private held(id: string): HeldFeature[] {
    return this.character.features.filter((f) => f.id === id);
  }
  private has(id: string): boolean {
    return this.held(id).length > 0;
  }
  private rank(id: string): number {
    return this.held(id).reduce((sum, f) => sum + (f.rank ?? 1), 0);
  }

  private classLevel(id: string): number {
    return this.character.classes
      .filter((c) => c.id === id)
      .reduce((sum, c) => sum + c.level, 0);
  }
  private totalLevel(mythic: boolean): number {
    return this.character.classes
      .filter(
        (c) => (this.data.classes.get(c.id)?.isMythic ?? false) === mythic,
      )
      .reduce((sum, c) => sum + c.level, 0);
  }
  /** Own levels plus those that count toward the class. The game's texts say they stack. */
  private countedLevel(id: string): number {
    const rules = this.heldFeatureData().flatMap((f) => f.classLevelRules);
    // forSelection is not looked at: it restricts nothing in the game.
    return rules
      .filter((rule) => rule.fakeClass === id)
      .reduce(
        (sum, rule) =>
          sum +
          Math.max(
            0,
            Math.floor(
              this.classLevel(rule.actualClass) * rule.modifier + rule.summand,
            ),
          ),
        this.classLevel(id),
      );
  }
  private heldFeatureData(): Feature[] {
    return [...new Set(this.character.features.map((f) => f.id))].flatMap(
      (id) => this.data.features.get(id) ?? [],
    );
  }

  private stat(stat: string, needed: number): Outcome {
    const message = `${stat} ${needed}`;
    const own = this.character.stats[stat];
    // The value is somewhere between these two.
    let [low, high] = [own ?? -Infinity, own ?? Infinity];
    for (const rule of this.heldFeatureData().flatMap((f) => f.statRules)) {
      if (rule.oldStat !== stat) continue;
      if (rule.policy === "NewStat") {
        const other = this.character.stats[rule.newStat];
        low = Math.max(low, other ?? -Infinity);
        high = Math.max(high, other ?? Infinity);
      } else if (
        (rule.policy === "ClassLevel" || rule.policy === "MagusBaseAttack") &&
        rule.characterClass !== null
      ) {
        // For a multiclass character it is not known whether the class level
        // replaces the whole base attack bonus or only that class's share of it.
        const level = this.classLevel(rule.characterClass);
        low = Math.max(low, level);
        high = Math.max(
          high,
          high + level - this.attackBonus(rule.characterClass, level),
        );
      } else {
        high = Infinity;
      }
    }
    if (low >= needed) return outcome(true, message);
    if (high < needed) return outcome(false, message);
    return outcome(
      undefined,
      message,
      own === undefined ? undefined : "not known how the bonus adds up here",
    );
  }
  private attackBonus(classId: string, level: number): number {
    const archetypes = this.character.classes
      .filter((c) => c.id === classId)
      .flatMap((c) => c.archetypes ?? []);
    const table =
      archetypes
        .map((id) => this.data.archetypes.get(id)?.baseAttackBonus)
        .find((id) => id) ?? this.data.classes.get(classId)?.baseAttackBonus;
    if (table === MEDIUM_ATTACK) return Math.floor((level * 3) / 4);
    if (table === LOW_ATTACK) return Math.floor(level / 2);
    return level;
  }

  /** How many of the listed proficiencies are held, or undefined if not known. */
  private proficient(p: {
    armorProficiencies: string[];
    weaponProficiencies: string[];
  }): "all" | "some" | "none" | undefined {
    const { armorProficiencies: armor, weaponProficiencies: weapons } =
      this.character;
    if (
      (p.armorProficiencies.length > 0 && !armor) ||
      (p.weaponProficiencies.length > 0 && !weapons)
    )
      return undefined;
    const checks = [
      ...p.armorProficiencies.map((x) => armor?.includes(x)),
      ...p.weaponProficiencies.map((x) => weapons?.includes(x)),
    ];
    if (checks.every(Boolean)) return "all";
    return checks.some(Boolean) ? "some" : "none";
  }

  prerequisite(p: Prerequisite): Outcome {
    const { character } = this;
    switch (p.type) {
      case "PrerequisiteFeature":
        return outcome(this.has(p.feature), this.name(p.feature));
      case "PrerequisiteNoFeature":
        return outcome(
          !this.has(p.feature),
          `Must not have ${this.name(p.feature)}`,
        );
      case "PrerequisiteFeaturesFromList": {
        // Amount 0 is read as "at least one". Paladin lists its gods this way,
        // which would be pointless if none were needed.
        const amount = Math.max(1, p.amount);
        const count = p.features.filter((id) => this.has(id)).length;
        return outcome(
          p.restrictIfNot ? undefined : count >= amount,
          `At least ${amount} of: ${p.features.map((id) => this.name(id)).join(", ")}`,
          "rule not understood",
        );
      }
      case "PrerequisitePlayerHasFeature":
        return outcome(
          character.isMainCharacter ? this.has(p.feature) : undefined,
          `The main character has ${this.name(p.feature)}`,
        );
      case "PrerequisiteParametrizedFeature": {
        const value =
          p.parameterType === "WeaponCategory"
            ? p.weaponCategory
            : p.parameterType === "SpellSchool"
              ? p.spellSchool
              : null;
        return this.heldWith(p.feature, value);
      }
      case "PrerequisiteParametrizedWeaponSubcategory":
        return outcome(
          this.has(p.feature) ? undefined : false,
          `${this.name(p.feature)} with a weapon of type ${p.subCategory}`,
          "check the weapon's type",
        );
      case "PrerequisiteSelectionPossible": {
        const options =
          this.data.features.get(p.thisFeature)?.selection?.features ?? [];
        const verdicts = options.flatMap((id) => {
          const option = this.data.features.get(id);
          return option ? allOf(this.feat(option).map((r) => r.verdict)) : [];
        });
        const verdict = anyOf(verdicts);
        return {
          verdict,
          message: `At least one option in ${this.name(p.thisFeature)} can be taken`,
        };
      }
      case "PrerequisiteStatValue":
      case "PrerequisiteFullStatValue":
        return this.stat(p.stat, p.value);
      case "PrerequisiteCharacterLevel":
        return outcome(
          this.totalLevel(false) >= p.level,
          `Character level ${p.level}`,
        );
      case "PrerequisiteMythicLevel":
        return outcome(
          this.totalLevel(true) >= p.level,
          `Mythic level ${p.level}`,
        );
      case "PrerequisiteClassLevel": {
        const message = `${this.name(p.characterClass)} level ${p.level}`;
        return p.not
          ? not(outcome(this.classLevel(p.characterClass) >= p.level, message))
          : outcome(this.countedLevel(p.characterClass) >= p.level, message);
      }
      case "PrerequisiteNoClassLevel":
        return outcome(
          this.classLevel(p.characterClass) === 0,
          `No levels in ${this.name(p.characterClass)}`,
        );
      case "PrerequisiteArchetypeLevel":
        return outcome(
          this.hasArchetype(p.characterClass, p.archetype) &&
            this.classLevel(p.characterClass) >= p.level,
          `${this.name(p.archetype)} level ${p.level}`,
        );
      case "PrerequisiteNoArchetype":
        return outcome(
          !this.hasArchetype(p.characterClass, p.archetype),
          `Must not be ${this.name(p.archetype)}`,
        );
      case "PrerequisiteClassSpellLevel":
        return outcome(
          character.spellcasting?.some(
            (s) =>
              s.classId === p.characterClass &&
              s.maxSpellLevel >= p.requiredSpellLevel,
          ),
          `Casts level ${p.requiredSpellLevel} spells as ${this.name(p.characterClass)}`,
        );
      case "PrerequisiteCasterType":
        return outcome(
          character.spellcasting?.some((s) => s.arcane === p.isArcane),
          `Casts ${p.isArcane ? "arcane" : "divine"} spells`,
        );
      case "PrerequisiteCasterTypeSpellLevel":
        return outcome(
          character.spellcasting?.some(
            (s) =>
              s.arcane === p.isArcane &&
              (s.spontaneous || !p.onlySpontaneous) &&
              s.maxSpellLevel >= p.requiredSpellLevel,
          ),
          `Casts ${p.isArcane ? "arcane" : "divine"} spells of level ${p.requiredSpellLevel}${p.onlySpontaneous ? " spontaneously" : ""}`,
        );
      case "PrerequisiteAnySpellsInSpellbook":
        return outcome(
          undefined,
          p.shouldHaveSpellText ?? "Has a suitable spell in the spellbook",
        );
      case "PrerequisiteProficiency":
      case "PrerequisiteNotProficient": {
        const wanted = p.type === "PrerequisiteProficiency";
        const list = [...p.armorProficiencies, ...p.weaponProficiencies];
        const held = this.proficient(p);
        return outcome(
          held === undefined || held === "some"
            ? undefined
            : (held === "all") === wanted,
          `${wanted ? "Proficient" : "Not already proficient"} with ${list.join(", ")}`,
          held === "some" ? "has only some of them" : undefined,
        );
      }
      case "PrerequisiteAlignment":
        return outcome(
          p.ingorePrerequisiteCheck || this.isAligned(p.alignment),
          `Alignment: ${p.alignment.join(" or ")}`,
        );
      case "PrerequisiteIsPet":
        return outcome(
          (character.isPet ?? false) !== p.not,
          p.not ? "Must not be a pet" : "Must be a pet",
        );
      case "PrerequisitePet": {
        const has = character.pets?.includes(p.ownType);
        return outcome(
          has === undefined ? undefined : has !== p.noCompanion,
          `${p.noCompanion ? "No pet" : "Has a pet"} of type ${p.ownType}`,
        );
      }
      case "PrerequisiteMainCharacter":
        return outcome(
          character.isMainCharacter === undefined
            ? undefined
            : character.isMainCharacter !== p.companion,
          p.companion ? "Must be a companion" : "Must be the main character",
        );
      case "PrerequisiteEtude":
        return outcome(
          undefined,
          p.uIText ?? "Story progress",
          "story progress",
        );
      case "PrerequisiteCondition": {
        const result = this.condition(p.condition);
        return p.uIText ? { ...result, message: p.uIText.trim() } : result;
      }
      case "PrerequisiteConditionForWeaponCategory": {
        const categories = p.weaponCategories.join(", ");
        if (this.parameter === undefined)
          return outcome(
            undefined,
            `Extra rule for ${categories}`,
            "choose a weapon",
          );
        if (!p.weaponCategories.includes(this.parameter))
          return outcome(true, `Extra rule for ${categories}`);
        const result = this.condition(p.condition);
        return {
          ...result,
          message: `For ${this.parameter}: ${result.message}`,
        };
      }
      case "Unknown":
        return outcome(undefined, p.rawType, "rule not understood");
    }
  }

  private hasArchetype(classId: string, archetypeId: string): boolean {
    return this.character.classes.some(
      (c) => c.id === classId && (c.archetypes ?? []).includes(archetypeId),
    );
  }

  /** Undefined when not known. The data mixes "LawfulGood" with "Good". */
  private isAligned(allowed: string[]): boolean | undefined {
    const { alignment } = this.character;
    if (alignment === undefined) return undefined;
    return allowed.some(
      (a) =>
        a === alignment ||
        (["Good", "Evil", "Lawful", "Chaotic"].includes(a) &&
          alignment.includes(a)),
    );
  }

  private condition(c: Condition): Outcome {
    const result = this.plainCondition(c);
    return c.not ? not(result) : result;
  }
  private plainCondition(c: Condition): Outcome {
    const inRange = (
      level: number,
      min: number | null,
      max: number | null,
    ): boolean => level >= (min ?? 0) && level <= (max ?? Infinity);
    switch (c.type) {
      case "Group": {
        const results = c.conditions.map((x) => this.condition(x));
        const verdicts = results.map((r) => r.verdict);
        return {
          verdict: c.operation === "And" ? allOf(verdicts) : anyOf(verdicts),
          message: results
            .map((r) => r.message)
            .join(c.operation === "And" ? " and " : " or "),
        };
      }
      case "HasFact":
      case "ContextConditionHasFact":
        // The other unit is the main character, who may be someone else.
        if (
          c.type === "HasFact" &&
          c.unit === "PlayerCharacter" &&
          !this.character.isMainCharacter
        )
          return outcome(undefined, `Main character has ${this.name(c.fact)}`);
        return outcome(
          this.has(c.fact) ||
            (this.data.features.has(c.fact) ? false : undefined),
          this.name(c.fact),
        );
      case "ContextConditionCharacterClass":
        return outcome(
          this.classLevel(c.class) >= Math.max(1, c.minLevel),
          `${this.name(c.class)} level ${Math.max(1, c.minLevel)}`,
        );
      case "UnitClass":
      case "IsUnitMythicLevel": {
        const isClass = c.type === "UnitClass";
        const what = isClass ? this.name(c.class) : "Mythic";
        const min = (isClass ? c.limitMinLevel : c.checkMinLevel)
          ? c.minLevel
          : isClass
            ? 1
            : null;
        const max = (isClass ? c.limitMaxLevel : c.checkMaxLevel)
          ? c.maxLevel
          : null;
        const message = `${what} level ${min ?? 0}${max === null ? "" : ` to ${max}`}`;
        if (c.unit === "PlayerCharacter" && !this.character.isMainCharacter)
          return outcome(undefined, `Main character: ${message}`);
        const level = isClass
          ? this.classLevel(c.class)
          : this.totalLevel(true);
        return outcome(inRange(level, min, max), message);
      }
      case "ContextConditionBuffRank": {
        const id = c.useFactInsteadBuff ? c.fact : null;
        return outcome(
          id === null ? undefined : this.rank(id) >= c.rankValue,
          `${id === null ? "An effect" : this.name(id)} taken ${c.rankValue} times`,
        );
      }
      case "ContextConditionIsMainCharacter":
        return outcome(this.character.isMainCharacter, "Is the main character");
      case "ContextConditionIsWeaponEquipped":
        return outcome(
          undefined,
          c.checkWeaponCategory
            ? `${c.category} equipped`
            : "The right weapon equipped",
          "equipment",
        );
      case "CompanionInParty":
      case "IsCampaign":
      case "EtudeStatus":
        return outcome(undefined, "Story progress", "story progress");
    }
  }

  /** Has the parametrized feat with this value. */
  private heldWith(id: string, value: string | null | undefined): Outcome {
    const held = this.held(id);
    const message = `${this.name(id)}${value ? ` (${value})` : ""}`;
    if (held.length === 0) return outcome(false, message);
    if (value && held.some((f) => f.parameter === value))
      return outcome(true, message);
    return outcome(
      !value || held.some((f) => f.parameter === undefined) ? undefined : false,
      message,
    );
  }

  /** Combines prerequisites: every All, plus one Any if there are any. */
  rules(prerequisites: Prerequisite[]): Reason[] {
    const results = prerequisites.map((prerequisite) => ({
      prerequisite,
      ...this.prerequisite(prerequisite),
    }));
    // Only on classes, always as "already has a level in it": read as an
    // override that lets a character continue whatever else has changed.
    const forced = results.filter((r) => r.prerequisite.group === "ForcedTrue");
    if (forced.some((r) => r.verdict === "allowed")) return [];

    const any = results.filter((r) => r.prerequisite.group === "Any");
    const reasons = results
      .filter(
        (r) => r.prerequisite.group === "All" || r.prerequisite.group === null,
      )
      .map((r) => ({
        verdict: r.verdict,
        message: r.message,
        prerequisites: [r.prerequisite],
      }));
    if (any.length > 0)
      reasons.push({
        verdict: anyOf(any.map((r) => r.verdict)),
        message:
          any.length === 1
            ? any[0]!.message
            : `One of: ${any.map((r) => r.message).join("; ")}`,
        prerequisites: any.map((r) => r.prerequisite),
      });
    const open = reasons.filter((r): r is Reason => r.verdict !== "allowed");
    // An override we cannot settle might still lift a refusal.
    return forced.some((r) => r.verdict === "depends")
      ? open.map((r) => ({ ...r, verdict: "depends" }))
      : open;
  }

  /** The feat's own rules, as far as the selection does not skip them. */
  feat(feat: Feature, selection?: Feature["selection"]): Reason[] {
    const ignored = selection?.ignorePrerequisites ?? false;
    const prerequisites = !ignored
      ? feat.prerequisites
      : selection?.exceptWhiteListed
        ? feat.prerequisites.filter((p) => p.whiteListed)
        : [];
    const reasons = this.rules(prerequisites);
    // Whether a skipping selection also skips the rules on the chosen weapon is
    // not known, so there a failure is only a "depends".
    for (const r of this.parameterRules(feat))
      reasons.push(
        ignored
          ? {
              ...r,
              verdict: "depends",
              message: `${r.message} (this list may skip that)`,
            }
          : r,
      );
    return reasons;
  }

  private parameterRules(feat: Feature): Reason[] {
    const rules = feat.parametrized;
    if (!rules) return [];
    const weapon = rules.parameterType === "WeaponCategory";
    const { parameter } = this;
    const results: Outcome[] = [];
    if (parameter === undefined)
      results.push(
        outcome(
          undefined,
          `Choice of ${rules.parameterType}`,
          "not chosen yet",
        ),
      );
    if (rules.prerequisite && !rules.ignoreParameterFeaturePrerequisites) {
      const other = this.data.features.get(rules.prerequisite)?.parametrized;
      results.push(
        this.heldWith(
          rules.prerequisite,
          // A spell cannot be compared with the school it needs.
          other?.parameterType === rules.parameterType ? parameter : undefined,
        ),
      );
    }
    if (weapon && parameter !== undefined) {
      if (rules.requireProficiency)
        results.push(
          outcome(
            this.character.weaponProficiencies?.includes(parameter),
            `Proficient with ${parameter}`,
          ),
        );
      if (rules.weaponSubCategory !== "None")
        results.push(
          outcome(
            undefined,
            `${parameter} is of type ${rules.weaponSubCategory}`,
            "check the weapon's type",
          ),
        );
    }
    return results.flatMap(({ verdict, message }) =>
      verdict === "allowed" ? [] : { verdict, message, prerequisites: [] },
    );
  }

  /** Already taken, or only to be taken again. */
  repeat(feat: Feature, mode: string): Outcome[] {
    const name = this.name(feat.id);
    if (feat.parametrized) {
      const held = this.held(feat.id).some(
        (f) => this.parameter !== undefined && f.parameter === this.parameter,
      );
      return [outcome(!held, `Already has ${name} (${this.parameter})`)];
    }
    // Read from the names of the modes and of the selections that use them.
    if (mode === "OnlyNew")
      return [outcome(!this.has(feat.id), `Already has ${name}`)];
    const results: Outcome[] = [];
    if (mode === "OnlyRankUp")
      results.push(outcome(this.has(feat.id), `Must already have ${name}`));
    // Selections are taken again and again, whatever their ranks say.
    if (!feat.selection)
      results.push(
        outcome(
          this.rank(feat.id) < feat.ranks,
          feat.ranks === 1
            ? `Already has ${name}`
            : `Already has ${name} ${feat.ranks} times`,
        ),
      );
    return results;
  }
}

/**
 * Whether the feat can be taken through the selection. Does not check that the
 * character has such a slot free. For a feat inside a nested selection, ask
 * about the nested selection first, then about the feat through it.
 */
export function canTake(
  data: GameData,
  character: Character,
  featId: string,
  selectionId: string,
  parameter?: string,
): Answer {
  const feat = data.features.get(featId);
  const holder = data.features.get(selectionId);
  if (!feat) throw new Error(`No feature ${featId}`);
  if (!holder?.selection) throw new Error(`No selection ${selectionId}`);
  const { selection } = holder;
  const evaluator = new Evaluator(data, character, parameter);
  const plain = (o: Outcome): Reason[] =>
    o.verdict === "allowed"
      ? []
      : [{ verdict: o.verdict, message: o.message, prerequisites: [] }];

  const reasons = [
    ...plain(
      outcome(
        selection.features.includes(featId),
        `${evaluator.name(featId)} is not offered by ${evaluator.name(selectionId)}`,
      ),
    ),
    ...evaluator.repeat(feat, selection.mode).flatMap(plain),
    // A selection's own prerequisites are never skipped by itself.
    ...evaluator.rules(holder.prerequisites),
    ...evaluator.feat(feat, selection),
  ];
  return {
    verdict: allOf(reasons.map((r) => r.verdict)),
    reasons,
    prerequisitesIgnored: selection.ignorePrerequisites,
  };
}

/**
 * Features and selections a character gets from class levels alone. What was
 * picked in a selection is not included, nor what a picked progression gives.
 */
export function grantedFeatures(
  data: GameData,
  classes: Character["classes"],
): HeldFeature[] {
  const ranks = new Map<string, number>();
  const add = (id: string): void => {
    const first = !ranks.has(id);
    ranks.set(id, (ranks.get(id) ?? 0) + 1);
    const progression = data.features.get(id)?.progression;
    if (first && progression)
      addLevels(progression.levels, progressionLevel(progression));
  };
  const addLevels = (entries: LevelEntry[], level: number): void =>
    entries
      .filter((entry) => entry.level <= level)
      .forEach((entry) => entry.features.forEach(add));
  const progressionLevel = (
    progression: NonNullable<Feature["progression"]>,
  ): number => {
    const { classes: byClass, archetypes: byArchetype } = progression;
    const everyClass = byClass.length === 0 && byArchetype.length === 0;
    return classes.reduce((sum, c) => {
      if (everyClass)
        return sum + (data.classes.get(c.id)?.isMythic ? 0 : c.level);
      const owner =
        byArchetype.find((a) => c.archetypes?.includes(a.id)) ??
        byClass.find((x) => x.id === c.id);
      return owner ? sum + c.level + owner.additionalLevel : sum;
    }, 0);
  };

  for (const { id, level, archetypes = [] } of classes) {
    const own = data.classes.get(id);
    if (!own) throw new Error(`No class ${id}`);
    const changes = archetypes.map((archetypeId) => {
      const archetype = data.archetypes.get(archetypeId);
      if (!archetype?.classes.includes(id))
        throw new Error(`No archetype ${archetypeId} on ${own.internalName}`);
      return archetype;
    });
    const progression = own.progression
      ? data.features.get(own.progression)?.progression
      : undefined;
    const removed = new Set(
      changes
        .flatMap((a) => a.removeFeatures)
        .flatMap((e) => e.features.map((f) => `${e.level}:${f}`)),
    );
    const kept = (progression?.levels ?? []).map((entry) => ({
      level: entry.level,
      features: entry.features.filter(
        (f) => !removed.has(`${entry.level}:${f}`),
      ),
    }));
    addLevels([...kept, ...changes.flatMap((a) => a.addFeatures)], level);
  }
  return [...ranks].map(([id, rank]) => ({ id, rank }));
}
