import { AccountPicker } from "@/components/account-picker";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const db = await getDb();
  const users = await db.query<User>("SELECT id, name, email FROM users ORDER BY name");
  return (
    <main className="login">
      <h1>Ajaia Docs</h1>
      <p className="muted">
        Choose a demo account. There are no passwords. To see sharing from both sides, sign in as
        someone else in a private window.
      </p>
      <AccountPicker users={users} />
    </main>
  );
}
