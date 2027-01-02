import {
  CLASS_LEVEL_RULE,
  CONDITIONS,
  PREREQUISITES,
  STAT_RULE,
  type ClassLevelRule,
  type Condition,
  type Fields,
  type Kind,
  type Prerequisite,
  type PrerequisiteBase,
  type Spec,
  type StatRule,
} from "./specs.ts";

export type Raw = Record<string, unknown>;

export interface RawBlueprint {
  id: string;
  path: string;
  type: string;
  data: Raw;
}

/** What normalizing needs from outside, and where it reports what it finds. */
export interface Context {
  strings: Record<string, string>;
  onReference: (fromId: string, field: string, toId: string) => void;
  onMissingText: (fromId: string, field: string, key: string) => void;
}

interface Base {
  id: string;
  internalName: string;
  path: string;
  name: string | null;
  description: string | null;
  prerequisites: Prerequisite[];
}
export interface LevelEntry {
  level: number;
  features: string[];
}
export interface Feature extends Base {
  type: string;
  groups: string[];
  ranks: number;
  isClassFeature: boolean;
  classLevelRules: ClassLevelRule[];
  statRules: StatRule[];
  parametrized?: {
    parameterType: string;
    /** The character must hold this feature with the same parameter. */
    prerequisite: string | null;
    weaponSubCategory: string;
    requireProficiency: boolean;
    ignoreParameterFeaturePrerequisites: boolean;
  };
  selection?: {
    features: string[];
    ignorePrerequisites: boolean;
    exceptWhiteListed: boolean;
    mode: string;
    group: string;
    group2: string;
    obligatory: boolean;
  };
  progression?: {
    levels: LevelEntry[];
    classes: { id: string; additionalLevel: number }[];
    archetypes: { id: string; additionalLevel: number }[];
  };
}
export interface CharacterClass extends Base {
  progression: string | null;
  archetypes: string[];
  baseAttackBonus: string | null;
  prestigeClass: boolean;
  isMythic: boolean;
}
export interface Archetype extends Base {
  /** Found through the classes' archetype lists. Usually one; can be none or two. */
  classes: string[];
  addFeatures: LevelEntry[];
  removeFeatures: LevelEntry[];
  /** Null means the class's own is kept. */
  baseAttackBonus: string | null;
}

export const FEATURE_TYPES: readonly string[] = [
  "BlueprintFeature",
  "BlueprintParametrizedFeature",
  "BlueprintFeatureSelection",
  "BlueprintProgression",
  // Offered by selections, so left out they would look like broken references.
  "BlueprintFeatureReplaceSpellbook",
  "BlueprintFeatureSelectMythicSpellbook",
];

class Unexpected extends Error {}

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** "<type guid>, <ShortName>" to "ShortName". */
export function shortType(value: unknown): string {
  const type = isRaw(value) ? value.$type : value;
  return typeof type === "string"
    ? type.slice(type.lastIndexOf(",") + 1).trim()
    : "(none)";
}

const outputKey = (key: string): string => {
  // Ours already means the prerequisite's type.
  if (key === "Type") return "ownType";
  const name = key.replace(/^m_/, "");
  return name.charAt(0).toLowerCase() + name.slice(1);
};

const COMPONENT_KEYS = new Set([
  "$type",
  "name",
  "m_Flags",
  "PrototypeLink",
  "m_Overrides",
]);
const PREREQUISITE_KEYS = new Set([
  "Group",
  "CheckInProgression",
  "HideInUI",
  "IsFeatureSelectionWhiteList",
]);
const NO_KEYS = new Set<string>();

/** Reads values out of one blueprint, reporting its references and missing texts. */
class Reader {
  private readonly fromId: string;
  private readonly context: Context;

  constructor(fromId: string, context: Context) {
    this.fromId = fromId;
    this.context = context;
  }

  /** References are reported by commit(), so a component we reject reports none. */
  private pending: (() => void)[] = [];

  commit(): void {
    this.pending.forEach((report) => report());
    this.pending = [];
  }

