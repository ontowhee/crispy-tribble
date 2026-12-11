"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
      onClick={async () => {
        await createClient().auth.signOut();
        router.refresh(); // stay on the same page, now signed out
      }}
    >
      Sign out
    </button>
  );
}
