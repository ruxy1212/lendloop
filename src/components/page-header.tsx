import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description: string;
  badge?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  badge,
  action,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 border-b border-line/60 pb-5 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-3xl text-ink">{title}</h1>
          {badge}
        </div>
        <p className="mt-1 text-xs text-mute sm:text-sm">{description}</p>
      </div>
      {action}
    </div>
  );
}
