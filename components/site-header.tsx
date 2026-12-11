import Link from "next/link";
import { SearchForm } from "./search-form";

export function SiteHeader() {
  return (
    <header className="w-full border-b">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-3">
        <Link href="/" className="font-bold whitespace-nowrap">
          Bot Or Not? 🤖
        </Link>
        <SearchForm compact />
      </div>
    </header>
  );
}
