import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { characterNameSchema } from "~/lib/character";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { characterRepository } from "~/server/db/character";

/** A character with no owner can be edited by anyone who has its link. */
const canEdit = (ownerUserId: string | null, userId?: string) =>
  ownerUserId === null || ownerUserId === userId;

// Open to signed-out players until #15 decides how accounts and characters relate.
export const characterRouter = createTRPCRouter({
  create: publicProcedure
    .input(z.object({ name: characterNameSchema }))
    .mutation(async ({ ctx, input }) => {
      const { characterUuid } = await characterRepository.create({
        name: input.name,
        ownerUserId: ctx.session?.user.id,
      });
      return { characterUuid };
    }),

  rename: publicProcedure
    .input(z.object({ characterUuid: z.string(), name: characterNameSchema }))
    .mutation(async ({ ctx, input }) => {
      const character = await characterRepository.findByUuid(
        input.characterUuid,
      );
      if (!character) throw new TRPCError({ code: "NOT_FOUND" });
      if (!canEdit(character.ownerUserId, ctx.session?.user.id)) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await characterRepository.rename(input.characterUuid, input.name);
    }),

  // Anyone with the link can open a character, so the owner is left out.
  byUuid: publicProcedure
    .input(z.object({ characterUuid: z.string() }))
    .query(async ({ ctx, input }) => {
      const character = await characterRepository.findByUuid(
        input.characterUuid,
      );
      return (
        character && {
          characterUuid: character.characterUuid,
          name: character.name,
          canEdit: canEdit(character.ownerUserId, ctx.session?.user.id),
        }
      );
    }),
});
