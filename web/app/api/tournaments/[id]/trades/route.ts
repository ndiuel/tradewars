import { NextResponse } from "next/server";

import { getTrades } from "@/lib/portfolio";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const pkh = new URL(request.url).searchParams.get("pkh");
  if (!pkh) return NextResponse.json({ error: "pkh is required" }, { status: 400 });
  return NextResponse.json({ trades: getTrades(id, pkh) });
}
