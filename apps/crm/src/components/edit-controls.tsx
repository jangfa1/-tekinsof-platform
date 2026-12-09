import Link from "next/link";
import type { ReactNode } from "react";

const linkButton =
  "inline-flex min-h-9 items-center rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm font-medium hover:bg-surface";

// A card whose data can switch to an edit form through the URL (?editar=<section>): the page
// stays a server component and the edit link works without JavaScript.
export function EditableCard({
  title,
  editHref,
  editing,
  children,
}: {
  title: string;
  /** Omit when the viewer may not edit. */
  editHref?: string;
  editing: boolean;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-background p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {editHref && !editing ? (
          <Link href={editHref} className={linkButton} aria-label={`Editar ${title.toLowerCase()}`}>
            Editar
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function CancelLink({ href }: { href: string }) {
  return (
    <Link href={href} className={linkButton}>
      Cancelar
    </Link>
  );
}

// Field errors travel as `e_<field>` query parameters.
export function fieldErrors(error: { message: string; fields?: Record<string, string> }) {
  const params: Record<string, string> = { error: error.message };
  for (const [field, message] of Object.entries(error.fields ?? {})) params[`e_${field}`] = message;
  return params;
}
