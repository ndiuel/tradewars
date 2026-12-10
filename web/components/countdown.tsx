"use client";

import { useEffect, useState } from "react";

export function Countdown({
  target,
  prefix,
  className,
}: {
  target: number;
  prefix?: string;
  className?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const delta = target - now;
  if (delta <= 0) {
    return <span className={className}>{prefix ? `${prefix} ` : ""}closed</span>;
  }
  const seconds = Math.floor(delta / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const label =
    days > 0
      ? `${days}d ${hours}h`
      : hours > 0
        ? `${hours}h ${minutes}m`
        : `${minutes}m ${secs}s`;
  return (
    <span className={className}>
      {prefix ? `${prefix} ` : ""}
      {label}
    </span>
  );
}
