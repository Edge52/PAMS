import { redirect } from "next/navigation";
import { PASSWORD_RULE } from "@/lib/auth/password-policy";
import { Field, Input } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthCard } from "../../login/auth-card";
import { changeOwnPassword, signOut } from "../../login/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a new password" };

/** Shown instead of every other page while the account has a temporary password (lib/auth/password-change). */
export default async function NewPasswordPage() {
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  if (!me.mustChangePassword) redirect("/account");
  return (
    <AuthCard title="Choose a new password" subtitle={`Signed in as ${me.email}`}>
      <p className="mb-4 text-sm text-muted">You signed in with a temporary password. Choose your own before you go on.</p>
      <ActionForm action={changeOwnPassword} className="space-y-4">
        <Field label="Temporary password"><Input type="password" name="current" required autoComplete="current-password" /></Field>
        <Field label="New password" hint={PASSWORD_RULE}><Input type="password" name="password" required autoComplete="new-password" /></Field>
        <Field label="New password again"><Input type="password" name="confirm" required autoComplete="new-password" /></Field>
        <SubmitButton className="w-full" pendingLabel="Saving…">Save new password</SubmitButton>
      </ActionForm>
      <form action={signOut} className="mt-4 text-center">
        <button type="submit" className="text-sm text-muted underline">Sign out</button>
      </form>
    </AuthCard>
  );
}
