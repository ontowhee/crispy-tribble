import { createClient } from "@/lib/supabase/server";
import { GitHubSignInButton } from "./github-sign-in-button";
import { LogoutButton } from "./logout-button";

/** Header sign-in state. Reads cookies, so render it inside <Suspense>. */
export async function AuthButton() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const githubName = data?.claims?.user_metadata?.user_name as string | undefined;

  return data?.claims ? (
    <div className="flex items-center gap-3 text-sm">
      <span className="whitespace-nowrap">@{githubName ?? "signed in"}</span>
      <LogoutButton />
    </div>
  ) : (
    <GitHubSignInButton />
  );
}
