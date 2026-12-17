"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { login } from "@/modules/access/account.actions";
import type { ErrorKey } from "@/modules/system/result";

export function LoginForm() {
  const t = useTranslations("login");
  const router = useRouter();
  const [error, setError] = useState<ErrorKey | null>(null);
  const [visible, setVisible] = useState(false);
  const [pending, start] = useTransition();

  function submit(form: FormData) {
    setError(null);
    start(async () => {
      try {
        const result = await login({
          identifier: String(form.get("identifier")),
          password: String(form.get("password")),
        });
        if (result.ok) router.replace("/");
        else setError(result.error);
      } catch {
        setError("network");
      }
    });
  }

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-5"
    >
      <TextField label={t("identifier")} name="identifier" autoComplete="username" required autoFocus />
      <TextField
        label={t("password")}
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        required
      />
      <label className="-mt-2 flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
        {t("showPassword")}
      </label>
      <ErrorAlert error={error} />
      <Button type="submit" variant="accent" size="large" disabled={pending}>
        {t("submit")}
      </Button>
    </form>
  );
}
