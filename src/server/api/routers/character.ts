import { z } from "zod";
import { characterNameSchema } from "~/lib/character";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { characterRepository } from "~/server/db/character";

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

  // Anyone with the link can open a character, so the owner is left out.
  byUuid: publicProcedure
    .input(z.object({ characterUuid: z.string() }))
    .query(async ({ input }) => {
      const character = await characterRepository.findByUuid(
        input.characterUuid,
      );
      return (
        character && {
          characterUuid: character.characterUuid,
          name: character.name,
        }
      );
    }),
});
