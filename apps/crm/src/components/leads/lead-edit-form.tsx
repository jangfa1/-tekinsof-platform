import { CancelLink } from "@/components/edit-controls";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";

type LeadData = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  companyName: string | null;
  serviceInterest: string | null;
  message: string | null;
};

export function LeadEditForm({
  lead,
  services,
  action,
  errors,
}: {
  lead: LeadData;
  services: { slug: string; name: string }[];
  action: (formData: FormData) => Promise<void>;
  errors: Record<string, string | undefined>;
}) {
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="leadId" value={lead.id} />
      <Field id="edit-fullName" label="Nombre" error={errors.e_fullName}>
        <Input name="fullName" required defaultValue={lead.fullName} />
      </Field>
      <Field id="edit-phone" label="Teléfono" error={errors.e_phone}>
        <Input name="phone" type="tel" defaultValue={lead.phone ?? ""} />
      </Field>
      <Field id="edit-email" label="Correo" error={errors.e_email}>
        <Input name="email" type="email" defaultValue={lead.email ?? ""} />
      </Field>
      <Field id="edit-companyName" label="Empresa" error={errors.e_companyName}>
        <Input name="companyName" defaultValue={lead.companyName ?? ""} />
      </Field>
      <Field id="edit-serviceInterest" label="Servicio de interés" error={errors.e_serviceInterest}>
        <Select name="serviceInterest" defaultValue={lead.serviceInterest ?? ""}>
          <option value="">Sin especificar</option>
          {lead.serviceInterest && !services.some((s) => s.slug === lead.serviceInterest) ? (
            <option value={lead.serviceInterest}>{lead.serviceInterest}</option>
          ) : null}
          {services.map((service) => (
            <option key={service.slug} value={service.slug}>
              {service.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field id="edit-message" label="Mensaje" error={errors.e_message}>
          <Textarea name="message" defaultValue={lead.message ?? ""} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <Button type="submit">Guardar cambios</Button>
        <CancelLink href={`/leads/${lead.id}`} />
      </div>
    </form>
  );
}
