import type { ComponentProps } from "react";
import CharacterName from "~/components/CharacterName";
import Navbar from "~/components/Navbar";

const CharacterSheet = (props: ComponentProps<typeof CharacterName>) => (
  <>
    <Navbar />
    <main className="mx-auto max-w-7xl px-4 py-6">
      <header className="border-primary-dim border-b px-2 py-4 sm:px-6">
        <CharacterName {...props} />
        <p className="font-ui text-muted-foreground text-sm">
          Pathfinder: Wrath of the Righteous
        </p>
      </header>
    </main>
  </>
);

export default CharacterSheet;
