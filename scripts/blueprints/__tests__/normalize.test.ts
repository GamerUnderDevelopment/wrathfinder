// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  normalizeArchetype,
  normalizeClass,
  normalizeFeature,
  shortType,
  type Context,
  type Raw,
} from "../normalize";
import { BASIC_FEATS, buildReport, renderReport } from "../report";

const A = "a".repeat(32);
const B = "b".repeat(32);
const C = "c".repeat(32);
const ref = (id: string): string => `!bp_${id}`;
const typed = (type: string, fields: Raw = {}): Raw => ({
  $type: `${"0".repeat(32)}, ${type}`,
  ...fields,
});
const prerequisite = (type: string, fields: Raw = {}): Raw =>
  typed(type, {
    name: "$x",
    m_Overrides: [],
    Group: "All",
    CheckInProgression: false,
    HideInUI: false,
    ...fields,
  });

function setup(strings: Record<string, string> = {}) {
  const references: string[] = [];
  const missing: string[] = [];
  const context: Context = {
    strings,
    onReference: (_from, _field, to) => references.push(to),
    onMissingText: (_from, _field, key) => missing.push(key),
  };
  return { context, references, missing };
}
function feature(data: Raw = {}, type = "BlueprintFeature", env = setup()) {
  return normalizeFeature(
    {
      id: A,
      path: "Feats/Test.jbp",
      type,
      data: { Components: [], Groups: [], Ranks: 1, ...data },
    },
    env.context,
  );
}
const firstPrerequisite = (raw: Raw, env = setup()) =>
  feature({ Components: [raw] }, "BlueprintFeature", env).prerequisites[0];

describe("shortType", () => {
  it("should keep the name after the last comma", () => {
    expect(shortType("cb208b98, BlueprintFeature")).toBe("BlueprintFeature");
  });
});

describe("prerequisites", () => {
  it("should parse a known type and read missing booleans as false", () => {
    const env = setup();
    const raw = prerequisite("PrerequisiteClassLevel", {
      m_CharacterClass: ref(B),
      Level: 4,
    });
    expect(firstPrerequisite(raw, env)).toEqual({
      type: "PrerequisiteClassLevel",
      group: "All",
      checkInProgression: false,
      hideInUI: false,
      whiteListed: false,
      characterClass: B,
      level: 4,
      not: false,
    });
    expect(env.references).toEqual([B]);
  });

  it("should keep the whitelist mark", () => {
    const raw = prerequisite("PrerequisiteNoFeature", {
      m_Feature: ref(B),
      IsFeatureSelectionWhiteList: true,
    });
    expect(firstPrerequisite(raw)).toMatchObject({ whiteListed: true });
  });

  it.each([
    ["an unknown type", prerequisite("PrerequisiteNew"), "unknown type"],
    [
      "an unknown field",
      prerequisite("PrerequisiteFeature", { m_Feature: ref(B), Extra: 1 }),
      "unknown field Extra",
    ],
    [
      "a wrong value",
      prerequisite("PrerequisiteFeature", { m_Feature: 5 }),
      "expected a reference",
    ],
    [
      "a null where a reference is needed",
      prerequisite("PrerequisiteFeature", { m_Feature: null }),
      "expected ref",
    ],
    [
      "an unknown group",
      prerequisite("PrerequisiteFeature", { m_Feature: ref(B), Group: "Most" }),
      "unknown group",
    ],
    [
      "an unknown condition deep in a tree",
      prerequisite("PrerequisiteCondition", {
        UIText: null,
        Condition: typed("OrAndLogic", {
          Not: false,
          ConditionsChecker: {
            Operation: "Or",
            Conditions: [typed("MoonPhase")],
          },
        }),
      }),
      "unknown condition MoonPhase",
    ],
  ])("should keep %s raw instead of dropping it", (_label, raw, reason) => {
    const env = setup();
    expect(firstPrerequisite(raw, env)).toMatchObject({
      type: "Unknown",
      raw,
      reason: expect.stringContaining(reason) as string,
    });
    expect(env.references).toEqual([]);
  });

  it("should parse nested conditions", () => {
    const raw = prerequisite("PrerequisiteCondition", {
      UIText: null,
      Condition: typed("OrAndLogic", {
        Not: true,
        Comment: "note",
        ConditionsChecker: {
          Operation: "Or",
          Conditions: [
            typed("ContextConditionHasFact", { Not: false, m_Fact: ref(B) }),
          ],
        },
      }),
    });
    expect(firstPrerequisite(raw)).toMatchObject({
      type: "PrerequisiteCondition",
      condition: {
        type: "Group",
        not: true,
        operation: "Or",
        conditions: [{ type: "ContextConditionHasFact", not: false, fact: B }],
      },
    });
  });

  it("should accept the one type that has no group", () => {
    const raw = typed("PrerequisiteConditionForWeaponCategory", {
      m_WeaponCategories: ["Bite"],
      m_Condition: typed("ContextConditionIsMainCharacter"),
    });
    expect(firstPrerequisite(raw)).toMatchObject({
      type: "PrerequisiteConditionForWeaponCategory",
      group: null,
    });
  });

  it("should not let the game's own Type field replace ours", () => {
    const raw = prerequisite("PrerequisitePet", {
      Type: "AnimalCompanion",
      NoCompanion: true,
    });
    expect(firstPrerequisite(raw)).toMatchObject({
      type: "PrerequisitePet",
      ownType: "AnimalCompanion",
      noCompanion: true,
    });
  });

  it("should skip disabled components", () => {
    const raw = prerequisite("PrerequisiteFeature", {
      m_Feature: ref(B),
      m_Flags: "Disabled",
    });
    expect(firstPrerequisite(raw)).toBeUndefined();
  });
});

