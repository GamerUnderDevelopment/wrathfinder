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

const titleStyle = "text-primary text-3xl font-bold tracking-wide";
const placeholder = "Name your character";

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
    <div>
      <div className="flex items-baseline gap-3">
        <h1 className="relative min-w-0">
          {/* Unseen copy of the name: it sizes the box, so the mark sits right after it. */}
          <span
            aria-hidden="true"
            className={`${titleStyle} invisible block overflow-hidden border-b-2 pr-1 whitespace-pre`}
          >
            {name || placeholder}
          </span>
          <input
            aria-label="Character name"
            aria-invalid={Boolean(error)}
            aria-describedby="character-name-status character-name-error"
            placeholder={placeholder}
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
            className={`${titleStyle} placeholder:text-muted-foreground hover:border-border focus:border-primary absolute inset-0 w-full border-b-2 border-transparent bg-transparent outline-none`}
          />
        </h1>
        <p
          id="character-name-status"
          role="status"
          className="font-ui text-muted-foreground shrink-0 text-sm"
        >
          {saving && "Saving…"}
          {!saving && !error && changed && (
            // Narrow screens need the room for the name.
            <span className="hidden sm:inline">Press Enter to save</span>
          )}
          {!saving && !changed && justSaved && (
            <span className="text-success font-semibold">
              <span aria-hidden="true">✓ </span>
              <span>Saved</span>
            </span>
          )}
        </p>
      </div>
      {error && (
        <p
          id="character-name-error"
          role="alert"
          className="font-ui text-accent mt-1 text-sm"
        >
          {error}
        </p>
      )}
    </div>
  );
};

export default CharacterName;
