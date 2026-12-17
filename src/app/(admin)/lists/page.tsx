import { redirect } from "next/navigation";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";

export default async function ListsPage() {
  redirect(can(await requireActor(), "categories.manage") ? "/lists/categories" : "/lists/brands");
}
