"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useState } from "react";

export function ShareButtons({
  title,
  path,
  inviteCode,
}: {
  title: string;
  path: string;
  inviteCode?: string | null;
}) {
  const [copied, setCopied] = useState(false);

  function url() {
    if (typeof window === "undefined") return path;
    return new URL(path, window.location.origin).toString();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard can be blocked; the share links still work
    }
  }

  const text = `${title} — a TradeWars tournament${inviteCode ? ` (invite ${inviteCode})` : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={copy} className="btn-secondary !px-3 !py-1.5 text-xs">
        {copied ? <Check className="h-3.5 w-3.5 text-lime-300" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copied" : "Copy link"}
      </button>
      <a
        href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`}
        target="_blank"
        rel="noreferrer"
        className="btn-ghost !px-3 !py-1.5 text-xs"
      >
        <Share2 className="h-3.5 w-3.5" /> Share on X
      </a>
      {inviteCode ? (
        <span className="chip border-lime-400/20 bg-lime-400/[0.06] text-lime-300">
          invite {inviteCode}
        </span>
      ) : null}
    </div>
  );
}
