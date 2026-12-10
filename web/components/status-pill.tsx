import { cn } from "@/lib/utils";

const tones: Record<string, string> = {
  created: "border-white/15 bg-white/[0.04] text-white/60",
  registration_open: "border-lime-400/25 bg-lime-400/10 text-lime-300",
  active: "border-cyan-300/25 bg-cyan-300/10 text-cyan-300",
  ended: "border-amber-300/25 bg-amber-300/10 text-amber-200",
  results_submitted: "border-violet-300/25 bg-violet-300/10 text-violet-200",
  settled: "border-emerald-300/25 bg-emerald-300/10 text-emerald-200",
  cancelled: "border-coral-400/25 bg-coral-400/10 text-coral-400",
};

export function StatusPill({
  status,
  label,
  className,
}: {
  status: string;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]",
        tones[status] ?? tones.created,
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
