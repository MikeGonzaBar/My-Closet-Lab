import type { Metadata } from "next";
import { CustomRequestView } from "@/components/outfits/custom-request-view";

export const metadata: Metadata = {
  title: "Custom Outfit Request",
};

export default function OutfitsRequestPage() {
  return <CustomRequestView />;
}