  discard(): void {
    this.pending = [];
  }

  value(kind: Kind, field: string, value: unknown): unknown {
    const fail = (): never => {
      throw new Unexpected(
        `${field}: expected ${kind}, got ${JSON.stringify(value)?.slice(0, 80) ?? "nothing"}`,
      );
    };
    switch (kind) {
      case "ref":
        return this.ref(field, value) ?? fail();
      case "refOrNull":
        return value === undefined ? null : this.ref(field, value);
      case "refs":
        return Array.isArray(value)
          ? value.map((item) => this.ref(field, item) ?? fail())
          : fail();
      case "int":
        return Number.isInteger(value) ? value : fail();
      case "number":
        return typeof value === "number" ? value : fail();
      case "bool":
        return value === undefined
          ? false
          : typeof value === "boolean"
            ? value
            : fail();
      case "stringOrNull":
        return value === undefined || value === null
          ? null
          : typeof value === "string"
            ? value
            : fail();
      case "string":
        return typeof value === "string" ? value : fail();
      case "strings":
        return Array.isArray(value) &&
          value.every((item) => typeof item === "string")
          ? value
          : fail();
      case "flags":
        return typeof value === "string" ? value.split(", ") : fail();
      case "text":
        return this.text(field, value);
      case "constantOrNull":
        if (value === null) return null;
        return isRaw(value) &&
          shortType(value) === "IntConstant" &&
          typeof value.Value === "number"
          ? value.Value
          : fail();
      case "simpleValue":
        return isRaw(value) &&
          value.ValueType === "Simple" &&
          typeof value.Value === "number"
          ? value.Value
          : fail();
      case "unit":
        return isRaw(value) &&
          ["PlayerCharacter", "ContextTargetUnit"].includes(shortType(value))
          ? shortType(value)
          : fail();
      case "condition":
        return this.condition(value);
      case "conditions":
        return Array.isArray(value)
          ? value.map((item) => this.condition(item))
          : fail();
    }
  }

  fields<S extends Spec>(
    spec: S,
    raw: Raw,
    shared: ReadonlySet<string> = NO_KEYS,
  ): Fields<S> {
    const extra = Object.keys(raw).filter(
      (key) => !(key in spec) && !COMPONENT_KEYS.has(key) && !shared.has(key),
    );
    if (extra.length > 0)
      throw new Unexpected(`unknown field ${extra.join(", ")}`);
    return Object.fromEntries(
      Object.entries(spec).map(([key, kind]) => [
        outputKey(key),
        this.value(kind, key, raw[key]),
      ]),
    ) as Fields<S>;
  }

  /** A "!bp_<guid>" reference, or null. */
  ref(field: string, value: unknown): string | null {
    if (value === null || value === "" || value === "!bp_") return null;
    const id =
      typeof value === "string"
        ? /^!bp_([0-9a-f]{32})$/.exec(value)?.[1]
        : undefined;
    if (id === undefined)
      throw new Unexpected(
        `${field}: expected a reference, got ${JSON.stringify(value)}`,
      );
    this.pending.push(() => this.context.onReference(this.fromId, field, id));
    return id;
  }

  text(field: string, value: unknown): string | null {
    if (!isRaw(value)) return null;
    const shared = isRaw(value.Shared) ? value.Shared.stringkey : null;
    // An empty m_Key falls through to the shared key.
    const key = [value.m_Key, shared].find(
      (item): item is string => typeof item === "string" && item !== "",
    );
    if (key === undefined) return null;
    const text = this.context.strings[key];
    if (text === undefined) {
      this.pending.push(() =>
        this.context.onMissingText(this.fromId, field, key),
      );
      return null;
    }
    return text;
  }

