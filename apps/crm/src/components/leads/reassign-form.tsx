import type { UserRow } from "@tekinsof/core/users/users";
import { Button, Field, Select } from "@/components/ui";

// People who can own leads: active Ventas and Gerencia users.
export function assignees(users: UserRow[]): UserRow[] {
  return users.filter(
    (user) => user.isActive && (user.role === "ventas" || user.role === "gerencia"),
  );
}

// Server-rendered: with `leadId` it posts that lead; without it, the list's checkboxes join the
// form through their `form="reasignar"` attribute (no client JavaScript needed).
export function ReassignForm({
  action,
  users,
  currentOwnerId,
  leadId,
  error,
  label = "Reasignar a",
  submitLabel = "Reasignar",
  hidden = {},
}: {
  hidden?: Record<string, string>;
  action: (formData: FormData) => Promise<void>;
  users: UserRow[];
  currentOwnerId?: string | null;
  leadId?: string;
  error?: string;
  label?: string;
  submitLabel?: string;
}) {
  const options = assignees(users).filter((user) => user.id !== currentOwnerId);
  return (
    <form
      id={leadId ? undefined : "reasignar"}
      action={action}
      className="flex flex-wrap items-end gap-3"
    >
      {leadId ? <input type="hidden" name="leadIds" value={leadId} /> : null}
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Field id="toUserId" label={label} error={error}>
        <Select name="toUserId" required defaultValue="">
          <option value="" disabled>
            Elige un vendedor
          </option>
          {options.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
              {user.role === "gerencia" ? " (Gerencia)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" variant="ghost">
        {submitLabel}
      </Button>
    </form>
  );
}
