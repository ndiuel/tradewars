import { NextResponse } from "next/server";
import { z } from "zod";

import { profileView, upsertProfile } from "@/lib/social";

const schema = z.object({
  username: z.string().max(24).optional(),
  bio: z.string().max(240).optional(),
  avatarColor: z.string().max(7).optional(),
  twitter: z.string().max(16).optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ pkh: string }> },
) {
  const { pkh } = await params;
  return NextResponse.json(profileView(pkh));
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ pkh: string }> },
) {
  const { pkh } = await params;
  try {
    const input = schema.parse(await request.json());
    const profile = upsertProfile(pkh, input);
    return NextResponse.json({ profile });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid profile" },
      { status: 400 },
    );
  }
}
