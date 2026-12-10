import { NextResponse } from "next/server";
import { z } from "zod";

import { follow, followState, unfollow } from "@/lib/social";

const schema = z.object({
  followerPkh: z.string().regex(/^[0-9a-f]{56}$/i),
  followingPkh: z.string().regex(/^[0-9a-f]{56}$/i),
  action: z.enum(["follow", "unfollow"]),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const followerPkh = searchParams.get("followerPkh");
  const followingPkh = searchParams.get("followingPkh");
  if (!followerPkh || !followingPkh) {
    return NextResponse.json({ error: "Missing pkh" }, { status: 400 });
  }
  return NextResponse.json(followState(followerPkh, followingPkh));
}

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    if (input.action === "follow") {
      follow(input.followerPkh, input.followingPkh);
    } else {
      unfollow(input.followerPkh, input.followingPkh);
    }
    return NextResponse.json(
      followState(input.followerPkh, input.followingPkh),
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Follow failed" },
      { status: 400 },
    );
  }
}
