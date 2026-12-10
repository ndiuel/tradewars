"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyRound } from "lucide-react";

export function JoinByCode() {
  const router = useRouter();
  const [code, setCode] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (code.trim()) router.push(`/join/${code.trim().toUpperCase()}`);
      }}
      className="panel flex flex-wrap items-center gap-3 p-4"
    >
      <div className="flex items-center gap-2 text-xs text-white/45">
        <KeyRound className="h-4 w-4 text-lime-300" />
        Have a private invite?
      </div>
      <input
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        placeholder="INVITE CODE"
        maxLength={64}
        className="field mono !w-auto flex-1 !py-2 !text-xs"
      />
      <button type="submit" className="btn-secondary !px-4 !py-2 text-xs">
        Open
      </button>
    </form>
  );
}
