"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SearchForm({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  return (
    <form
      className={`flex w-full gap-2 ${compact ? "max-w-xs" : "max-w-md"}`}
      onSubmit={(e) => {
        e.preventDefault();
        const u = username.trim().replace(/^@/, "").toLowerCase();
        if (u) router.push(`/u/${encodeURIComponent(u)}`);
      }}
    >
      <input
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        placeholder={compact ? "GitHub username" : "GitHub username, e.g. sindresorhus"}
        className="flex-1 min-w-0 rounded-md border bg-background px-3 py-2 text-sm"
        aria-label="GitHub username"
      />
      <button
        type="submit"
        className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background"
      >
        Check
      </button>
    </form>
  );
}
