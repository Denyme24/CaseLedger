/** CaseLedger mark: a ledger page with a ticked entry. */
export default function Logo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 8.5h10M7 12.25h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
      <path
        d="M11.75 15.4l2.2 2.1 3.8-4.6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
