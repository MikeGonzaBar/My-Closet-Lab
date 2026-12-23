import { Suspense } from "react";
import type { Metadata } from "next";
import { OutfitsView } from "@/components/outfits/outfits-view";

export const metadata: Metadata = {
  title: "Outfits",
};

function OutfitsFallback() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12"
    >
      <div className="flex flex-col gap-2">
        <div className="h-4 w-56 rounded-[4px] bg-surface-container" />
        <div className="h-8 w-80 max-w-full rounded-[8px] bg-surface-container" />
      </div>
      <div className="flex gap-2">
        <div className="h-8 w-56 rounded-full bg-surface-container" />
        <div className="h-8 w-48 rounded-full bg-surface-container" />
      </div>
      <div className="h-[420px] w-full rounded-[16px] border border-outline-variant bg-surface-container-lowest" />
    </div>
  );
}

export default function OutfitsPage() {
  return (
    <Suspense fallback={<OutfitsFallback />}>
      <OutfitsView />
    </Suspense>
  );
}
