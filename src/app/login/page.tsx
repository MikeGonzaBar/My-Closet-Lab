"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("alex.rivera@example.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const signIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError("Enter your email and password.");
      return;
    }
    setError(null);
    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) {
      setError(signInError.message);
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-md rounded-[16px] border border-outline-variant bg-surface-container-lowest p-6 shadow-[0_2px_8px_rgba(33,26,17,0.06)] sm:p-8">
        <BrandMark size="lg" subtitle="Private wardrobe" />
        <div className="mt-8">
          <p className="text-label-md text-secondary">Welcome back</p>
          <h1 className="mt-1 font-display text-headline-md text-on-surface">
            Sign in to My Closet Lab
          </h1>
        </div>

        <form onSubmit={signIn} className="mt-6 grid gap-4">
          <label className="grid gap-1.5 text-label-md">
            Email
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
            />
          </label>
          <label className="grid gap-1.5 text-label-md">
            Password
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
            />
          </label>
          {error ? (
            <p role="alert" className="text-body-sm text-error">
              {error}
            </p>
          ) : null}
          <Button type="submit">Sign in</Button>
        </form>

        <button
          type="button"
          onClick={() => router.push("/")}
          className="mt-4 w-full cursor-pointer rounded-[8px] border border-outline-variant px-3 py-2.5 text-label-lg text-primary"
        >
          Continue with demo session
        </button>
        <p className="mt-5 text-center text-body-sm text-on-surface-variant">
          Need an account?{" "}
          <Link
            href="/register"
            className="text-primary hover:underline hover:underline-offset-4"
          >
            Register
          </Link>
        </p>
      </section>
    </main>
  );
}
