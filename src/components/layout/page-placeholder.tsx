import Link from "next/link";
import { ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

interface PagePlaceholderProps {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  planned: readonly string[];
  backHref: string;
  backLabel: string;
  primaryHref: string;
  primaryLabel: string;
}

/**
 * Honest, styled placeholder for screens scheduled in later Phase 1 slices.
 * Keeps every shell link working while the full workflows are still to come.
 */
export function PagePlaceholder({
  eyebrow,
  title,
  description,
  icon: Icon,
  planned,
  backHref,
  backLabel,
  primaryHref,
  primaryLabel,
}: PagePlaceholderProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12">
      <Link
        href={backHref}
        className="inline-flex w-fit items-center gap-1.5 rounded-[4px] text-label-md text-primary hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {backLabel}
      </Link>

      <section className="flex flex-col gap-5 rounded-[16px] border border-outline-variant bg-surface-container-lowest p-6 shadow-[var(--shadow-ambient)] sm:p-8">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-primary">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1.5">
          <span className="text-label-md text-secondary">{eyebrow}</span>
          <h1 className="text-headline-lg text-balance text-on-surface">
            {title}
          </h1>
          <p className="max-w-prose text-body-lg text-pretty text-on-surface-variant">
            {description}
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-[12px] border border-outline-variant bg-surface-container-low p-4">
          <span className="text-label-sm text-on-surface-variant">
            Planned for this screen
          </span>
          <ul className="flex flex-col gap-1.5">
            {planned.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-body-md text-on-surface"
              >
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-secondary"
                />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-outline-variant pt-4">
          <Link
            href={primaryHref}
            className={buttonVariants({ variant: "primary", size: "md" })}
          >
            {primaryLabel}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href={backHref}
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            {backLabel}
          </Link>
        </div>
      </section>
    </div>
  );
}
