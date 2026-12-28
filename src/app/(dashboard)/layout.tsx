import { Suspense, type ReactNode } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { MobileHeader } from "@/components/layout/mobile-header";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { createClient } from "@/lib/supabase/server";
import { connection } from "next/server";

async function AuthenticatedSidebar() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const metadata = user?.user_metadata ?? {};
  const displayName =
    (typeof metadata.display_name === "string" && metadata.display_name.trim()) ||
    user?.email?.split("@")[0] ||
    null;

  let pieceCount = 0;
  if (user) {
    const { count } = await supabase
      .from("wardrobe_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .neq("status", "archived");
    pieceCount = count ?? 0;
  }

  return (
    <AppSidebar initialDisplayName={displayName} pieceCount={pieceCount} />
  );
}

/** Static shell fallbacks so runtime pathname reads never block prerendering. */
function SidebarFallback() {
  return (
    <div
      aria-hidden="true"
      className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col justify-between border-r border-outline-variant bg-surface-container-low p-6 lg:flex"
    >
      <div className="flex flex-col gap-8">
        <div className="h-10 w-40 rounded-[8px] bg-surface-container" />
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-10 w-full rounded-[8px] bg-surface-container"
            />
          ))}
        </div>
      </div>
      <div className="h-10 w-32 rounded-[8px] bg-surface-container" />
    </div>
  );
}

function MobileHeaderFallback() {
  return (
    <div
      aria-hidden="true"
      className="sticky top-0 z-30 flex h-[53px] items-center justify-between border-b border-outline-variant bg-surface-container-low px-4 lg:hidden"
    >
      <div className="h-8 w-36 rounded-[8px] bg-surface-container" />
      <div className="h-8 w-24 rounded-full bg-surface-container" />
    </div>
  );
}

function MobileNavFallback() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 bottom-0 z-40 h-[65px] border-t border-outline-variant bg-surface-container-lowest pb-[env(safe-area-inset-bottom)] lg:hidden"
    />
  );
}

export default function DashboardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex min-h-dvh w-full bg-background">
      <StoreHydrator />
      <Suspense fallback={<SidebarFallback />}>
        <AuthenticatedSidebar />
      </Suspense>
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <Suspense fallback={<MobileHeaderFallback />}>
          <MobileHeader />
        </Suspense>
        <main className="flex-1">{children}</main>
        <Suspense fallback={<MobileNavFallback />}>
          <MobileBottomNav />
        </Suspense>
      </div>
    </div>
  );
}
