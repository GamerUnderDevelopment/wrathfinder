// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  canTake,
  grantedFeatures,
  type Character,
  type GameData,
} from "../evaluate.ts";
import type { Archetype, CharacterClass, Feature } from "../normalize.ts";
import type { Condition, Prerequisite } from "../specs.ts";

// Made-up data, with readable names in place of GUIDs.
const base = (id: string) => ({
  id,
  internalName: id,
  path: id,
  name: null,
  description: null,
  prerequisites: [] as Prerequisite[],
});
const feature = (id: string, extra: Partial<Feature> = {}): Feature => ({
  ...base(id),
  type: "BlueprintFeature",
  groups: [],
  ranks: 1,
  isClassFeature: false,
  classLevelRules: [],
  statRules: [],
  ...extra,
});
type Selection = NonNullable<Feature["selection"]>;
const selection = (
  id: string,
  features: string[],
  extra: Partial<Selection> = {},
  prerequisites: Prerequisite[] = [],
): Feature =>
  feature(id, {
    prerequisites,
    selection: {
      features,
      ignorePrerequisites: false,
      exceptWhiteListed: false,
      mode: "Default",
      group: "None",
      group2: "None",
      obligatory: false,
      ...extra,
    },
  });
const characterClass = (
  id: string,
  extra: Partial<CharacterClass> = {},
): CharacterClass => ({
  ...base(id),
  progression: null,
  archetypes: [],
  baseAttackBonus: null,
  prestigeClass: false,
  isMythic: false,
  ...extra,
});

const shared = {
  group: "All",
  checkInProgression: false,
  hideInUI: false,
  whiteListed: false,
} as const;
type Extra = Partial<Pick<Prerequisite, "group" | "whiteListed">>;
const needs = (id: string, extra: Extra = {}): Prerequisite => ({
  type: "PrerequisiteFeature",
  ...shared,
  ...extra,
  feature: id,
});
const without = (id: string, extra: Extra = {}): Prerequisite => ({
  type: "PrerequisiteNoFeature",
  ...shared,
  ...extra,
  feature: id,
});
const stat = (
  name: string,
  value: number,
  extra: Extra = {},
): Prerequisite => ({
  type: "PrerequisiteStatValue",
  ...shared,
  ...extra,
  stat: name,
  value,
});
const level = (id: string, value: number, extra: Extra = {}): Prerequisite => ({
  type: "PrerequisiteClassLevel",
  ...shared,
  ...extra,
  characterClass: id,
  level: value,
  not: false,
});
const condition = (value: Condition): Prerequisite => ({
  type: "PrerequisiteCondition",
  ...shared,
  condition: value,
  uIText: null,
});

const byId = <T extends { id: string }>(items: T[]) =>
  new Map(items.map((item) => [item.id, item]));
const game = (
  features: Feature[],
  classes: CharacterClass[] = [],
  archetypes: Archetype[] = [],
): GameData => ({
  features: byId(features),
  classes: byId(classes),
  archetypes: byId(archetypes),
});
const character = (extra: Partial<Character> = {}): Character => ({
  classes: [],
  stats: {},
  features: [],
  ...extra,
});
const having = (...ids: string[]) =>
  character({ features: ids.map((id) => ({ id })) });

/** The verdict on one feat with these prerequisites in an ordinary slot. */
const verdict = (
  prerequisites: Prerequisite[],
  who: Character,
  others: Feature[] = [],
  classes: CharacterClass[] = [],
) =>
  canTake(
    game(
      [
        feature("feat", { prerequisites }),
        selection("slot", ["feat"]),
        ...others,
      ],
      classes,
    ),
    who,
    "feat",
    "slot",
  ).verdict;

describe("combining prerequisites", () => {
  const rules = [
    needs("base"),
    needs("a", { group: "Any" }),
    needs("b", { group: "Any" }),
  ];
  it("needs every All plus one Any", () => {
    expect(verdict(rules, having("base", "b"))).toBe("allowed");
    expect(verdict(rules, having("base"))).toBe("refused");
    expect(verdict(rules, having("a", "b"))).toBe("refused");
  });

  it("lets ForcedTrue override the rest", () => {
    const forced = [needs("base"), level("c", 1, { group: "ForcedTrue" })];
    expect(
      verdict(forced, character({ classes: [{ id: "c", level: 1 }] })),
    ).toBe("allowed");
    expect(verdict(forced, character())).toBe("refused");
    expect(verdict(forced, having("base"))).toBe("allowed");
  });

  it("says depends only while nothing else refuses", () => {
    const equipped = condition({ type: "EtudeStatus" } as Condition);
    expect(verdict([equipped], character())).toBe("depends");
    expect(verdict([equipped, needs("base")], character())).toBe("refused");
  });

  it("keeps a negated unknown unknown", () => {
    expect(
      verdict(
        [condition({ type: "EtudeStatus", not: true } as Condition)],
        character(),
      ),
    ).toBe("depends");
  });

  it("never lets an unrecognised prerequisite through", () => {
    const unknown: Prerequisite = {
      type: "Unknown",
      ...shared,
      rawType: "PrerequisiteNew",
      reason: "unknown type",
      raw: {},
    };
    expect(verdict([unknown], character())).toBe("depends");
  });

  it("explains a refusal", () => {
    const data = game([
      feature("feat", { prerequisites: [stat("Strength", 13)] }),
      selection("slot", ["feat"]),
    ]);
    const answer = canTake(
      data,
      character({ stats: { Strength: 12 } }),
      "feat",
      "slot",
    );
    expect(answer.reasons).toEqual([
      {
        verdict: "refused",
        message: "Strength 13",
        prerequisites: [stat("Strength", 13)],
      },
    ]);
  });

  it.each([
    [0, 0, "refused"],
    [0, 1, "allowed"],
    [2, 1, "refused"],
    [2, 2, "allowed"],
  ])("with Amount %i and %i held: %s", (amount, held, expected) => {
    const list: Prerequisite = {
      type: "PrerequisiteFeaturesFromList",
      ...shared,
      features: ["a", "b", "c"],
      amount,
      restrictIfNot: false,
    };
    expect(verdict([list], having(...["a", "b"].slice(0, held)))).toBe(
      expected,
    );
  });
});

