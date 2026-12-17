"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ErrorKey } from "@/modules/system/result";
import type { Plan, TrashEntity } from "@/modules/system/trash-rules";
import { previewDelete } from "@/modules/system/trash.actions";
import { DeleteDialog } from "./delete-dialog";

/** Delete for one record outside a list, with the same steps. `goTo` is the page after the delete. */
export function DeleteButton({ entity, id, name, goTo }: { entity: TrashEntity; id: string; name: string; goTo?: string }) {
  const t = useTranslations("list");
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  return (
    <>
      <Button
        variant="danger"
        disabled={busy}
        aria-label={t("deleteName", { name })}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const result = await previewDelete(entity, { ids: [id] });
              if (result.ok) setPlan(result.plan);
              else setError(result.error);
            } catch {
              setError("network");
            }
          })
        }
      >
        {t("delete")}
      </Button>
      <ErrorAlert error={error} />
      {plan && (
        <DeleteDialog
          entity={entity}
          scope={{ ids: [id] }}
          plan={plan}
          typeWord={false}
          onClose={() => setPlan(null)}
          onDeleted={() => {
            setPlan(null);
            if (goTo) router.push(goTo);
          }}
        />
      )}
    </>
  );
}
