"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function SupabaseCheckPage() {
  const [result, setResult] = useState<string>("Checking...");

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("todos")
      .select("id,title")
      .limit(5)
      .then(({ data, error }) => {
        if (error) {
          setResult(`Connection error: ${error.message}`);
          return;
        }
        setResult(
          data?.length
            ? data.map((todo) => `${todo.id}: ${todo.title}`).join("\n")
            : "Connected, but no rows returned."
        );
      });
  }, []);

  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="font-display text-headline-md">Supabase connection check</h1>
      <pre className="mt-5 whitespace-pre-wrap rounded-[8px] border border-outline-variant p-4">
        {result}
      </pre>
    </main>
  );
}
