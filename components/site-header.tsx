import Link from "next/link";
import { Suspense } from "react";
import { AuthButton } from "./auth-button";
import { SearchForm } from "./search-form";

export function SiteHeader({ showSearch = true }: { showSearch?: boolean }) {
  return (
    <header className="w-full border-b">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-3">
        <Link href="/" className="font-bold whitespace-nowrap">
          <span className="hidden sm:inline">Hopefully Human Changelog</span>
          <span className="sm:hidden">HH Changelog</span>
        </Link>
        <div className="flex items-center gap-3">
          {showSearch && <SearchForm compact />}
          <Suspense fallback={<span className="w-24" />}>
            <AuthButton />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
