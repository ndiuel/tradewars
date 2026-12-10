import { NextResponse } from "next/server";

import { activityFeed } from "@/lib/social";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const pkh = searchParams.get("pkh") ?? undefined;
  const scope = searchParams.get("scope") ?? "global";
  return NextResponse.json({
    activity: activityFeed({
      viewerPkh: pkh,
      followingOnly: scope === "following",
      limit: 40,
    }),
  });
}
