import { cn } from "@/lib/utils";

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "lime" | "cyan" | "coral";
  className?: string;
}) {
  const valueTone =
    tone === "lime"
      ? "text-lime-300"
      : tone === "cyan"
        ? "text-cyan-300"
        : tone === "coral"
          ? "text-coral-400"
          : "text-white";
  return (
    <div className={cn("panel p-4", className)}>
      <p className="label">{label}</p>
      <p className={cn("mono mt-2 text-2xl font-semibold tracking-tight", valueTone)}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-[11px] text-white/35">{hint}</p> : null}
    </div>
  );
}
