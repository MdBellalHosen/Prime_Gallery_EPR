"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { saveStaff } from "@/modules/access/staff.actions";
import type { ErrorKey } from "@/modules/system/result";

export type RoleOption = { id: string; name: string; allowed: boolean };
type Staff = { id: string; name: string; email: string; phone: string; roleId: string; active: boolean; self: boolean };

/** "Add staff" without `staff`, "Edit" with it. */
export function StaffButton({ roles, staff }: { roles: RoleOption[]; staff?: Staff }) {
  const t = useTranslations("staff");
  const tl = useTranslations("list");
  const [open, setOpen] = useState(false);
  return (
    <>
      {staff ? (
        <Button onClick={() => setOpen(true)} aria-label={tl("editName", { name: staff.name })}>
          {tl("edit")}
        </Button>
      ) : (
        <Button variant="primary" onClick={() => setOpen(true)}>
          <Plus size={20} aria-hidden />
          {t("add")}
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={staff ? t("editTitle", { name: staff.name }) : t("add")}>
        <StaffForm roles={roles} staff={staff} onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function StaffForm({ roles, staff, onDone }: { roles: RoleOption[]; staff?: Staff; onDone: () => void }) {
  const t = useTranslations("staff");
  const tf = useTranslations("form");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await saveStaff(staff?.id ?? null, {
          name: text("name"),
          email: text("email"),
          phone: text("phone"),
          password: text("password"),
          // Your own role and login cannot be changed here, so those boxes are locked.
          roleId: staff?.self ? staff.roleId : text("roleId"),
          active: staff?.self ? staff.active : form.has("active"),
        });
        if (result.ok) onDone();
        else {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <TextField label={t("name")} name="name" defaultValue={staff?.name} error={fields.name} autoComplete="off" required />
      <TextField
        label={t("email")}
        name="email"
        type="email"
        defaultValue={staff?.email}
        error={fields.email}
        autoComplete="off"
        required
      />
      <TextField
        label={t("phone")}
        name="phone"
        type="tel"
        inputMode="tel"
        defaultValue={staff?.phone}
        hint={t("optional")}
        error={fields.phone}
        autoComplete="off"
      />
      <SelectField
        label={t("role")}
        name="roleId"
        defaultValue={staff?.roleId ?? ""}
        error={fields.roleId}
        disabled={staff?.self}
        required
      >
        <option value="" disabled>
          {t("chooseRole")}
        </option>
        {roles.map((r) => (
          <option key={r.id} value={r.id} disabled={!r.allowed}>
            {r.name}
          </option>
        ))}
      </SelectField>
      <TextField
        label={t(staff ? "newPassword" : "password")}
        name="password"
        type="password"
        hint={t(staff ? "newPasswordHint" : "passwordHint")}
        error={fields.password}
        autoComplete="new-password"
        required={!staff}
      />
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" name="active" defaultChecked={staff?.active ?? true} disabled={staff?.self} />
        {t("canLogin")}
      </label>
      <ErrorAlert error={error} />
      <div className="flex justify-end gap-2.5">
        <Button onClick={onDone}>{tf("cancel")}</Button>
        <Button type="submit" variant="accent" disabled={busy}>
          {staff ? tf("save") : t("add")}
        </Button>
      </div>
    </form>
  );
}
