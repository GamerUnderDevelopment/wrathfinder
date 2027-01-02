import { z } from "zod";

export const MAX_NAME_LENGTH = 128;

/** Checked in the form for a quick answer, and again on the server. */
export const characterNameSchema = z
  .string()
  .trim()
  .min(1, "Please enter a name for your character.")
  .max(MAX_NAME_LENGTH, `Names can be up to ${MAX_NAME_LENGTH} characters.`);
