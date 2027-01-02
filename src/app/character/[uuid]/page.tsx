import { notFound } from "next/navigation";
import Navbar from "~/components/Navbar";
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
    <>
      <Navbar />
      <main className="flex flex-col items-center px-6 py-16">
        <h1 className="max-w-full text-4xl break-words">{character.name}</h1>
      </main>
    </>
  );
}
