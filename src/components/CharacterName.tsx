"use client";

const CharacterName = (_: {
  characterUuid?: string;
  savedName?: string;
  canEdit: boolean;
}) => (
  <h1>
    <input aria-label="Character name" />
  </h1>
);

export default CharacterName;
