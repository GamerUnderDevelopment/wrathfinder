import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SignInButton from "../SignInButton";

const client = vi.hoisted(() => ({
  useSession: vi.fn(),
  signIn: { social: vi.fn() },
  signOut: vi.fn(),
}));
vi.mock("~/lib/auth-client", () => ({ authClient: client }));

describe("SignInButton", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    client.useSession.mockReturnValue({ data: null });
    client.signIn.social.mockResolvedValue({ error: null });
    client.signOut.mockResolvedValue({ error: null });
  });

  it("should start a Discord sign-in", async () => {
    render(<SignInButton />);
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(client.signIn.social).toHaveBeenCalledWith({
      provider: "discord",
      callbackURL: "/",
    });
  });

  it("should say so when signing in fails", async () => {
    client.signIn.social.mockResolvedValue({ error: { status: 404 } });
    render(<SignInButton />);
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/try again/i);
  });

  it("should offer to sign out when signed in", async () => {
    client.useSession.mockReturnValue({ data: { user: { name: "Aldric" } } });
    render(<SignInButton />);
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(client.signOut).toHaveBeenCalled();
  });
});
