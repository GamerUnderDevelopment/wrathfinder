// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createCaller } from "~/server/api/root";
import { db } from "~/server/db";
import { characters, users } from "~/server/db/schema";
import { characterRepository } from "~/server/db/character";

type Session = Parameters<typeof createCaller>[0] extends infer C
  ? C extends { session: infer S }
    ? S
    : never
  : never;

const callerFor = (userId?: string) =>
  createCaller({
    db,
    headers: new Headers(),
    session: userId ? ({ user: { id: userId } } as Session) : null,
  });

// These are turned away before the database is reached, so they always run.
describe("Character name rules", () => {
  it.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["longer than 128 characters", "a".repeat(129)],
  ])("should refuse a name that is %s", async (_, name) => {
    const { character } = callerFor();
    const refused = { code: "BAD_REQUEST" };
    await expect(character.create({ name })).rejects.toMatchObject(refused);
    await expect(
      character.rename({ characterUuid: "any", name }),
    ).rejects.toMatchObject(refused);
  });
});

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

  describe("through the API", () => {
    const userId = "character-test-user";

    afterEach(async () => {
      await db.delete(characters);
      await db.delete(users).where(eq(users.id, userId));
    });

    it("should save a character that can be opened again", async () => {
      const caller = callerFor();
      const { characterUuid } = await caller.character.create({
        name: "  Aldric  ",
      });
      expect(await caller.character.byUuid({ characterUuid })).toEqual({
        characterUuid,
        name: "Aldric",
        canEdit: true,
      });
    });

    it("should find nothing for an unknown character", async () => {
      const found = await callerFor().character.byUuid({
        characterUuid: "not-a-character",
      });
      expect(found).toBeNull();
    });

    it("should have no owner when signed out", async () => {
      await callerFor().character.create({ name: "Aldric" });
      const [saved] = await db.select().from(characters);
      expect(saved?.ownerUserId).toBeNull();
    });

    it("should let anyone rename a character with no owner", async () => {
      const caller = callerFor();
      const { characterUuid } = await caller.character.create({
        name: "Aldric",
      });
      await caller.character.rename({ characterUuid, name: " Seelah " });
      const found = await caller.character.byUuid({ characterUuid });
      expect(found?.name).toBe("Seelah");
    });

    it("should refuse to rename an unknown character", async () => {
      await expect(
        callerFor().character.rename({ characterUuid: "nope", name: "Aldric" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    describe("when made by a signed-in player", () => {
      let characterUuid: string;

      beforeEach(async () => {
        await db.insert(users).values({
          id: userId,
          name: "Test Player",
          email: "character-test@example.com",
        });
        ({ characterUuid } = await callerFor(userId).character.create({
          name: "Aldric",
        }));
      });

      it("should belong to that player", async () => {
        const [saved] = await db.select().from(characters);
        expect(saved?.ownerUserId).toBe(userId);
      });

      it("should let that player rename it", async () => {
        const caller = callerFor(userId);
        await caller.character.rename({ characterUuid, name: "Seelah" });
        expect(await caller.character.byUuid({ characterUuid })).toEqual({
          characterUuid,
          name: "Seelah",
          canEdit: true,
        });
      });

      it.each([
        ["signed out", undefined],
        ["someone else", "another-user"],
      ])("should not let them rename it when %s", async (_, otherId) => {
        const caller = callerFor(otherId);
        await expect(
          caller.character.rename({ characterUuid, name: "Stolen" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(await caller.character.byUuid({ characterUuid })).toEqual({
          characterUuid,
          name: "Aldric",
          canEdit: false,
        });
      });
    });
  });
});
