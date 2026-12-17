"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card } from "@/components/ui/card";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { PERMISSION_GROUPS, type PermissionGroup } from "@/modules/access/permissions";
import { saveRole } from "@/modules/access/roles.actions";
import type { ErrorKey } from "@/modules/system/result";

type Props = {
  role: { id: string | null; nameEn: string; nameBn: string; maxDiscount: number; permissions: string[] };
  /** Permissions this user may give. `null` means all of them. */
  grantable: string[] | null;
  locked: boolean;
};

export function RoleForm({ role, grantable, locked }: Props) {
  const t = useTranslations("roles");
  const tp = useTranslations("permission");
  const tg = useTranslations("permissionGroup");
  const tf = useTranslations("form");
  const router = useRouter();
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  function submit(form: FormData) {
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await saveRole(role.id, {
          nameEn: String(form.get("nameEn")),
          nameBn: String(form.get("nameBn")),
          maxDiscount: String(form.get("maxDiscount") ?? "0"),
          permissions: form.getAll("permission").map(String),
        });
        if (result.ok) router.push("/roles");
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
      className="flex flex-col gap-4.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <fieldset disabled={locked} className="contents">
        <Card>
          {(locked || grantable) && <p className="text-muted">{t(locked ? "adminNote" : "limitNote")}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("nameEn")} name="nameEn" defaultValue={role.nameEn} error={fields.nameEn} required />
            <TextField label={t("nameBn")} name="nameBn" defaultValue={role.nameBn} lang="bn" />
            {!locked && (
              <TextField
                label={t("maxDiscount")}
                name="maxDiscount"
                inputMode="numeric"
                defaultValue={role.maxDiscount}
                hint={t("maxDiscountHint")}
                error={fields.maxDiscount}
                autoComplete="off"
              />
            )}
          </div>
        </Card>
        <div className="grid gap-4.5 md:grid-cols-2 2xl:grid-cols-4">
          {(Object.keys(PERMISSION_GROUPS) as PermissionGroup[]).map((group) => (
            <Card key={group}>
              <fieldset>
                <legend className="mb-2 text-lg font-bold">{tg(group)}</legend>
                {PERMISSION_GROUPS[group].map((p) => (
                  <label key={p} className="flex min-h-11 items-center gap-3 has-disabled:opacity-60">
                    <input
                      type="checkbox"
                      name="permission"
                      value={p}
                      defaultChecked={locked || role.permissions.includes(p)}
                      disabled={grantable !== null && !grantable.includes(p)}
                    />
                    {tp(p)}
                  </label>
                ))}
              </fieldset>
            </Card>
          ))}
        </div>
      </fieldset>
      <ErrorAlert error={error} />
      <div className="flex justify-end gap-2.5">
        <Link href="/roles" className={buttonVariants()}>
          {locked ? t("back") : tf("cancel")}
        </Link>
        {!locked && (
          <Button type="submit" variant="accent" disabled={busy}>
            {role.id ? tf("save") : t("add")}
          </Button>
        )}
      </div>
    </form>
  );
}
