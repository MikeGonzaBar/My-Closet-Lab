import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ClosetView } from "@/components/closet/closet-view";
import type { ClosetItemRow } from "@/features/closet/live-mappers";
import { withSignedClosetRows } from "@/lib/storage/closet-images";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "My Closet",
};

function ClosetFallback() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12"
    >
      <div className="flex flex-col gap-2">
        <div className="h-8 w-40 rounded-[8px] bg-surface-container" />
        <div className="h-4 w-64 rounded-[4px] bg-surface-container" />
      </div>
      <div className="h-[118px] w-full rounded-[12px] border border-outline-variant bg-surface-container-low" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="aspect-[3/4] rounded-[12px] border border-outline-variant bg-surface-container-low"
          />
        ))}
      </div>
    </div>
  );
}

async function ClosetLoader() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialRows: ClosetItemRow[] | undefined;
  if (user) {
    const { data, error } = await supabase
      .from("wardrobe_items")
      .select("*, item_images(*), garment_measurements(*)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      initialRows = (await withSignedClosetRows(
        supabase,
        data as Record<string, unknown>[]
      )) as unknown as ClosetItemRow[];
    }
  }

  return <ClosetView initialRows={initialRows} />;
}

export default function ClosetPage() {
  return (
    <Suspense fallback={<ClosetFallback />}>
      <ClosetLoader />
    </Suspense>
  );
}
