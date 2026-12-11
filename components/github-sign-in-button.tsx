"use client";

import { createClient } from "@/lib/supabase/client";

export function GitHubSignInButton({ label = "Sign in with GitHub" }: { label?: string }) {
  return (
    <button
      type="button"
      className="whitespace-nowrap rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
      onClick={async () => {
        const supabase = createClient();
        await supabase.auth.signInWithOAuth({
          provider: "github",
          // No extra scopes: Supabase's default (read-only email) is all we need.
          options: {
            redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(location.pathname)}`,
          },
        });
      }}
    >
      {label}
    </button>
  );
}
