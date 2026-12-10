"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, UserPlus } from "lucide-react";

import { useWallet } from "@/components/providers";

export function FollowButton({
  targetPkh,
  initialFollowing,
  initialFollowers,
  compact = false,
}: {
  targetPkh: string;
  initialFollowing: boolean;
  initialFollowers: number;
  compact?: boolean;
}) {
  const { pkh, wallet } = useWallet();
  const [following, setFollowing] = useState(initialFollowing);
  const [followers, setFollowers] = useState(initialFollowers);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pkh || pkh === targetPkh) return;
    fetch(
      `/api/follow?followerPkh=${pkh}&followingPkh=${targetPkh}`,
      { cache: "no-store" },
    )
      .then((response) => response.json())
      .then((json) => {
        if (typeof json.following === "boolean") {
          setFollowing(json.following);
          setFollowers(json.followers);
        }
      })
      .catch(() => undefined);
  }, [pkh, targetPkh]);

  if (!wallet || !pkh) {
    return (
      <Link
        href="/wallet"
        className={compact ? "btn-ghost !px-2 !py-1 text-[11px]" : "btn-secondary"}
      >
        <UserPlus className="h-3.5 w-3.5" /> Follow
      </Link>
    );
  }
  if (pkh === targetPkh) {
    return <span className="chip">This is you</span>;
  }

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/follow", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          followerPkh: pkh,
          followingPkh: targetPkh,
          action: following ? "unfollow" : "follow",
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Follow failed");
      setFollowing(json.following);
      setFollowers(json.followers);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Follow failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? "inline-flex items-center gap-1" : "flex items-center gap-2"}>
      <button
        onClick={toggle}
        disabled={busy}
        className={
          compact
            ? `inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                following
                  ? "border-lime-400/30 bg-lime-400/10 text-lime-300"
                  : "border-white/10 text-white/45 hover:text-white"
              }`
            : following
              ? "btn-secondary"
              : "btn-primary"
        }
      >
        {following ? <Check className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
        {following ? "Following" : "Follow"}
      </button>
      {!compact ? (
        <span className="text-[11px] text-white/35">{followers} followers</span>
      ) : null}
      {error ? <span className="text-[10px] text-coral-400">{error}</span> : null}
    </div>
  );
}
