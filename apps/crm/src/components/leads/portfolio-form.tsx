import type { UserRow } from "@tekinsof/core/users/users";
import { Button, Card, Field, Select } from "@/components/ui";
import { assignees } from "./reassign-form";

export type Portfolio = { leads: number; opportunities: number };

export const portfolioText = (p: Portfolio | undefined) =>
  p && (p.leads || p.opportunities)
    ? `${p.leads} lead${p.leads === 1 ? "" : "s"} · ${p.opportunities} oport.`
    : "—";

// "A seller leaves": moves everything one person holds to another in one step. Inactive people
// stay in the "De" list while they still own work, so nothing is left orphaned.
export function PortfolioCard({
  action,
  users,
  portfolios,
  error,
}: {
  action: (formData: FormData) => Promise<void>;
  users: UserRow[];
  portfolios: Record<string, Portfolio>;
  error?: string;
}) {
  const holders = users.filter((user) => {
    const p = portfolios[user.id];
    return p && (p.leads > 0 || p.opportunities > 0);
  });
  return (
    <Card title="Reasignar cartera">
      <p className="mb-4 text-sm text-fg-muted">
        Si alguien del equipo se retira, pasa sus leads y oportunidades abiertas (con sus
        cotizaciones aún no enviadas) a otra persona. Hazlo antes o después de desactivarlo.
      </p>
      {holders.length === 0 ? (
        <p className="text-sm text-fg-muted">Nadie tiene leads ni oportunidades abiertas.</p>
      ) : (
        <form action={action} className="grid gap-4 md:grid-cols-3 md:items-end">
          <Field id="fromUserId" label="De">
            <Select name="fromUserId" required defaultValue="">
              <option value="" disabled>
                Elige a quién
              </option>
              {holders.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {user.isActive ? "" : " (inactivo)"} — {portfolioText(portfolios[user.id])}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="portfolioTo" label="Para" error={error}>
            <Select name="toUserId" required defaultValue="">
              <option value="" disabled>
                Elige un vendedor
              </option>
              {assignees(users).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit">Reasignar cartera</Button>
        </form>
      )}
    </Card>
  );
}
