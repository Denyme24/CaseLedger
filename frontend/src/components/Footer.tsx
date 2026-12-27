import Link from "next/link";
import Logo from "@/components/Logo";

export default function Footer() {
  return (
    <footer className="border-t border-rule bg-bg text-ink-2">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <div className="flex items-center gap-2.5 text-ink">
              <Logo className="h-6 w-6 text-brass" />
              <span className="font-serif text-[1.35rem] leading-none tracking-tight">CaseLedger</span>
            </div>
            <p className="mt-4 leading-relaxed">
              Verified citation and outcome intelligence for Indian case law. Every cited precedent
              is checked against the judgment itself.
            </p>
          </div>

          <nav aria-label="Footer" className="flex gap-8 text-[15px]">
            <Link href="/" className="transition-colors hover:text-ink">
              Home
            </Link>
            <Link href="/#features" className="transition-colors hover:text-ink">
              How it works
            </Link>
            <Link href="/research" className="transition-colors hover:text-ink">
              Research
            </Link>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-rule pt-6 text-ink-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="figures text-xs">
            Supreme Court of India judgments, sourced from Indian Kanoon
          </p>
          <p className="figures text-xs">
            A research aid, not legal advice · © {new Date().getFullYear()} CaseLedger
          </p>
        </div>
      </div>
    </footer>
  );
}
