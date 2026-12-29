import { Dashboard } from "@/components/dashboard";
import { getDb } from "@/lib/db";
import { listDocuments } from "@/lib/documents";
import { requireUserOrRedirect } from "@/lib/session";

export default async function HomePage() {
  const user = await requireUserOrRedirect();
  return <Dashboard user={user} documents={await listDocuments(await getDb(), user.id)} />;
}
