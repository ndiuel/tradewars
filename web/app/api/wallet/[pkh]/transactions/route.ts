import { NextResponse } from "next/server";

import { listTransactions } from "@/lib/tournaments";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ pkh: string }> },
) {
  const { pkh } = await params;
  return NextResponse.json({ transactions: listTransactions(pkh) });
}
