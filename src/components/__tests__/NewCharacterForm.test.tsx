import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import SuperJSON from "superjson";
import { TRPCReactProvider } from "~/trpc/react";
import NewCharacterForm from "../NewCharacterForm";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const fetchMock = vi.fn<typeof fetch>();

/** A stand-in for the real API, so replies arrive in tRPC's own format. */
const t = initTRPC.create({
  transformer: SuperJSON,
  allowOutsideOfServer: true,
});
const fakeApi = t.router({
  character: t.router({
    create: t.procedure.mutation(() => ({ characterUuid: "abc" })),
  }),
});

const save = async (name: string) => {
  render(
    <TRPCReactProvider>
      <NewCharacterForm />
    </TRPCReactProvider>,
  );
  if (name) await userEvent.type(screen.getByLabelText(/name/i), name);
  await userEvent.click(screen.getByRole("button", { name: /save/i }));
};

describe("NewCharacterForm", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
  });

  it.each(["", "   "])(
    "should ask for a name when given '%s'",
    async (name) => {
      await save(name);
      expect(screen.getByRole("alert")).toHaveTextContent(/enter a name/i);
      expect(screen.getByLabelText(/name/i)).toBeInvalid();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("should open the character sheet after saving", async () => {
    fetchMock.mockImplementation((input, init) =>
      fetchRequestHandler({
        endpoint: "/api/trpc",
        req: new Request(input, { ...init, signal: null }),
        router: fakeApi,
      }),
    );
    await save("Aldric");
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/character/abc"));
    expect(screen.getByRole("button", { name: /sav/i })).toBeDisabled();
  });

  it("should say so when saving fails", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await save("Aldric");
    expect(await screen.findByRole("alert")).toHaveTextContent(/try again/i);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /save/i })).toBeEnabled();
  });
});