  condition(raw: unknown): Condition {
    if (!isRaw(raw)) throw new Unexpected("condition is not an object");
    const type = shortType(raw);
    if (type === "OrAndLogic") {
      const not = this.value("bool", "Not", raw.Not) as boolean;
      const conditionsChecker = raw.ConditionsChecker;
      const operation = isRaw(conditionsChecker)
        ? conditionsChecker.Operation
        : undefined;
      if (
        !isRaw(conditionsChecker) ||
        (operation !== "And" && operation !== "Or")
      )
        throw new Unexpected("OrAndLogic without And/Or");
      const conditions = this.value(
        "conditions",
        "Conditions",
        conditionsChecker.Conditions,
      ) as Condition[];
      return { type: "Group", not, operation, conditions };
    }
    if (!Object.hasOwn(CONDITIONS, type))
      throw new Unexpected(`unknown condition ${type}`);
    const spec: Spec = CONDITIONS[type as keyof typeof CONDITIONS];
    return { type, ...this.fields(spec, raw) } as Condition;
  }
}

function normalizePrerequisite(reader: Reader, raw: Raw): Prerequisite {
  const rawType = shortType(raw);
  const group = raw.Group;
  const knownGroup =
    group === "All" || group === "Any" || group === "ForcedTrue";
  const base: PrerequisiteBase = {
    group: knownGroup ? group : null,
    checkInProgression: raw.CheckInProgression === true,
    hideInUI: raw.HideInUI === true,
    whiteListed: raw.IsFeatureSelectionWhiteList === true,
  };
  try {
    if (!Object.hasOwn(PREREQUISITES, rawType))
      throw new Unexpected("unknown type");
    if (!knownGroup && rawType !== "PrerequisiteConditionForWeaponCategory")
      throw new Unexpected(`unknown group ${JSON.stringify(group)}`);
    const spec: Spec = PREREQUISITES[rawType as keyof typeof PREREQUISITES];
    const fields = reader.fields(spec, raw, PREREQUISITE_KEYS);
    reader.commit();
    return { type: rawType, ...base, ...fields } as Prerequisite;
  } catch (error) {
    if (!(error instanceof Unexpected)) throw error;
    reader.discard();
    return { type: "Unknown", rawType, reason: error.message, ...base, raw };
  }
}

function enabledComponents(data: Raw): Raw[] {
  const components = Array.isArray(data.Components) ? data.Components : [];
  return components.filter(isRaw).filter((c) => c.m_Flags !== "Disabled");
}

function levelEntries(
  reader: Reader,
  field: string,
  raw: unknown,
): LevelEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRaw).map((entry) => ({
    level: reader.value("int", `${field}.Level`, entry.Level) as number,
    features: reader.value("refs", field, entry.m_Features) as string[],
  }));
}

/** Any field we rely on that is malformed throws: the format has changed and output would be wrong. */
function withReader<T>(
  blueprint: RawBlueprint,
  context: Context,
  build: (reader: Reader) => T,
): T {
  const reader = new Reader(blueprint.id, context);
  try {
    const result = build(reader);
    reader.commit();
    return result;
  } catch (error) {
    if (!(error instanceof Unexpected)) throw error;
    throw new Error(`${blueprint.path}: ${error.message}`);
  }
}

function base(
  reader: Reader,
  { id, path, data }: RawBlueprint,
  nameField: string,
  descriptionField: string,
): Base {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return {
    id,
    internalName: file.replace(/\.jbp$/, ""),
    path,
    name: reader.text(nameField, data[nameField]),
    description: reader.text(descriptionField, data[descriptionField]),
    prerequisites: [],
  };
}

function prerequisites(reader: Reader, data: Raw): Prerequisite[] {
  reader.commit();
  return enabledComponents(data)
    .filter((c) => shortType(c).startsWith("Prerequisite"))
    .map((c) => normalizePrerequisite(reader, c));
}

