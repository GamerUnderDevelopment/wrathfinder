/**
 * The fields of every prerequisite and condition type we understand.
 * This table drives both the parser and the output types. A type, field or value
 * that does not fit it is kept raw and reported, never dropped.
 */

interface Kinds {
  ref: string;
  refOrNull: string | null;
  refs: string[];
  int: number;
  number: number;
  /** Older files leave booleans out; missing is read as false. */
  bool: boolean;
  string: string;
  stringOrNull: string | null;
  strings: string[];
  /** Comma-separated names, such as "LawfulGood, Evil". */
  flags: string[];
  /** Localized text, or null. */
  text: string | null;
  /** A wrapped constant, or null when the check is off. */
  constantOrNull: number | null;
  /** A ContextValue holding a plain number. */
  simpleValue: number;
  /** Which unit is meant: PlayerCharacter or ContextTargetUnit. */
  unit: string;
  condition: Condition;
  conditions: Condition[];
}
export type Kind = keyof Kinds;
export type Spec = Record<string, Kind>;

export const PREREQUISITES = {
  PrerequisiteFeature: { m_Feature: "ref" },
  PrerequisiteNoFeature: { m_Feature: "ref" },
  PrerequisiteFeaturesFromList: {
    m_Features: "refs",
    Amount: "int",
    m_RestrictIfNot: "bool",
  },
  PrerequisitePlayerHasFeature: { m_Feature: "ref" },
  PrerequisiteParametrizedFeature: {
    m_Feature: "ref",
    ParameterType: "string",
    m_Spell: "refOrNull",
    WeaponCategory: "string",
    SpellSchool: "string",
  },
  PrerequisiteParametrizedWeaponSubcategory: {
    m_Feature: "ref",
    SubCategory: "string",
  },
  PrerequisiteSelectionPossible: { m_ThisFeature: "ref" },
  PrerequisiteStatValue: { Stat: "string", Value: "int" },
  PrerequisiteFullStatValue: { Stat: "string", Value: "int" },
  PrerequisiteCharacterLevel: { Level: "int" },
  PrerequisiteMythicLevel: { Level: "int" },
  PrerequisiteClassLevel: {
    m_CharacterClass: "ref",
    Level: "int",
    Not: "bool",
  },
  PrerequisiteNoClassLevel: { m_CharacterClass: "ref" },
  PrerequisiteArchetypeLevel: {
    m_CharacterClass: "ref",
    m_Archetype: "ref",
    Level: "int",
  },
  PrerequisiteNoArchetype: { m_CharacterClass: "ref", m_Archetype: "ref" },
  PrerequisiteClassSpellLevel: {
    m_CharacterClass: "ref",
    RequiredSpellLevel: "int",
  },
  PrerequisiteCasterType: { IsArcane: "bool" },
  PrerequisiteCasterTypeSpellLevel: {
    IsArcane: "bool",
    OnlySpontaneous: "bool",
    RequiredSpellLevel: "int",
  },
  PrerequisiteAnySpellsInSpellbook: {
    m_SpellSpecializationFeat: "ref",
    m_ShouldHaveSpellText: "text",
  },
  PrerequisiteProficiency: {
    ArmorProficiencies: "strings",
    WeaponProficiencies: "strings",
  },
  PrerequisiteNotProficient: {
    ArmorProficiencies: "strings",
    WeaponProficiencies: "strings",
  },
  PrerequisiteAlignment: {
    Alignment: "flags",
    ArchetypeAlignment: "bool",
    // The game's own spelling.
    IngorePrerequisiteCheck: "bool",
  },
  PrerequisiteIsPet: { Not: "bool" },
  PrerequisitePet: { Type: "string", NoCompanion: "bool" },
  PrerequisiteMainCharacter: { Companion: "bool" },
  PrerequisiteEtude: { Etude: "ref", UIText: "text", NotPlaying: "bool" },
  PrerequisiteCondition: { Condition: "condition", UIText: "text" },
  PrerequisiteConditionForWeaponCategory: {
    m_WeaponCategories: "strings",
    m_Condition: "condition",
  },
} as const satisfies Record<string, Spec>;

