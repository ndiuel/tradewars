"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, Users } from "lucide-react";

import { useWallet } from "@/components/providers";
import { ProfileAvatar } from "@/components/profile-avatar";
import type { ActivityItem } from "@/lib/social";
import { cn, timeAgo } from "@/lib/utils";

export function CommunityPulse({ initialActivity }: { initialActivity: ActivityItem[] }) {
  const { pkh } = useWallet();
  const [scope, setScope] = useState<"global" | "following">("global");
  const [activity, setActivity] = useState(initialActivity);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const query = new URLSearchParams({ scope });
    if (pkh) query.set("pkh", pkh);
    fetch(`/api/feed?${query.toString()}`)
      .then((response) => response.json())
      .then((json) => {
        if (!cancelled) setActivity(json.activity ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, pkh]);

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-cyan-300" />
          <h3 className="display text-lg font-semibold">Community pulse</h3>
        </div>
        <div className="flex rounded-full border border-white/10 p-0.5">
          <button
            onClick={() => setScope("global")}
            className={cn(
              "rounded-full px-3 py-1 text-[10px] font-semibold",
              scope === "global" ? "bg-white/10 text-white" : "text-white/40",
            )}
          >
            Global
          </button>
          <button
            onClick={() => setScope("following")}
            disabled={!pkh}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-semibold disabled:opacity-40",
              scope === "following" ? "bg-white/10 text-white" : "text-white/40",
            )}
          >
            <Users className="h-3 w-3" /> Following
          </button>
        </div>
      </div>

      {loading && activity.length === 0 ? (
        <p className="mt-5 text-sm text-white/35">Loading activity…</p>
      ) : activity.length === 0 ? (
        <p className="mt-5 text-sm text-white/40">
          {scope === "following"
            ? "Follow a few traders to see their activity here."
            : "No activity yet. Join or create a tournament to start the tape."}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {activity.slice(0, 12).map((item) => (
            <div key={item.id} className="flex gap-3">
              <ProfileAvatar username={item.username} color={item.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs leading-relaxed text-white/55">
                  <Link
                    href={`/traders/${item.pkh}`}
                    className="font-semibold text-white hover:text-lime-300"
                  >
                    {item.username}
                  </Link>{" "}
                  {item.tournamentId ? (
                    <Link
                      href={`/tournaments/${item.tournamentId}`}
                      className="text-lime-300/80 hover:underline"
                    >
                      {item.message}
                    </Link>
                  ) : (
                    item.message
                  )}
                </p>
                <p className="mt-0.5 text-[10px] text-white/25">
                  {item.kind} · {timeAgo(item.createdAt)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
