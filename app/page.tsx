import { Dashboard } from "@/components/dashboard";
import { getDb } from "@/lib/db";
import { listDocuments } from "@/lib/documents";
import { PAGE_SIZES } from "@/lib/page-sizes";
import { requireUserOrRedirect } from "@/lib/session";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function HomePage({ searchParams }: Props) {
  const user = await requireUserOrRedirect();
  // A mistyped address falls back to the first page instead of failing.
  const query = await searchParams;
  const page = Number(query.page);
  const list = await listDocuments(await getDb(), user.id, {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    pageSize: PAGE_SIZES.find((size) => size === Number(query.pageSize)) ?? PAGE_SIZES[0],
  });
  return <Dashboard user={user} list={list} />;
}
