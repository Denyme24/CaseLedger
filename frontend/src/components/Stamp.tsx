import { ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import type { CitationStatus } from "@/utils/api";

export const STATUS_META: Record<
  CitationStatus,
  { label: string; text: string; bg: string; border: string; icon: typeof ShieldCheck }
> = {
  VERIFIED: {
    label: "Verified",
    text: "text-verified",
    bg: "bg-verified",
    border: "border-verified",
    icon: ShieldCheck,
  },
  UNVERIFIED: {
    label: "Unverified",
    text: "text-unverified",
    bg: "bg-unverified",
    border: "border-unverified",
    icon: ShieldAlert,
  },
  FABRICATED: {
    label: "Fabricated",
    text: "text-fabricated",
    bg: "bg-fabricated",
    border: "border-fabricated",
    icon: ShieldX,
  },
};

/** The mark a ledger entry carries once its citation has been checked. */
export default function Stamp({
  status,
  className = "",
}: {
  status: CitationStatus;
  className?: string;
}) {
  const s = STATUS_META[status] ?? STATUS_META.UNVERIFIED;
  const Icon = s.icon;
  return (
    <span className={`stamp ${s.text} ${className}`}>
      <Icon className="h-3.5 w-3.5" strokeWidth={2} />
      {s.label}
    </span>
  );
}