describe("the selection", () => {
  const prerequisites = [needs("base"), without("bad", { whiteListed: true })];
  const data = game([
    feature("feat", { prerequisites, ranks: 2 }),
    selection("ignores", ["feat"], { ignorePrerequisites: true }),
    selection("whitelist", ["feat"], {
      ignorePrerequisites: true,
      exceptWhiteListed: true,
    }),
    selection("gated", ["feat"], { ignorePrerequisites: true }, [
      needs("style"),
    ]),
    selection("new", ["feat"], { ignorePrerequisites: true, mode: "OnlyNew" }),
    selection("again", ["feat"], {
      ignorePrerequisites: true,
      mode: "OnlyRankUp",
    }),
    selection("empty", []),
  ]);
  const through = (id: string, who: Character) =>
    canTake(data, who, "feat", id).verdict;

  it("can skip the feat's prerequisites", () => {
    expect(through("ignores", having("bad"))).toBe("allowed");
  });
  it("still applies the whitelisted ones", () => {
    expect(through("whitelist", character())).toBe("allowed");
    expect(through("whitelist", having("bad"))).toBe("refused");
  });
  it("still applies its own prerequisites", () => {
    expect(through("gated", character())).toBe("refused");
    expect(through("gated", having("style"))).toBe("allowed");
  });
  it("respects ranks and mode", () => {
    const twice = character({ features: [{ id: "feat", rank: 2 }] });
    expect(through("ignores", having("feat"))).toBe("allowed");
    expect(through("ignores", twice)).toBe("refused");
    expect(through("new", having("feat"))).toBe("refused");
    expect(through("again", character())).toBe("refused");
    expect(through("again", having("feat"))).toBe("allowed");
  });
  it("must offer the feat", () => {
    expect(through("empty", having("base"))).toBe("refused");
  });
  it("must exist", () => {
    expect(() => through("feat", character())).toThrow("No selection feat");
  });
});

describe("counting as another class or stat", () => {
  const training = (modifier: number, summand: number) =>
    feature("training", {
      classLevelRules: [
        {
          actualClass: "magus",
          fakeClass: "fighter",
          modifier,
          summand,
          forSelection: "somewhere else",
        },
      ],
    });
  const magus = (magusLevel: number, fighterLevel = 0): Character => ({
    ...having("training"),
    classes: [
      { id: "magus", level: magusLevel },
      { id: "fighter", level: fighterLevel },
    ],
  });

  it("rounds down, adds the summand and stacks with real levels", () => {
    const check = (needed: number, who: Character, rule: Feature) =>
      verdict([level("fighter", needed)], who, [rule]);
    expect(check(6, magus(11), training(0.5, 0))).toBe("refused");
    expect(check(6, magus(12), training(0.5, 0))).toBe("allowed");
    expect(check(6, magus(10, 1), training(0.5, 0))).toBe("allowed");
    expect(check(4, magus(7), training(1, -3))).toBe("allowed");
    expect(check(2, magus(1, 2), training(1, -3))).toBe("allowed");
  });

  const attack = (
    classes: Character["classes"],
    bonus: number,
    needed: number,
  ) =>
    verdict(
      [stat("BaseAttackBonus", needed)],
      { ...having("rule"), classes, stats: { BaseAttackBonus: bonus } },
      [
        feature("rule", {
          statRules: [
            {
              oldStat: "BaseAttackBonus",
              policy: "ClassLevel",
              newStat: "Unknown",
              characterClass: "warpriest",
              specificNumber: 0,
            },
          ],
        }),
      ],
      [
        characterClass("warpriest", {
          baseAttackBonus: "4c936de4249b61e419a3fb775b9f2581",
        }),
      ],
    );
  it("uses class levels as base attack", () => {
    const warpriest = [{ id: "warpriest", level: 8 }];
    expect(attack(warpriest, 6, 8)).toBe("allowed");
    expect(attack(warpriest, 6, 9)).toBe("refused");
  });
  it("does not guess how that adds up for a multiclass character", () => {
    const mixed = [
      { id: "warpriest", level: 4 },
      { id: "fighter", level: 4 },
    ];
    expect(attack(mixed, 7, 7)).toBe("allowed");
    expect(attack(mixed, 7, 8)).toBe("depends");
    expect(attack(mixed, 7, 9)).toBe("refused");
  });

  it("lets another stat stand in", () => {
    const knight = feature("knight", {
      statRules: [
        {
          oldStat: "Intelligence",
          policy: "NewStat",
          newStat: "Constitution",
          characterClass: null,
          specificNumber: 0,
        },
      ],
    });
    const who = {
      ...having("knight"),
      stats: { Intelligence: 10, Constitution: 14 },
    };
    expect(verdict([stat("Intelligence", 13)], who, [knight])).toBe("allowed");
    expect(verdict([stat("Intelligence", 15)], who, [knight])).toBe("refused");
  });
});

