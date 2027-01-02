import {
  canTake,
  grantedFeatures,
  type Answer,
  type Character,
  type GameData,
} from "../evaluate.ts";

/** Every blueprint the cases need. The fixture holds these and nothing else. */
export const ID = {
  // Selections
  ordinary: "247a4068296e8be42890143f451b4b45",
  rangerTwoWeapon2: "019e68517c95c5447bff125b8a91c73f",
  rangerTwoWeapon6: "59d5445392ac62245a5ece9b01c05ee8",
  monkBonus6: "b993f42cb119b4f40ac423ae76394374",
  magusBonus: "66befe7b24c42dd458952e3c47c93563",
  warpriestBonus: "303fd456ddb14437946e344bad9a893b",
  eldritchKnightBonus: "da03141df23f3fe45b0c7c323a8e5a0e",
  extraDomain: "213a8480d22206b45acbfa0619ca5aaf",
  domains: "48525e5da45c9c243a343fc6545dbdb9",
  // Feats and domains
  powerAttack: "9972f33f977fc724c838e59641b2fca5",
  twoWeapon: "ac8aaf29054f5b74eb18f2af950e752d",
  improvedTwoWeapon: "9af88f3ed8a017b45a6837eab7437629",
  improvedTrip: "0f15c6f70d8fb2b49aa6cc24239cc5fa",
  weaponFocus: "1e1f627d26ad36f43bbd26cc2bf8ac7e",
  weaponSpecialization: "31470b17e8446ae4ea0dacd6c5817d86",
  criticalFocus: "8ac59959b1b23c347a0361dc97cc786d",
  blindingCritical: "787e56055e3ef864d9c78a3ec21e56be",
  sickeningCritical: "4c7205d859a1e114895e798af383d76a",
  criticalMastery: "fc85925cd241dd0408ab2f4cb171b7e3",
  airDomain: "750bfcd133cd52f42acbd4f7bc9cc365",
  airDomainSecondary: "d7169e8978d9e9d418398eab946c49e5",
  // "Counts as Fighter"
  magusTraining: "2b636b9e8dd7df94cbd372c52237eebf",
  swordSaintTraining: "9ab2ec65977cc524a99600babc7fe3b6",
  eldritchScionTraining: "eadc14e84c7e3c34684252b5c6459a45",
  warpriestTraining: "2e134d80fef14a44aae9c087215c15af",
  diverseTraining: "983e8ad193160b44da80b38af4927e75",
  // Classes and archetypes
  fighter: "48ac8db94d5de7645906c7d0ad3bcfbd",
  ranger: "cda0615668a6df14eb36ba19ee881af6",
  monk: "e8f21e5b58e0569468e420ebea456124",
  magus: "45a4607686d96a1498891b3286121780",
  warpriest: "30b5e47d47a0e37438cc5a80c96cfb99",
  eldritchKnight: "de52b73972f0ed74c87f8f6a8e20b542",
  wizard: "ba34257984f4c41408ce1dc2004e342e",
  cleric: "67819271767a9dd4fbfd4ae700befea0",
  swordSaint: "7d6678f2160018049814838af2ab4236",
  eldritchScion: "d078b2ef073f2814c9e338a789d97b73",
} as const;
export type Name = keyof typeof ID;

export interface Build {
  classes: [Name, number, Name?][];
  stats?: Record<string, number>;
  /** Beyond what the classes give. */
  has?: (Name | [Name, string])[];
}

/** Asks about a build, with its class features worked out from the data. */
export function ask(
  data: GameData,
  { classes, stats = {}, has = [] }: Build,
  feat: Name,
  slot: Name,
  weapon?: string,
): Answer {
  const levels: Character["classes"] = classes.map(
    ([name, level, archetype]) => ({
      id: ID[name],
      level,
      archetypes: archetype ? [ID[archetype]] : [],
    }),
  );
  return canTake(
    data,
    {
      classes: levels,
      stats,
      features: [
        ...grantedFeatures(data, levels),
        ...has.map((x) =>
          typeof x === "string"
            ? { id: ID[x] }
            : { id: ID[x[0]], parameter: x[1] },
        ),
      ],
      weaponProficiencies: ["Longsword", "Rapier"],
    },
    ID[feat],
    ID[slot],
    weapon,
  );
}
