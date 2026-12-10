import { NextResponse } from "next/server";
import { z } from "zod";

import { addComment, getComments } from "@/lib/social";

export const dynamic = "force-dynamic";

const schema = z.object({
  pkh: z.string().regex(/^[0-9a-f]{56}$/i),
  body: z.string().min(1).max(500),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return NextResponse.json({ comments: getComments(id) });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const input = schema.parse(await request.json());
    const comment = addComment({ tournamentId: id, ...input });
    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Comment failed" },
      { status: 400 },
    );
  }
}
