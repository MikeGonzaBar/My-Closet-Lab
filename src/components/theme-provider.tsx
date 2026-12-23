"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

function ColorSchemeMetaSync() {
  const { resolvedTheme } = useTheme();

  React.useEffect(() => {
    const scheme = resolvedTheme === "dark" ? "dark" : "light";
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]'
    );
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "color-scheme";
      document.head.appendChild(meta);
    }
    meta.content = scheme;
  }, [resolvedTheme]);

  return null;
}

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
      storageKey="mcl-theme"
      {...props}
    >
      <ColorSchemeMetaSync />
      {children}
    </NextThemesProvider>
  );
}
