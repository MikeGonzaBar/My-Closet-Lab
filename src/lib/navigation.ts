import {
  Compass,
  History,
  Home,
  Shirt,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (pathname: string) => boolean;
}

export const SIDEBAR_NAV: readonly NavItem[] = [
  {
    href: "/",
    label: "Home",
    icon: Home,
    match: (pathname) => pathname === "/",
  },
  {
    href: "/closet",
    label: "My Closet",
    icon: Shirt,
    match: (pathname) => pathname.startsWith("/closet"),
  },
  {
    href: "/outfits",
    label: "Outfits",
    icon: Sparkles,
    match: (pathname) => pathname.startsWith("/outfits"),
  },
  {
    href: "/history",
    label: "History & Saved",
    icon: History,
    match: (pathname) => pathname.startsWith("/history"),
  },
  {
    href: "/discover",
    label: "Discover",
    icon: Compass,
    match: (pathname) => pathname.startsWith("/discover"),
  },
  {
    href: "/profile",
    label: "Profile & Settings",
    icon: UserRound,
    match: (pathname) => pathname.startsWith("/profile"),
  },
];

/** Five clean mobile tabs; History & Saved stays reachable in-page. */
export const MOBILE_NAV: readonly NavItem[] = [
  {
    href: "/",
    label: "Home",
    icon: Home,
    match: (pathname) => pathname === "/",
  },
  {
    href: "/closet",
    label: "Closet",
    icon: Shirt,
    match: (pathname) => pathname.startsWith("/closet"),
  },
  {
    href: "/outfits",
    label: "Outfits",
    icon: Sparkles,
    match: (pathname) => pathname.startsWith("/outfits"),
  },
  {
    href: "/discover",
    label: "Discover",
    icon: Compass,
    match: (pathname) => pathname.startsWith("/discover"),
  },
  {
    href: "/profile",
    label: "Profile",
    icon: UserRound,
    match: (pathname) => pathname.startsWith("/profile"),
  },
];

export function getSectionTitle(pathname: string): string {
  if (pathname === "/") return "Home";
  if (pathname === "/closet/new") return "Add item";
  if (pathname.startsWith("/closet/") && pathname.endsWith("/edit")) {
    return "Edit item";
  }
  if (pathname.startsWith("/closet")) return "My Closet";
  if (pathname === "/outfits/request") return "Custom request";
  if (pathname.startsWith("/outfits")) return "Outfits";
  if (pathname.startsWith("/history")) return "History & Saved";
  if (pathname.startsWith("/discover")) return "Discover";
  if (pathname.startsWith("/profile")) return "Profile & Settings";
  return "My Closet Lab";
}
