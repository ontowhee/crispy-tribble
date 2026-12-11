import { SearchForm } from "@/components/search-form";
import { SiteHeader } from "@/components/site-header";

const steps = [
  {
    title: "1. One place for everything they wrote",
    body: "Every recent public PR, issue and comment from a GitHub user, with the original text, so you don't have to click through GitHub.",
  },
  {
    title: "2. Copy-paste detection with pgvector",
    body: "Each text is embedded with Supabase's built-in gte-small model (Edge Function) and stored in Postgres. pgvector finds near-identical text sprayed across repos.",
  },
  {
    title: "3. Bot / not-bot votes from maintainers",
    body: "Sign in with GitHub and vote. Row Level Security guarantees you can only vote as yourself. Votes are public, so others don't repeat the work.",
  },
  {
    title: "4. Bot farms",
    body: "The same text posted by different accounts shows up as cross-account matches.",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center">
      <SiteHeader showSearch={false} />
      <div className="w-full max-w-3xl flex flex-col items-center gap-8 text-center px-5 py-16">
        <p className="text-sm text-muted-foreground">Supabase Builder Day 2026</p>
        <h1 className="text-5xl font-bold tracking-tight">Hopefully Human Changelog</h1>
        <p className="text-lg text-muted-foreground max-w-xl">
          Someone&apos;s open-source work and communication, in one place. Look up a GitHub user to read
          their PRs, issues and comments, and see whether any of it is copy-pasted bot spam. Built for
          maintainers triaging contributors and hiring managers reviewing candidates.
        </p>
        <SearchForm />
        <p className="text-xs text-muted-foreground">
          Read-only: this app never writes to GitHub. Public data only. Shows signals, not verdicts.
        </p>

        <div className="grid gap-4 sm:grid-cols-2 text-left w-full mt-8">
          {steps.map((s) => (
            <div key={s.title} className="rounded-lg border p-5">
              <h2 className="font-semibold mb-2">{s.title}</h2>
              <p className="text-sm text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </div>

        <p className="text-xs text-muted-foreground mt-8">
          Built with Next.js, Supabase (Postgres, pgvector, Edge Functions, Auth, RLS) and Vercel.
        </p>
      </div>
    </main>
  );
}
