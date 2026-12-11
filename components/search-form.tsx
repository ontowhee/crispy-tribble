"use client";

import { useState } from "react";

export function SearchForm() {
  const [username, setUsername] = useState("");
  return (
    <form
      className="flex w-full max-w-md gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const u = username.trim().replace(/^@/, "");
        if (u) window.location.href = `/api/lookup/${encodeURIComponent(u)}/raw`;
      }}
    >
      <input
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        placeholder="GitHub username, e.g. sindresorhus"
        className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
        aria-label="GitHub username"
      />
      <button type="submit" className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background">
        Check
      </button>
    </form>
  );
}
