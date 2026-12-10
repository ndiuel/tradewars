"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Loader2, UserRound } from "lucide-react";

import { useWallet } from "@/components/providers";
import { ProfileAvatar } from "@/components/profile-avatar";
import type { Profile } from "@/lib/social";

const COLORS = ["#c2f23c", "#3dd6f5", "#ff7a6e", "#f5b93d", "#b18cff", "#52e0a4"];

export function ProfileEditor() {
  const { pkh } = useWallet();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatarColor, setAvatarColor] = useState(COLORS[0]!);
  const [twitter, setTwitter] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pkh) return;
    fetch(`/api/profile/${pkh}`)
      .then((response) => response.json())
      .then((json) => {
        const item = json.profile as Profile;
        setProfile(item);
        setUsername(item.username.startsWith("Trader ") ? "" : item.username);
        setBio(item.bio);
        setAvatarColor(item.avatarColor);
        setTwitter(item.twitter ?? "");
      })
      .catch(() => undefined);
  }, [pkh]);

  if (!pkh) return null;

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/profile/${pkh}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, bio, avatarColor, twitter }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not save profile");
      setProfile(json.profile);
      setMessage("Profile saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel p-5">
      <div className="flex items-center gap-2">
        <UserRound className="h-4 w-4 text-lime-300" />
        <h3 className="display text-lg font-semibold">Public profile</h3>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <ProfileAvatar
          username={username || profile?.username || "Trader"}
          color={avatarColor}
          size="lg"
        />
        <div>
          <p className="text-sm font-semibold">{username || profile?.username || "Unnamed trader"}</p>
          <Link href={`/traders/${pkh}`} className="text-[11px] text-lime-300 hover:underline">
            View public profile
          </Link>
        </div>
      </div>

      <div className="mt-4 grid gap-3">
        <div>
          <label className="field-label">Username</label>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="2–24 letters, numbers, underscores"
            maxLength={24}
            className="field"
          />
        </div>
        <div>
          <label className="field-label">Bio</label>
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={240}
            className="field min-h-[70px]"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="field-label">X / Twitter</label>
            <input
              value={twitter}
              onChange={(event) => setTwitter(event.target.value)}
              placeholder="handle without @"
              maxLength={15}
              className="field"
            />
          </div>
          <div>
            <label className="field-label">Avatar color</label>
            <div className="flex gap-2 pt-1">
              {COLORS.map((color) => (
                <button
                  key={color}
                  onClick={() => setAvatarColor(color)}
                  className="h-7 w-7 rounded-full border-2"
                  style={{
                    backgroundColor: color,
                    borderColor: avatarColor === color ? "#fff" : "transparent",
                  }}
                  aria-label={color}
                />
              ))}
            </div>
          </div>
        </div>
        <button onClick={save} disabled={busy} className="btn-primary">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Save profile
        </button>
        {message ? <p className="text-xs text-lime-300">{message}</p> : null}
        {error ? <p className="text-xs text-coral-400">{error}</p> : null}
      </div>
      <p className="mt-3 text-[10px] leading-relaxed text-white/25">
        Social profiles are off-chain and keyed to your payment key. They do not
        affect funds or tournament eligibility.
      </p>
    </div>
  );
}
