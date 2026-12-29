import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getUser } from "@/lib/session";

export default async function RegisterPage() {
  if (await getUser()) redirect("/");
  return (
    <main className="login">
      <h1>Create your account</h1>
      <AuthForm mode="register" />
      <p className="muted">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </main>
  );
}
