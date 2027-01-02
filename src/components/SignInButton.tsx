"use client";

import { useState } from "react";
import { authClient } from "~/lib/auth-client";

const SignInButton = () => {
  const { data: session } = authClient.useSession();
  const [failed, setFailed] = useState(false);

  const handleClick = async () => {
    setFailed(false);
    const { error } = session
      ? await authClient.signOut()
      : await authClient.signIn.social({
          provider: "discord",
          callbackURL: "/",
        });
    setFailed(Boolean(error));
  };

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        className="border-primary text-primary font-display hover:bg-primary hover:text-primary-foreground cursor-pointer rounded border px-8 py-3 text-4xl transition-colors"
      >
        {session ? "Sign out" : "Sign in"}
      </button>
      {failed && (
        <p role="alert" className="mt-2">
          That didn&apos;t work. Please try again later.
        </p>
      )}
    </div>
  );
};

export default SignInButton;
