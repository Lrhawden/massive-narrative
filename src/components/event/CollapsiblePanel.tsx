import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CollapsiblePanel({
  title,
  children,
  badge,
  className,
  contentClassName,
  id,
}: {
  title: ReactNode;
  children: ReactNode;
  badge?: ReactNode;
  className?: string;
  contentClassName?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(true);
  const generatedId = useId();
  const contentId = id ? `${id}-content` : `dashboard-panel-${generatedId}`;

  return (
    <section className={cn("panel p-5", className)} id={id}>
      <div className="flex min-h-10 items-center gap-3">
        <h2 className="min-w-0 flex-1 text-xl text-foreground">{title}</h2>
        {badge}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10 shrink-0"
          aria-label={open ? "Collapse panel" : "Expand panel"}
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown
            className={cn("size-5 transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </Button>
      </div>
      {open && (
        <div id={contentId} className={cn("mt-4", contentClassName)}>
          {children}
        </div>
      )}
    </section>
  );
}