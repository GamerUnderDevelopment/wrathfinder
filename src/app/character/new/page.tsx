import Navbar from "~/components/Navbar";
import NewCharacterForm from "~/components/NewCharacterForm";

export default function NewCharacterPage() {
  return (
    <>
      <Navbar />
      <main className="flex flex-col items-center gap-8 px-6 py-16">
        <h1 className="text-4xl">New Character</h1>
        <NewCharacterForm />
      </main>
    </>
  );
}
