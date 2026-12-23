import { Suspense } from "react";
import type { Metadata } from "next";
import {
  ItemForm,
  ItemFormFallback,
} from "@/components/closet/item-form";

export const metadata: Metadata = {
  title: "Add Clothing Item",
};

export default function NewItemPage() {
  return (
    <Suspense fallback={<ItemFormFallback />}>
      <ItemForm mode="create" />
    </Suspense>
  );
}
