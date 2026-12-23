import { Suspense } from "react";
import type { Metadata } from "next";
import { HomeDashboard } from "@/components/home/home-dashboard";

export const metadata: Metadata = {
  title: "Home",
};

function HomeFallback() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-28 pt-6 sm:px-6 lg:gap-10 lg:px-8 lg:py-9 lg:pb-12"
    >
      <div className="flex flex-col gap-2">
        <div className="h-4 w-56 rounded-[4px] bg-surface-container" />
        <div className="h-10 w-72 max-w-full rounded-[8px] bg-surface-container" />
        <div className="h-5 w-full max-w-xl rounded-[4px] bg-surface-container" />
      </div>
      <div className="flex flex-col gap-4">
        <div className="h-7 w-44 rounded-[6px] bg-surface-container" />
        <div className="h-[360px] w-full rounded-[16px] border border-outline-variant bg-surface-container-lowest" />
      </div>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
        <div className="h-[220px] rounded-[12px] border border-outline-variant bg-surface-container-lowest lg:col-span-5" />
        <div className="h-[220px] rounded-[12px] border border-outline-variant bg-surface-container-lowest lg:col-span-7" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeDashboard />
    </Suspense>
  );
}
