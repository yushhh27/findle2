import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiPost } from "@/lib/api";
import { LOGO_FULL, errorMessage, qk, useMe } from "@/lib/app";
import { beginSession } from "@/lib/session";
import type { UserOut } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/Layout";

function AuthFrame({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-page">
      <div className="mx-auto grid min-h-screen max-w-6xl lg:grid-cols-2">
        <aside className="hidden flex-col justify-between bg-white p-10 lg:flex border-r border-line">
          <BrandMark />
          <div>
            <img src={LOGO_FULL} alt="FINXPLORE 2027" className="h-56 w-56 object-contain" />
            <h2 className="mt-4 text-3xl font-extrabold text-brand">FINXplore presents FINDLE</h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-ink">
              <li>• 45 days · one main puzzle + one bonus puzzle each day</li>
              <li>• Six guesses · fewer guesses, more points</li>
              <li>• New puzzle every midnight IST</li>
            </ul>
          </div>
          <p className="text-xs text-slate-ink">FINXplore presents FINDLE</p>
        </aside>
        <main className="flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-md">
            <div className="mb-6 lg:hidden"><BrandMark /></div>
            <div className="rounded-2xl border border-line bg-white p-6 shadow-[0_8px_30px_rgba(18,59,99,0.06)] md:p-8">
              <h1 className="text-2xl font-extrabold text-ink">{title}</h1>
              <p className="mt-1 text-sm text-slate-ink">{subtitle}</p>
              <div className="mt-6">{children}</div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

function useAuthSubmit(path: string) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [params] = useSearchParams();
  return useMutation({
    mutationFn: (body: Record<string, string>) => apiPost<UserOut>(path, body),
    onSuccess: (user) => {
      beginSession();
      qc.setQueryData(qk.me, user);
      const next = params.get("next");
      const safe = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
      nav(safe ?? (user.role === "admin" ? "/admin" : "/dashboard"), { replace: true });
    },
  });
}

export function Login() {
  const { data: me } = useMe();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const m = useAuthSubmit("/v1/auth/login");
  if (me) return <Navigate to={me.role === "admin" ? "/admin" : "/dashboard"} replace />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate({ email, password });
  };
  return (
    <AuthFrame title="Welcome back" subtitle="Sign in to play today's FINDLE.">
      <form onSubmit={submit} className="space-y-4" data-testid="login-form">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="login-password-input" />
        </div>
        {m.isError && <p data-testid="login-error" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(m.error)}</p>}
        <Button type="submit" className="h-11 w-full bg-orange text-white hover:bg-orange/90" disabled={m.isPending} data-testid="login-submit-button">
          {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
        </Button>
        <p className="text-center text-sm text-slate-ink">
          New to FINDLE? <Link to="/register" className="font-semibold text-brand hover:underline" data-testid="go-register-link">Create an account</Link>
        </p>
      </form>
    </AuthFrame>
  );
}

export function Register() {
  const { data: me } = useMe();
  const [form, setForm] = useState({ name: "", email: "", college: "", password: "", confirm: "" });
  const [localErr, setLocalErr] = useState("");
  const m = useAuthSubmit("/v1/auth/register");
  if (me) return <Navigate to={me.role === "admin" ? "/admin" : "/dashboard"} replace />;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form.password.length < 8) return setLocalErr("Password must be at least 8 characters.");
    if (form.password !== form.confirm) return setLocalErr("Passwords do not match.");
    setLocalErr("");
    m.mutate({ name: form.name, email: form.email, college: form.college, password: form.password });
  };
  const fields: { k: keyof typeof form; label: string; type: string; auto: string }[] = [
    { k: "name", label: "Full name", type: "text", auto: "name" },
    { k: "email", label: "College email", type: "email", auto: "email" },
    { k: "college", label: "College / Institution", type: "text", auto: "organization" },
    { k: "password", label: "Password (min. 8 characters)", type: "password", auto: "new-password" },
    { k: "confirm", label: "Confirm password", type: "password", auto: "new-password" },
  ];
  return (
    <AuthFrame title="Join FINDLE" subtitle="Register to compete in FINDLE, the FINXplore daily finance word challenge.">
      <form onSubmit={submit} className="space-y-4" data-testid="register-form">
        {fields.map((f) => (
          <div key={f.k} className="space-y-1.5">
            <Label htmlFor={f.k}>{f.label}</Label>
            <Input id={f.k} type={f.type} autoComplete={f.auto} required value={form[f.k]} onChange={set(f.k)} data-testid={`register-${f.k}-input`} />
          </div>
        ))}
        {(localErr || m.isError) && (
          <p data-testid="register-error" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{localErr || errorMessage(m.error)}</p>
        )}
        <Button type="submit" className="h-11 w-full bg-orange text-white hover:bg-orange/90" disabled={m.isPending} data-testid="register-submit-button">
          {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create account
        </Button>
        <p className="text-center text-sm text-slate-ink">
          Already registered? <Link to="/login" className="font-semibold text-brand hover:underline" data-testid="go-login-link">Sign in</Link>
        </p>
      </form>
    </AuthFrame>
  );
}
