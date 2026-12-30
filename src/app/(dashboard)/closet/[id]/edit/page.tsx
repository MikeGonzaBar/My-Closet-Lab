import { Suspense } from "react";
import type { Metadata } from "next";
import {
  ItemForm,
  ItemFormFallback,
} from "@/components/closet/item-form";

export const metadata: Metadata = {
  title: "Edit Clothing Item",
};

// Item ids are created at runtime, so there are no static params to prerender.
export const instant = false;

export default async function EditItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<ItemFormFallback />}>
      <ItemForm mode="edit" itemId={id} />
    </Suspense>
  );
}
