import { eq } from "drizzle-orm";
import { db } from "~/server/db";
import { characters } from "./schema";

export const characterRepository = {
  create: async ({
    name,
    ownerUserId = null,
  }: {
    name: string;
    ownerUserId?: string | null;
  }) => {
    const [character] = await db
      .insert(characters)
      .values({ name, ownerUserId })
      .returning();

    if (!character) {
      throw new Error("Failed to create character");
    }

    return character;
  },

  findByUuid: async (characterUuid: string) => {
    const [character] = await db
      .select()
      .from(characters)
      .where(eq(characters.characterUuid, characterUuid));

    return character ?? null;
  },

  rename: async (characterUuid: string, name: string) => {
    await db
      .update(characters)
      .set({ name })
      .where(eq(characters.characterUuid, characterUuid));
  },
};
