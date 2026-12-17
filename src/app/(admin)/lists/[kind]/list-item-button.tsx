"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ListItemDialog, type ChartOption, type ListItem } from "@/components/list-item-dialog";
import { Button } from "@/components/ui/button";
import type { ListEntity } from "@/modules/catalog/list-kinds";

type Props = { entity: ListEntity; item?: ListItem; name?: string; parents?: { id: string; name: string }[]; charts?: ChartOption[] };

export function ListItemButton({ entity, item, name, parents, charts }: Props) {
  const t = useTranslations("lists");
  const tl = useTranslations("list");
  const [open, setOpen] = useState(false);
  return (
    <>
      {item ? (
        <Button onClick={() => setOpen(true)} aria-label={tl("editName", { name: name ?? item.nameEn })}>
          {tl("edit")}
        </Button>
      ) : (
        <Button variant="primary" onClick={() => setOpen(true)}>
          <Plus size={20} aria-hidden />
          {t("add")}
        </Button>
      )}
      {open && (
        <ListItemDialog
          entity={entity}
          item={item}
          parents={parents}
          charts={charts}
          onClose={() => setOpen(false)}
          onSaved={() => setOpen(false)}
        />
      )}
    </>
  );
}
