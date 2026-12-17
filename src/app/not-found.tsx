import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default async function NotFound() {
  const [t, tn] = await Promise.all([getTranslations("crash"), getTranslations("noAccess")]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-[28px] leading-tight font-bold">{t("notFound")}</h1>
      <Link href="/" className={buttonVariants({ variant: "primary" })}>
        {tn("home")}
      </Link>
    </main>
  );
}
