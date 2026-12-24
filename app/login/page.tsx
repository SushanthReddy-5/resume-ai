"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createClient } from "@/utils/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") || "").trim();
    const password = String(fields.get("password") || "");
    setError("");
    setNotice("");
    if (!email || !password) return setError("Enter your email and password.");
    if (register && fields.get("confirm") !== password)
      return setError("The passwords do not match.");
    setBusy(true);
    try {
      const { auth } = createClient();
      const result = register
        ? await auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin + "/" },
          })
        : await auth.signInWithPassword({ email, password });
      if (result.error) {
        if (result.error.status === 429)
          setError("Too many attempts. Please wait and try again.");
        else if (result.error.code === "email_not_confirmed")
          setError("Confirm your email before signing in.");
        else
          setError(
            register
              ? "Could not create your account. Check your email and password or try signing in."
              : "Sign-in failed. Check your email and password and try again.",
          );
        return;
      }
      if (!result.data.session) {
        setNotice(
          "Check your inbox for a confirmation link. If you already have an account, sign in.",
        );
        setRegister(false);
        return;
      }
      // Always let the server determine access. Login never starts checkout.
      const response = await fetch("/api/subscription/status", {
        cache: "no-store",
      }).catch(() => null);
      const status = response?.ok
        ? await response.json().catch(() => null)
        : null;
      router.replace(status?.hasAccess === true ? "/job-hunter" : "/");
      router.refresh();
    } catch {
      setError("Unable to connect to the sign-in service. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "mt-2 w-full rounded-xl border border-slate-600 bg-slate-950 p-3 outline-offset-4 focus:outline-blue-400";
  return (
    <main className="min-h-screen bg-[#080b14] text-slate-100 px-5 py-10 grid place-items-center">
      <section className="w-full max-w-md">
        <Link className="text-2xl font-bold" href="/">
          Resume<span className="text-blue-400">AI</span>
        </Link>
        <div className="mt-8 rounded-2xl border border-slate-700 bg-[#111827] p-6 sm:p-8">
          <h1 className="text-3xl font-bold">
            {register ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {register
              ? "Use your email to get started."
              : "Sign in with the email connected to your ResumeAI account."}
          </p>
          <form
            className="mt-6 space-y-5"
            onSubmit={submit}
            key={String(register)}
          >
            <label className="block">
              Email address
              <input
                className={field}
                type="email"
                name="email"
                autoComplete="username"
                maxLength={254}
                required
              />
            </label>
            <label className="block">
              Password
              <input
                className={field}
                type="password"
                name="password"
                autoComplete={register ? "new-password" : "current-password"}
                minLength={register ? 8 : undefined}
                required
              />
            </label>
            {register && (
              <label className="block">
                Confirm password
                <input
                  className={field}
                  type="password"
                  name="confirm"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
            )}
            {error && (
              <p role="alert" className="text-rose-300">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sky-200">
                {notice}
              </p>
            )}
            <button
              disabled={busy}
              className="w-full rounded-xl bg-blue-600 p-3 font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
            </button>
          </form>
          <button
            disabled={busy}
            className="mt-5 text-sm text-blue-300 underline"
            onClick={() => {
              setRegister(!register);
              setError("");
              setNotice("");
            }}
          >
            {register ? "Already registered? Sign in" : "Create a free account"}
          </button>
        </div>
        <Link href="/" className="mt-6 inline-block text-slate-300">
          ← Back to home
        </Link>
      </section>
    </main>
  );
}
