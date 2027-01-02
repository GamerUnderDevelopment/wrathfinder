"use client";

import { useState } from "react";
import { characterNameSchema, MAX_NAME_LENGTH } from "~/lib/character";
import { api } from "~/trpc/react";

type Props = {
  /** Left out for a new character, which is created by its first save. */
  characterUuid?: string;
  savedName?: string;
  canEdit: boolean;
};

const titleStyle = "text-primary w-full text-3xl font-bold tracking-wide";

const CharacterName = ({ canEdit, ...props }: Props) => {
  const [characterUuid, setCharacterUuid] = useState(props.characterUuid);
  const [savedName, setSavedName] = useState(props.savedName ?? "");
  const [name, setName] = useState(savedName);
  const [error, setError] = useState<string>();
  const [justSaved, setJustSaved] = useState(false);
  const create = api.character.create.useMutation();
  const rename = api.character.rename.useMutation();

  if (!canEdit) {
    return <h1 className={`${titleStyle} break-words`}>{savedName}</h1>;
  }

  const saving = create.isPending || rename.isPending;
  const changed = name.trim() !== savedName;

  const change = (value: string) => {
    setName(value);
    setError(undefined);
    setJustSaved(false);
  };

  const save = async () => {
    if (saving) return;
    const result = characterNameSchema.safeParse(name);
    if (!result.success) {
      setError(result.error.issues[0]?.message);
      return;
    }
    if (!changed) return;
    setError(undefined);
    try {
      if (characterUuid) {
        await rename.mutateAsync({ characterUuid, name: result.data });
      } else {
        const created = await create.mutateAsync({ name: result.data });
        setCharacterUuid(created.characterUuid);
        // Changes the address without reloading, so the "Saved" mark stays.
        window.history.replaceState(
          null,
          "",
          `/character/${created.characterUuid}`,
        );
      }
      setName(result.data);
      setSavedName(result.data);
      setJustSaved(true);
    } catch {
      setError("That didn't save. Please try again in a moment.");
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <h1>
        <input
          aria-label="Character name"
          aria-invalid={Boolean(error)}
          aria-describedby="character-name-status"
          placeholder="Name your character"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          // Typing waits for the save, so two saves never overlap.
          readOnly={saving}
          onChange={(event) => change(event.target.value)}
          onBlur={() => changed && void save()}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
            if (event.key === "Escape" && !saving) change(savedName);
          }}
          className={`${titleStyle} placeholder:text-muted-foreground hover:border-border focus:border-primary border-b-2 border-transparent bg-transparent outline-none`}
        />
      </h1>
      <div id="character-name-status" className="font-ui min-h-5 text-sm">
        {error ? (
          <p role="alert" className="text-accent">
            {error}
          </p>
        ) : (
          <p role="status" className="text-muted-foreground">
            {saving && "Saving…"}
            {!saving && changed && "Press Enter to save"}
            {!saving && !changed && justSaved && (
              <span className="text-success font-semibold">
                <span aria-hidden="true">✓ </span>
                <span>Saved</span>
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
};

export default CharacterName;
