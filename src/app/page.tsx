import Link from "next/link";
import Navbar from "~/components/Navbar";
import SignInButton from "~/components/SignInButton";

export default function Home() {
  return (
    <>
      <Navbar />
      <main className="flex min-h-screen items-center justify-center gap-6">
        <Link
          href="/character/new"
          className="bg-primary text-primary-foreground font-display hover:bg-primary-glow rounded px-8 py-3 text-4xl transition-colors"
        >
          Create a Character
        </Link>
        {/* <Link
          href="/character/new"
          className="bg-primary text-primary-foreground font-display hover:bg-primary-glow rounded px-8 py-3 text-4xl transition-colors"
        >
          Sign up
        </Link> */}
        <SignInButton />
      </main>
    </>
  );
}
