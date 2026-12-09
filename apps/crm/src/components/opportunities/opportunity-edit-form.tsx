import { CancelLink } from "@/components/edit-controls";
import { Button, Field, Input, Select } from "@/components/ui";

type OpportunityData = {
  id: string;
  title: string;
  amountCents: number;
  currency: string;
  expectedCloseOn: string | null;
  companyId: string | null;
  contactId: string | null;
};

// "12345" cents → "123.45" for the amount input; integer arithmetic only.
const toDecimal = (cents: number) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

export function OpportunityEditForm({
  opportunity,
  companies,
  contacts,
  action,
  errors,
}: {
  opportunity: OpportunityData;
  companies: { id: string; name: string }[];
  contacts: { id: string; name: string; companyName: string | null }[];
  action: (formData: FormData) => Promise<void>;
  errors: Record<string, string | undefined>;
}) {
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="opportunityId" value={opportunity.id} />
      <div className="sm:col-span-2">
        <Field id="edit-title" label="Título" error={errors.e_title}>
          <Input name="title" required defaultValue={opportunity.title} />
        </Field>
      </div>
      <Field
        id="edit-amount"
        label="Monto"
        help="Por ejemplo: 12500.00"
        error={errors.e_amountCents}
      >
        <Input
          name="amount"
          inputMode="decimal"
          defaultValue={toDecimal(opportunity.amountCents)}
          className="tabular-nums"
        />
      </Field>
      <Field id="edit-currency" label="Moneda" error={errors.e_currency}>
        <Select name="currency" defaultValue={opportunity.currency}>
          <option value="PEN">Soles (S/)</option>
          <option value="USD">Dólares (US$)</option>
        </Select>
      </Field>
      <Field id="edit-company" label="Empresa" error={errors.e_companyId}>
        <Select name="companyId" defaultValue={opportunity.companyId ?? ""}>
          <option value="">Sin empresa</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="edit-contact" label="Contacto" error={errors.e_contactId}>
        <Select name="contactId" defaultValue={opportunity.contactId ?? ""}>
          <option value="">Sin contacto</option>
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.name}
              {contact.companyName ? ` — ${contact.companyName}` : ""}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="edit-close" label="Cierre esperado" error={errors.e_expectedCloseOn}>
        <Input
          name="expectedCloseOn"
          type="date"
          defaultValue={opportunity.expectedCloseOn ?? ""}
        />
      </Field>
      <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
        <Button type="submit">Guardar cambios</Button>
        <CancelLink href={`/oportunidades/${opportunity.id}`} />
      </div>
    </form>
  );
}
