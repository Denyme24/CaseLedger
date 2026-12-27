"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, X } from "lucide-react";
import { useState } from "react";
import Logo from "@/components/Logo";

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const close = () => setMobileMenuOpen(false);

  const linkCls = (active: boolean) =>
    `block py-2 text-[15px] transition-colors ${
      active ? "text-ink" : "text-ink-2 hover:text-ink"
    }`;

  const navLinks = (
    <>
      <Link href="/" onClick={close} className={`navbar-home ${linkCls(pathname === "/")}`}>
        Home
      </Link>
      <Link href="/#features" onClick={close} className={`navbar-features ${linkCls(false)}`}>
        How it works
      </Link>
      <Link
        href="/research"
        onClick={close}
        className={`navbar-research group inline-flex items-center gap-1.5 rounded-md border px-3.5 py-1.5 text-[15px] font-medium transition-colors ${
          pathname === "/research"
            ? "border-brass bg-brass text-bg"
            : "border-brass/60 text-brass hover:bg-brass hover:text-bg"
        }`}
      >
        Research
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </>
  );

  return (
    <>
      <nav className="fixed top-0 z-40 w-full border-b border-rule bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" onClick={close} className="flex items-center gap-2.5 text-ink">
            <Logo className="h-6 w-6 text-brass" />
            <span className="select-none font-serif text-[1.35rem] leading-none tracking-tight">
              CaseLedger
            </span>
          </Link>
          {/* Desktop nav */}
          <div className="hidden items-center gap-8 md:flex">{navLinks}</div>
          {/* Hamburger menu button */}
          <button
            className="p-2 text-ink-2 hover:text-ink md:hidden"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </nav>
      {/* Mobile menu overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-30 bg-bg px-5 pt-24 md:hidden">
          <div className="flex flex-col items-start gap-4 border-t border-rule pt-6">{navLinks}</div>
        </div>
      )}
    </>
  );
}