describe("feats with a choice", () => {
  const choice = {
    parameterType: "WeaponCategory",
    prerequisite: null,
    weaponSubCategory: "None",
    requireProficiency: true,
    ignoreParameterFeaturePrerequisites: false,
  };
  const data = game([
    feature("focus", { parametrized: choice }),
    feature("specialization", {
      prerequisites: [needs("focus")],
      parametrized: { ...choice, prerequisite: "focus" },
    }),
    selection("slot", ["focus", "specialization"]),
    selection("ignores", ["specialization"], { ignorePrerequisites: true }),
  ]);
  const who = character({
    features: [{ id: "focus", parameter: "Longsword" }],
    weaponProficiencies: ["Longsword", "Rapier"],
  });
  const take = (id: string, weapon?: string, slot = "slot") =>
    canTake(data, who, id, slot, weapon).verdict;

  it("needs the same weapon", () => {
    expect(take("specialization", "Longsword")).toBe("allowed");
    expect(take("specialization", "Rapier")).toBe("refused");
  });
  it("can be taken once per weapon", () => {
    expect(take("focus", "Longsword")).toBe("refused");
    expect(take("focus", "Rapier")).toBe("allowed");
  });
  it("needs proficiency", () => {
    expect(take("focus", "Kama")).toBe("refused");
  });
  it("depends while no weapon is chosen", () => {
    expect(take("focus")).toBe("depends");
  });
  it("does not guess whether an ignoring list skips the weapon match", () => {
    expect(take("specialization", "Rapier", "ignores")).toBe("depends");
  });
});

describe("details left out of the character", () => {
  it("give depends, not refused", () => {
    expect(verdict([stat("Strength", 13)], character())).toBe("depends");
    const proficient: Prerequisite = {
      type: "PrerequisiteProficiency",
      ...shared,
      armorProficiencies: ["Light", "Heavy"],
      weaponProficiencies: [],
    };
    const armor = (...armorProficiencies: string[]) =>
      verdict([proficient], character({ armorProficiencies }));
    expect(verdict([proficient], character())).toBe("depends");
    expect(armor("Light", "Heavy")).toBe("allowed");
    expect(armor()).toBe("refused");
    // Whether one of several is enough is not known.
    expect(armor("Light")).toBe("depends");
  });
});

describe("grantedFeatures", () => {
  const progression = (
    id: string,
    levels: [number, string[]][],
    classes: string[],
  ): Feature =>
    feature(id, {
      progression: {
        levels: levels.map(([at, features]) => ({ level: at, features })),
        classes: classes.map((c) => ({ id: c, additionalLevel: 0 })),
        archetypes: [],
      },
    });
  const data = game(
    [
      progression(
        "main",
        [
          [1, ["a", "nested"]],
          [2, ["a"]],
          [7, ["b"]],
        ],
        ["magus"],
      ),
      progression(
        "nested",
        [
          [1, ["n1"]],
          [3, ["n3"]],
        ],
        ["magus"],
      ),
    ],
    [characterClass("magus", { progression: "main", archetypes: ["saint"] })],
    [
      {
        ...base("saint"),
        classes: ["magus"],
        addFeatures: [{ level: 7, features: ["c"] }],
        removeFeatures: [{ level: 2, features: ["a"] }],
        baseAttackBonus: null,
      },
    ],
  );
  const granted = (at: number, archetypes: string[] = []) =>
    Object.fromEntries(
      grantedFeatures(data, [{ id: "magus", level: at, archetypes }]).map(
        (f) => [f.id, f.rank],
      ),
    );

  it("follows class levels, ranks and nested progressions", () => {
    expect(granted(2)).toEqual({ a: 2, nested: 1, n1: 1 });
    expect(granted(7)).toEqual({ a: 2, nested: 1, n1: 1, n3: 1, b: 1 });
  });
  it("applies what an archetype adds and removes", () => {
    expect(granted(7, ["saint"])).toEqual({
      a: 1,
      nested: 1,
      n1: 1,
      n3: 1,
      b: 1,
      c: 1,
    });
  });
  it("rejects an archetype of another class", () => {
    expect(() => granted(1, ["other"])).toThrow("No archetype other on magus");
  });
});
