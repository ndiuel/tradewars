"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, MessageSquare, Send } from "lucide-react";

import { useWallet } from "@/components/providers";
import { ProfileAvatar } from "@/components/profile-avatar";
import type { CommentItem } from "@/lib/social";
import { timeAgo } from "@/lib/utils";

export function TournamentTalk({
  tournamentId,
  initialComments,
}: {
  tournamentId: string;
  initialComments: CommentItem[];
}) {
  const { wallet, pkh, connect, available } = useWallet();
  const [comments, setComments] = useState(initialComments);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/tournaments/${tournamentId}/comments`)
      .then((response) => response.json())
      .then((json) => setComments(json.comments ?? []))
      .catch(() => undefined);
  }, [tournamentId]);

  async function submit() {
    if (!pkh) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pkh, body }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not post");
      setComments((current) => [...current, json.comment]);
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="flex items-end justify-between">
        <div>
          <p className="label text-cyan-300/80">Tournament talk</p>
          <h2 className="display mt-2 text-2xl font-semibold">
            The crowd <span className="text-white/30">({comments.length})</span>
          </h2>
        </div>
        <span className="text-[10px] text-white/25">Public · 500 chars</span>
      </div>

      <div className="panel mt-4 p-5">
        {comments.length === 0 ? (
          <p className="text-sm text-white/40">
            No talk yet. Call the market, post your picks, or trash-talk the
            leaderboard (kindly).
          </p>
        ) : (
          <div className="space-y-4">
            {comments.map((comment) => (
              <div key={comment.id} className="flex gap-3">
                <ProfileAvatar username={comment.username} color={comment.avatarColor} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <Link
                      href={`/traders/${comment.pkh}`}
                      className="text-xs font-semibold text-white hover:text-lime-300"
                    >
                      {comment.username}
                    </Link>
                    <span className="text-[10px] text-white/25">{timeAgo(comment.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-white/60">{comment.body}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 border-t border-white/[0.06] pt-4">
          {wallet && pkh ? (
            <div className="flex gap-2">
              <input
                value={body}
                onChange={(event) => setBody(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (body.trim() && !busy) submit();
                  }
                }}
                placeholder="Say something about this tournament…"
                maxLength={500}
                className="field !py-2.5"
              />
              <button
                onClick={submit}
                disabled={busy || !body.trim()}
                className="btn-primary !px-4"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <MessageSquare className="h-4 w-4 text-white/30" />
              <span className="text-xs text-white/40">Connect to join the conversation.</span>
              {available.slice(0, 2).map((item) => (
                <button
                  key={item.id}
                  onClick={() => connect(item.id)}
                  className="btn-secondary !px-3 !py-1 text-[11px]"
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
          {error ? <p className="mt-2 text-xs text-coral-400">{error}</p> : null}
        </div>
      </div>
    </section>
  );
}
