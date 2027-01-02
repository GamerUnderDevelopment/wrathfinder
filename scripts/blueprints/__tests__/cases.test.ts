// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FIXTURE,
  readExtract,
  toGameData,
  trim,
  type Extract,
} from "../fixture.ts";
import type { GameData } from "../evaluate.ts";
import { ask, type Build, type Name } from "./cases.ts";

const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as Extract;
const full = readExtract();

/** The 12 cases from the handoff, numbered as there. */
function cases(data: GameData): void {
  const verdict = (build: Build, feat: Name, slot: Name, weapon?: string) =>
    ask(data, build, feat, slot, weapon).verdict;
  const refusals = (build: Build, feat: Name, slot: Name, weapon?: string) => {
    const answer = ask(data, build, feat, slot, weapon);
    expect(answer.verdict).toBe("refused");
    return answer.reasons.map((r) => r.prerequisites.map((p) => p.type));
  };
  const specialize = (
    classes: Build["classes"],
    slot: Name = "ordinary",
    weapon = "Longsword",
  ) =>
    verdict(
      { classes, has: [["weaponFocus", "Longsword"]] },
      "weaponSpecialization",
      slot,
      weapon,
    );

  it("1: Power Attack needs Strength 13", () => {
    const strength = (value: number): Build => ({
      classes: [["fighter", 1]],
      stats: { Strength: value },
    });
    expect(verdict(strength(13), "powerAttack", "ordinary")).toBe("allowed");
    expect(refusals(strength(12), "powerAttack", "ordinary")).toEqual([
      ["PrerequisiteStatValue"],
    ]);
  });

  it("2: Improved Two-Weapon Fighting needs all three", () => {
    const build = (
      Dexterity: number,
      BaseAttackBonus: number,
      has: Name[],
    ): Build => ({
      classes: [["fighter", 6]],
      stats: { Dexterity, BaseAttackBonus },
      has,
    });
    const check = (...args: Parameters<typeof build>) =>
      verdict(build(...args), "improvedTwoWeapon", "ordinary");
    expect(check(17, 6, ["twoWeapon"])).toBe("allowed");
    expect(check(16, 6, ["twoWeapon"])).toBe("refused");
    expect(check(17, 5, ["twoWeapon"])).toBe("refused");
    expect(check(17, 6, [])).toBe("refused");
  });

  it("3: a Ranger style skips them, but the ordinary slot does not", () => {
    const build: Build = {
      classes: [["ranger", 6]],
      stats: { Dexterity: 10, BaseAttackBonus: 6 },
      has: ["rangerTwoWeapon2"],
    };
    expect(verdict(build, "improvedTwoWeapon", "rangerTwoWeapon6")).toBe(
      "allowed",
    );
    expect(verdict(build, "improvedTwoWeapon", "ordinary")).toBe("refused");
    // The style itself must have been chosen at level 2.
    expect(
      verdict({ ...build, has: [] }, "improvedTwoWeapon", "rangerTwoWeapon6"),
    ).toBe("refused");
  });

  it("4: Monk bonus feats skip prerequisites", () => {
    const build: Build = {
      classes: [["monk", 6]],
      stats: { Intelligence: 10 },
    };
    expect(verdict(build, "improvedTrip", "monkBonus6")).toBe("allowed");
    expect(verdict(build, "improvedTrip", "ordinary")).toBe("refused");
  });

  it.each(["ordinary", "magusBonus"] as const)(
    "5: half of Magus levels count as Fighter from level 10 (%s)",
    (slot) => {
      expect(specialize([["magus", 9]], slot)).toBe("refused");
      expect(specialize([["magus", 10]], slot)).toBe("allowed");
    },
  );

  it("6: Sword Saint counts levels minus 3 from level 7", () => {
    expect(specialize([["magus", 6, "swordSaint"]])).toBe("refused");
    expect(specialize([["magus", 7, "swordSaint"]])).toBe("allowed");
  });

  it("7: Eldritch Scion counts like Magus", () => {
    expect(specialize([["magus", 9, "eldritchScion"]])).toBe("refused");
    expect(specialize([["magus", 10, "eldritchScion"]])).toBe("allowed");
  });

  it("8: Warpriest levels count as Fighter in both slots (seen in game)", () => {
    expect(specialize([["warpriest", 3]])).toBe("refused");
    expect(specialize([["warpriest", 5]])).toBe("allowed");
    expect(specialize([["warpriest", 6]], "warpriestBonus")).toBe("allowed");
  });

  it("8: Warpriest levels stand in for base attack", () => {
    const build: Build = {
      classes: [["warpriest", 6]],
      stats: { Dexterity: 17, BaseAttackBonus: 4 },
      has: ["twoWeapon"],
    };
    expect(verdict(build, "improvedTwoWeapon", "warpriestBonus")).toBe(
      "allowed",
    );
    expect(
      verdict(
        { ...build, classes: [["cleric", 6]] },
        "improvedTwoWeapon",
        "ordinary",
      ),
    ).toBe("refused");
  });

  it.each(["ordinary", "eldritchKnightBonus"] as const)(
    "9: Eldritch Knight levels count as Fighter in %s (seen in game)",
    (slot) => {
      const levels = (level: number): Build["classes"] => [
        ["wizard", 6],
        ["eldritchKnight", level],
      ];
      expect(specialize(levels(3), slot)).toBe("refused");
      expect(specialize(levels(4), slot)).toBe("allowed");
    },
  );

  it("10: Weapon Specialization needs Weapon Focus in the same weapon", () => {
    expect(specialize([["fighter", 4]])).toBe("allowed");
    expect(specialize([["fighter", 4]], "ordinary", "Rapier")).toBe("refused");
  });

  it("11: Critical Mastery needs two from its list", () => {
    const build = (...critical: Name[]): Build => ({
      classes: [["fighter", 14]],
      has: ["criticalFocus", ...critical],
    });
    expect(
      refusals(build("blindingCritical"), "criticalMastery", "ordinary"),
    ).toEqual([["PrerequisiteFeaturesFromList"]]);
    expect(
      verdict(
        build("blindingCritical", "sickeningCritical"),
        "criticalMastery",
        "ordinary",
      ),
    ).toBe("allowed");
  });

  it("12: Extra Domain skips all but the whitelisted prerequisites", () => {
    const cleric = (...has: Name[]): Build => ({
      classes: [["cleric", 5]],
      has,
    });
    // The deity does not allow Air, which is the part that is skipped.
    expect(verdict(cleric(), "airDomain", "extraDomain")).toBe("allowed");
    expect(
      refusals(cleric("airDomainSecondary"), "airDomain", "extraDomain"),
    ).toEqual([["PrerequisiteNoFeature"]]);
    expect(verdict(cleric("airDomain"), "airDomain", "extraDomain")).toBe(
      "refused",
    );
    expect(
      verdict({ classes: [["fighter", 5]] }, "airDomain", "extraDomain"),
    ).toBe("refused");
  });
}

describe("handoff cases on the fixture", () => cases(toGameData(fixture)));

// Only where pnpm blueprints:extract has been run.
describe.skipIf(!full)("handoff cases on the full extraction", () => {
  const extract = full ?? fixture;
  cases(toGameData(extract));

  it("the fixture is up to date (node scripts/blueprints/fixture.ts)", () => {
    expect(trim(extract)).toEqual(fixture);
  });
});