export const CONDITIONS = {
  ContextConditionHasFact: { Not: "bool", m_Fact: "ref" },
  HasFact: { Not: "bool", Unit: "unit", m_Fact: "ref" },
  ContextConditionCharacterClass: {
    Not: "bool",
    CheckCaster: "bool",
    m_Class: "ref",
    MinLevel: "int",
  },
  UnitClass: {
    Not: "bool",
    Unit: "unit",
    m_Class: "ref",
    LimitMinLevel: "bool",
    MinLevel: "constantOrNull",
    LimitMaxLevel: "bool",
    MaxLevel: "constantOrNull",
  },
  IsUnitMythicLevel: {
    Not: "bool",
    Unit: "unit",
    CheckMinLevel: "bool",
    MinLevel: "constantOrNull",
    CheckMaxLevel: "bool",
    MaxLevel: "constantOrNull",
  },
  ContextConditionBuffRank: {
    Not: "bool",
    UseFactInsteadBuff: "bool",
    Fact: "refOrNull",
    Buff: "refOrNull",
    RankValue: "simpleValue",
  },
  ContextConditionIsWeaponEquipped: {
    Not: "bool",
    JustCheckEmptyHand: "bool",
    BothHandsAreEmpty: "bool",
    CheckWeaponRangeType: "bool",
    CheckWeaponCategory: "bool",
    CheckSlot: "bool",
    Slot: "stringOrNull",
    RangeType: "string",
    Category: "string",
    CheckOnCaster: "bool",
  },
  ContextConditionIsMainCharacter: { Not: "bool" },
  CompanionInParty: {
    Not: "bool",
    m_companion: "ref",
    MatchWhenActive: "bool",
    MatchWhenDetached: "bool",
    MatchWhenRemote: "bool",
    MatchWhenDead: "bool",
    MatchWhenEx: "bool",
  },
  IsCampaign: { Not: "bool", m_BlueprintCampaign: "ref" },
  EtudeStatus: {
    Not: "bool",
    m_Etude: "ref",
    NotStarted: "bool",
    Started: "bool",
    Playing: "bool",
    CompletionInProgress: "bool",
    Completed: "bool",
  },
} as const satisfies Record<string, Spec>;

export const CLASS_LEVEL_RULE = {
  m_ActualClass: "ref",
  m_FakeClass: "ref",
  Modifier: "number",
  Summand: "int",
  // Extracted, but it does not restrict the rule in the game: see the handoff.
  m_ForSelection: "refOrNull",
} as const satisfies Spec;

export const STAT_RULE = {
  OldStat: "string",
  Policy: "string",
  NewStat: "string",
  m_CharacterClass: "refOrNull",
  SpecificNumber: "int",
} as const satisfies Spec;

/** Must match outputKey in normalize.ts. */
type OutputKey<K> = K extends "Type"
  ? "ownType"
  : K extends `m_${infer Rest}`
    ? Uncapitalize<Rest>
    : K extends string
      ? Uncapitalize<K>
      : never;
export type Fields<S extends Spec> = {
  [K in keyof S as OutputKey<K>]: Kinds[S[K]];
};
type OneOf<T extends Record<string, Spec>> = {
  [K in keyof T]: { type: K } & Fields<T[K]>;
}[keyof T];

export type Condition =
  | {
      type: "Group";
      not: boolean;
      operation: "And" | "Or";
      conditions: Condition[];
    }
  | OneOf<typeof CONDITIONS>;

export interface PrerequisiteBase {
  /** Null only for PrerequisiteConditionForWeaponCategory, which has no group. */
  group: "All" | "Any" | "ForcedTrue" | null;
  checkInProgression: boolean;
  hideInUI: boolean;
  /** Still applies in a selection with exceptWhiteListed. */
  whiteListed: boolean;
}
export interface UnknownPrerequisite {
  type: "Unknown";
  rawType: string;
  reason: string;
  raw: unknown;
}
export type Prerequisite = PrerequisiteBase &
  (OneOf<typeof PREREQUISITES> | UnknownPrerequisite);
export type ClassLevelRule = Fields<typeof CLASS_LEVEL_RULE>;
export type StatRule = Fields<typeof STAT_RULE>;
