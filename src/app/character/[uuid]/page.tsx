import { notFound } from "next/navigation";
import CharacterSheet from "~/components/CharacterSheet";
import { api } from "~/trpc/server";

export default async function CharacterPage({
  params,
}: {
  params: Promise<{ uuid: string }>;
}) {
  const { uuid } = await params;
  const character = await api.character.byUuid({ characterUuid: uuid });
  if (!character) notFound();

  return (
    <CharacterSheet
      characterUuid={character.characterUuid}
      savedName={character.name}
      canEdit={character.canEdit}
    />
  );
}
