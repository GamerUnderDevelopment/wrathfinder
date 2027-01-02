// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "~/server/db";
import { characters } from "~/server/db/schema";
import { characterRepository } from "~/server/db/character";

// Deletes every character, so it needs its own database: see vitest.config.ts.
describe.skipIf(!process.env.TEST_DATABASE_URL)("Character", () => {
  afterEach(async () => {
    await db.delete(characters);
  });

  it("should create a character with a name", async () => {
    const character = await characterRepository.create({
      name: "Test Character",
    });
    expect(character).toHaveProperty("id");
    expect(character.name).toBe("Test Character");
  });
  it("should generate a UUID on creation", async () => {
    const character = await characterRepository.create({ name: "Aldric" });
    expect(character.characterUuid).toBeDefined();
    expect(character.characterUuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
  it("should default status to active", async () => {
    const character = await characterRepository.create({ name: "Aldric" });
    expect(character.status).toBeDefined();
    expect(character.status).toBe("active");
  });
  it("should allow owner to be null", async () => {
    const character = await characterRepository.create({ name: "Aldric" });
    expect(character.ownerUserId).toBeDefined();
    expect(character.ownerUserId).toBeNull();
  });
  it("should record when a character was last changed", async () => {
    const character = await characterRepository.create({ name: "Aldric" });
    await db
      .update(characters)
      .set({ updatedAt: new Date("2020-01-01T00:00:00Z") })
      .where(eq(characters.id, character.id));

    const [renamed] = await db
      .update(characters)
      .set({ name: "Seelah" })
      .where(eq(characters.id, character.id))
      .returning();

    expect(renamed?.updatedAt.getFullYear()).toBeGreaterThan(2020);
  });
});
