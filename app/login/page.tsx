import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getUser } from "@/lib/session";

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return (
    <main className="login">
      <h1>Sign in to Ajaia Docs</h1>
      <AuthForm mode="login" />
      <p className="muted">
        New here? <Link href="/register">Create an account</Link>
      </p>
    </main>
  );
}