export function normalizeFeature(
  blueprint: RawBlueprint,
  context: Context,
): Feature {
  const { data, type } = blueprint;
  return withReader(blueprint, context, (reader) => {
    const bool = (key: string): boolean =>
      reader.value("bool", key, data[key]) as boolean;
    const string = (key: string): string =>
      reader.value("string", key, data[key]) as string;
    const rules = <S extends Spec>(name: string, spec: S): Fields<S>[] =>
      enabledComponents(data)
        .filter((c) => shortType(c) === name)
        .map((c) => reader.fields(spec, c));
    const owners = (listKey: string, refKey: string) =>
      (Array.isArray(data[listKey]) ? data[listKey] : [])
        .filter(isRaw)
        .map((item) => ({
          id: reader.value("ref", listKey, item[refKey]) as string,
          additionalLevel: reader.value(
            "int",
            "AdditionalLevel",
            item.AdditionalLevel,
          ) as number,
        }));

    const feature: Feature = {
      ...base(reader, blueprint, "m_DisplayName", "m_Description"),
      prerequisites: prerequisites(reader, data),
      type,
      groups: reader.value("strings", "Groups", data.Groups) as string[],
      ranks: reader.value("int", "Ranks", data.Ranks) as number,
      isClassFeature: bool("IsClassFeature"),
      classLevelRules: rules("ClassLevelsForPrerequisites", CLASS_LEVEL_RULE),
      statRules: rules("ReplaceStatForPrerequisites", STAT_RULE),
    };
    if (type === "BlueprintParametrizedFeature")
      feature.parametrized = {
        parameterType: string("ParameterType"),
        prerequisite: reader.ref("m_Prerequisite", data.m_Prerequisite),
        weaponSubCategory: string("WeaponSubCategory"),
        requireProficiency: bool("RequireProficiency"),
        ignoreParameterFeaturePrerequisites: bool(
          "IgnoreParameterFeaturePrerequisites",
        ),
      };
    if (type === "BlueprintFeatureSelection")
      feature.selection = {
        features: reader.value(
          "refs",
          "m_AllFeatures",
          data.m_AllFeatures,
        ) as string[],
        ignorePrerequisites: bool("IgnorePrerequisites"),
        exceptWhiteListed: bool("ExceptWhiteListed"),
        mode: string("Mode"),
        group: string("Group"),
        group2: string("Group2"),
        obligatory: bool("Obligatory"),
      };
    if (type === "BlueprintProgression")
      feature.progression = {
        levels: levelEntries(reader, "LevelEntries", data.LevelEntries),
        classes: owners("m_Classes", "m_Class"),
        archetypes: owners("m_Archetypes", "m_Archetype"),
      };
    return feature;
  });
}

export function normalizeClass(
  blueprint: RawBlueprint,
  context: Context,
): CharacterClass {
  const { data } = blueprint;
  return withReader(blueprint, context, (reader) => ({
    ...base(reader, blueprint, "LocalizedName", "LocalizedDescription"),
    prerequisites: prerequisites(reader, data),
    progression: reader.ref("m_Progression", data.m_Progression),
    archetypes: reader.value(
      "refs",
      "m_Archetypes",
      data.m_Archetypes,
    ) as string[],
    baseAttackBonus: reader.ref("m_BaseAttackBonus", data.m_BaseAttackBonus),
    prestigeClass: reader.value(
      "bool",
      "PrestigeClass",
      data.PrestigeClass,
    ) as boolean,
    isMythic: reader.value("bool", "IsMythic", data.IsMythic) as boolean,
  }));
}

export function normalizeArchetype(
  blueprint: RawBlueprint,
  classes: readonly CharacterClass[],
  context: Context,
): Archetype {
  const { data, id } = blueprint;
  return withReader(blueprint, context, (reader) => ({
    ...base(reader, blueprint, "LocalizedName", "LocalizedDescription"),
    prerequisites: prerequisites(reader, data),
    classes: classes.filter((c) => c.archetypes.includes(id)).map((c) => c.id),
    addFeatures: levelEntries(reader, "AddFeatures", data.AddFeatures),
    removeFeatures: levelEntries(reader, "RemoveFeatures", data.RemoveFeatures),
    baseAttackBonus: reader.ref("m_BaseAttackBonus", data.m_BaseAttackBonus),
  }));
}