describe("features", () => {
  it("should use the shared text key when m_Key is empty", () => {
    const env = setup({ k: "Power Attack" });
    const name = { m_Key: "", Shared: { stringkey: "k" } };
    expect(feature({ m_DisplayName: name }, "BlueprintFeature", env).name).toBe(
      "Power Attack",
    );
  });

  it("should report a text key that has no text", () => {
    const env = setup();
    const name = { m_Key: "gone", Shared: null };
    expect(
      feature({ m_DisplayName: name }, "BlueprintFeature", env).name,
    ).toBeNull();
    expect(env.missing).toEqual(["gone"]);
  });

  it("should extract both prerequisite exceptions", () => {
    const result = feature({
      Components: [
        typed("ClassLevelsForPrerequisites", {
          m_ActualClass: ref(A),
          m_FakeClass: ref(B),
          m_ForSelection: ref(C),
          Modifier: 0.5,
          Summand: -3,
        }),
        typed("ReplaceStatForPrerequisites", {
          OldStat: "BaseAttackBonus",
          Policy: "ClassLevel",
          NewStat: "Unknown",
          m_CharacterClass: ref(A),
          SpecificNumber: 0,
        }),
      ],
    });
    expect(result.classLevelRules).toEqual([
      {
        actualClass: A,
        fakeClass: B,
        forSelection: C,
        modifier: 0.5,
        summand: -3,
      },
    ]);
    expect(result.statRules).toEqual([
      {
        oldStat: "BaseAttackBonus",
        policy: "ClassLevel",
        newStat: "Unknown",
        characterClass: A,
        specificNumber: 0,
      },
    ]);
    expect(result.prerequisites).toEqual([]);
  });

  it("should take a selection's options from m_AllFeatures", () => {
    const result = feature(
      {
        m_AllFeatures: [ref(B)],
        m_Features: [ref(C)],
        IgnorePrerequisites: true,
        Mode: "Default",
        Group: "None",
        Group2: "None",
      },
      "BlueprintFeatureSelection",
    );
    expect(result.selection).toMatchObject({
      features: [B],
      ignorePrerequisites: true,
      exceptWhiteListed: false,
    });
  });

  it("should stop on a malformed field we rely on", () => {
    expect(() => feature({ Ranks: "one" })).toThrow("Feats/Test.jbp: Ranks");
  });
});

describe("archetypes", () => {
  it("should find the parent class through the class's archetype list", () => {
    const { context } = setup();
    const parent = normalizeClass(
      {
        id: B,
        path: "Classes/P.jbp",
        type: "BlueprintCharacterClass",
        data: {
          m_Archetypes: [ref(A)],
          m_Progression: null,
          m_BaseAttackBonus: null,
        },
      },
      context,
    );
    const archetype = normalizeArchetype(
      {
        id: A,
        path: "Classes/T.jbp",
        type: "BlueprintArchetype",
        data: {
          AddFeatures: [{ Level: 2, m_Features: [ref(C)] }],
          RemoveFeatures: [],
          m_BaseAttackBonus: null,
        },
      },
      [parent],
      context,
    );
    expect(archetype).toMatchObject({
      classes: [B],
      addFeatures: [{ level: 2, features: [C] }],
      removeFeatures: [],
      baseAttackBonus: null,
    });
  });
});

describe("report", () => {
  it("should count ordinary feats with unknown prerequisites, even through a cycle", () => {
    const { context } = setup();
    const make = (id: string, data: Raw, type = "BlueprintFeature") =>
      normalizeFeature(
        {
          id,
          path: `${id}.jbp`,
          type,
          data: { Components: [], Groups: [], Ranks: 1, ...data },
        },
        context,
      );
    const selection = (id: string, options: string[]) =>
      make(
        id,
        {
          m_AllFeatures: options.map(ref),
          Mode: "Default",
          Group: "None",
          Group2: "None",
        },
        "BlueprintFeatureSelection",
      );
    const report = buildReport({
      gameVersion: "test",
      blueprintCount: 4,
      features: [
        selection(BASIC_FEATS, [A, B]),
        make(A, {}),
        selection(B, [C, B]),
        make(C, { Components: [prerequisite("PrerequisiteNew")] }),
      ],
      classes: [],
      archetypes: [],
      problems: {
        brokenReferences: [{ from: A, field: "f", to: C, why: "missing" }],
        missingTexts: [],
      },
    });
    expect(report.ordinaryFeats).toMatchObject({
      total: 2,
      understood: 2,
      withNested: { total: 3, understood: 2 },
    });
    expect(report.unknownPrerequisites).toHaveLength(1);
    expect(renderReport(report)).toContain("PrerequisiteNew, unknown type");
  });
});
