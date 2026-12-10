import { redirect } from "next/navigation";
import Link from "next/link";

import { getTournamentByInvite } from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const tournament = getTournamentByInvite(code.toUpperCase());
  if (tournament) redirect(`/tournaments/${tournament.id}`);
  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center">
      <p className="label text-coral-400">Invite not found</p>
      <h1 className="display mt-3 text-3xl font-semibold">
        That code does not match a tournament.
      </h1>
      <p className="mt-3 text-sm text-white/45">
        Check the code with the organiser, or browse public fixtures.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Link href="/fixtures" className="btn-primary">
          Browse fixtures
        </Link>
        <Link href="/tournaments" className="btn-secondary">
          All tournaments
        </Link>
      </div>
    </div>
  );
}
