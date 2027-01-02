import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import SuperJSON from "superjson";
import { z } from "zod";
import { TRPCReactProvider } from "~/trpc/react";
import CharacterName from "../CharacterName";

const create = vi.fn();
const rename = vi.fn();

/** A stand-in for the real API, so replies arrive in tRPC's own format. */
const t = initTRPC.create({
  transformer: SuperJSON,
  allowOutsideOfServer: true,
});
const fakeApi = t.router({
  character: t.router({
    create: t.procedure.input(z.unknown()).mutation(({ input }) => {
      create(input);
      return { characterUuid: "abc" };
    }),
    rename: t.procedure.input(z.unknown()).mutation(({ input }) => {
      rename(input);
    }),
  }),
});

const show = (props: Partial<Parameters<typeof CharacterName>[0]> = {}) =>
  render(
    <TRPCReactProvider>
      <CharacterName canEdit {...props} />
    </TRPCReactProvider>,
  );
const nameBox = () => screen.getByRole("textbox", { name: /character name/i });
const saved = () => screen.findByText("Saved");

describe("CharacterName", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.history.replaceState(null, "", "/character/new");
    vi.stubGlobal("fetch", (input: string, init: RequestInit) =>
      fetchRequestHandler({
        endpoint: "/api/trpc",
        req: new Request(input, { ...init, signal: null }),
        router: fakeApi,
      }),
    );
  });

  it("should save a new character on Enter and move to its address", async () => {
    show();
    await userEvent.type(nameBox(), " Aldric {Enter}");
    await saved();
    expect(create).toHaveBeenCalledExactlyOnceWith({ name: "Aldric" });
    expect(window.location.pathname).toBe("/character/abc");
  });

  it("should rename, not create again, after the first save", async () => {
    show();
    await userEvent.type(nameBox(), "Aldric{Enter}");
    await saved();
    await userEvent.type(nameBox(), " the Bold{Enter}");
    await vi.waitFor(() =>
      expect(rename).toHaveBeenCalledExactlyOnceWith({
        characterUuid: "abc",
        name: "Aldric the Bold",
      }),
    );
    expect(create).toHaveBeenCalledOnce();
  });

  it("should save a changed name when clicking away", async () => {
    show({ characterUuid: "abc", savedName: "Aldric" });
    await userEvent.clear(nameBox());
    await userEvent.type(nameBox(), "Seelah");
    expect(rename).not.toHaveBeenCalled();
    await userEvent.tab();
    await saved();
    expect(rename).toHaveBeenCalledWith({
      characterUuid: "abc",
      name: "Seelah",
    });
  });

  it("should not save when nothing changed", async () => {
    show({ characterUuid: "abc", savedName: "Aldric" });
    await userEvent.click(nameBox());
    await userEvent.tab();
    expect(rename).not.toHaveBeenCalled();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("should put the saved name back on Escape", async () => {
    show({ characterUuid: "abc", savedName: "Aldric" });
    await userEvent.type(nameBox(), " oops{Escape}");
    expect(nameBox()).toHaveValue("Aldric");
    expect(rename).not.toHaveBeenCalled();
  });

  it.each(["{Enter}", "   {Enter}"])(
    "should ask for a name when given '%s'",
    async (keys) => {
      show();
      await userEvent.type(nameBox(), keys);
      expect(screen.getByRole("alert")).toHaveTextContent(/enter a name/i);
      expect(nameBox()).toBeInvalid();
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("should keep the typed name and say so when saving fails", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    show({ characterUuid: "abc", savedName: "Aldric" });
    await userEvent.type(nameBox(), " II{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(/try again/i);
    expect(nameBox()).toHaveValue("Aldric II");
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("should be plain text for someone who can't edit", () => {
    show({ characterUuid: "abc", savedName: "Aldric", canEdit: false });
    expect(screen.getByRole("heading", { name: "Aldric" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
