"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { characterNameSchema, MAX_NAME_LENGTH } from "~/lib/character";
import { api } from "~/trpc/react";

const NewCharacterForm = () => {
  const router = useRouter();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string>();
  const create = api.character.create.useMutation({
    onSuccess: ({ characterUuid }) =>
      router.push(`/character/${characterUuid}`),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = characterNameSchema.safeParse(name);
    setNameError(result.error?.issues[0]?.message);
    if (result.success) create.mutate({ name: result.data });
  };

  const error =
    nameError ??
    (create.isError && "That didn't save. Please try again in a moment.");
  // Stays busy until the character sheet opens, so a second click can't save twice.
  const busy = create.isPending || create.isSuccess;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex w-full max-w-md flex-col gap-4"
    >
      <label htmlFor="character-name" className="text-xl">
        Character name
      </label>
      <input
        id="character-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="off"
        aria-invalid={Boolean(nameError)}
        aria-describedby={error ? "character-name-error" : undefined}
        className="bg-input rounded border px-4 py-2 text-xl"
      />
      {error && (
        <p id="character-name-error" role="alert" className="text-accent">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="bg-primary text-primary-foreground font-display hover:bg-primary-glow cursor-pointer rounded px-8 py-3 text-2xl transition-colors disabled:cursor-default disabled:opacity-60"
      >
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
};

export default NewCharacterForm;
