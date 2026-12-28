import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "relative isolate flex flex-col items-center justify-center overflow-hidden border border-white/10 bg-card/50 text-center backdrop-blur-md",
        compact ? "rounded-2xl py-12 px-4" : "rounded-3xl py-16 px-4",
        className
      )}
    >
      <p
        className={cn(
          "font-medium",
          compact ? "text-sm text-mute" : "text-base text-ink"
        )}
      >
        {title}
      </p>
      {description && <p className="mt-1 text-sm text-mute">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
