import { NextResponse } from "next/server";

import { syncTournament } from "@/lib/tournaments";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const snapshot = await syncTournament(id);
    if (!snapshot) {
      return NextResponse.json(
        {
          synced: false,
          reason:
            "Chain provider is not configured. Set BLOCKFROST_API_KEY (or NEXT_PUBLIC_BLOCKFROST_PROJECT_ID) and CARDANO_NETWORK.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({
      synced: true,
      status: snapshot.state.state.status,
      participantCount: snapshot.state.state.participantCount,
      prizePool: (
        snapshot.state.state.totalEntries + snapshot.state.state.sponsorTotal
      ).toString(),
    });
  } catch (error) {
    return NextResponse.json(
      { synced: false, error: error instanceof Error ? error.message : "Sync failed" },
      { status: 502 },
    );
  }
}
