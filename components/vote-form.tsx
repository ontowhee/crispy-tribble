"use client";

import { useActionState } from "react";
import { castVote, type VoteState } from "@/app/u/[username]/actions";
import { MAX_NOTE_LENGTH } from "@/lib/reports";

export function VoteForm({ username, voterName }: { username: string; voterName: string }) {
  const [state, formAction, pending] = useActionState<VoteState, FormData>(castVote, {});
  return (
    <form action={formAction} className="space-y-3 rounded-lg border p-4">
      <input type="hidden" name="reportedUsername" value={username} />
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-1 font-medium">Is @{username} a bot?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="verdict" value="bot" required /> 🚩 Bot
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="verdict" value="not_bot" required /> ✅ Not a bot
        </label>
      </fieldset>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="repo" className="font-medium">Repository you saw this in</label>
        <input
          id="repo"
          name="repo"
          required
          placeholder="owner/repo, e.g. django/django"
          className="rounded-md border bg-background px-3 py-2"
        />
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="note" className="font-medium">Note (optional)</label>
        <textarea
          id="note"
          name="note"
          rows={2}
          maxLength={MAX_NOTE_LENGTH}
          className="rounded-md border bg-background px-3 py-2"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Votes are public and show your GitHub username (@{voterName}). One vote per account per repository; votes can&apos;t be edited yet.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60"
      >
        {pending ? "Saving…" : "Submit vote"}
      </button>
      <p aria-live="polite" className="text-sm">
        {state.error && <span className="text-red-600 dark:text-red-400">{state.error}</span>}
        {state.ok && <span className="text-green-700 dark:text-green-400">Thanks! Your vote was saved.</span>}
      </p>
    </form>
  );
}
