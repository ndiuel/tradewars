import { cn } from "@/lib/utils";

export function ProfileAvatar({
  username,
  color,
  size = "md",
  className,
}: {
  username: string;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const initials = username
    .replace(/^Trader\s+/i, "")
    .slice(0, 2)
    .toUpperCase();
  const dimensions =
    size === "sm" ? "h-7 w-7 text-[10px]" : size === "lg" ? "h-12 w-12 text-sm" : "h-9 w-9 text-xs";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink-950",
        dimensions,
        className,
      )}
      style={{ backgroundColor: color }}
      aria-hidden
    >
      {initials || "TW"}
    </span>
  );
}
