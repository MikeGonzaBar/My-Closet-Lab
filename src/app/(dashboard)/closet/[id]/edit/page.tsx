import { Suspense } from "react";
import type { Metadata } from "next";
import {
  ItemForm,
  ItemFormFallback,
} from "@/components/closet/item-form";
import { MOCK_ITEM_IDS } from "@/data/seed";

export const metadata: Metadata = {
  title: "Edit Clothing Item",
};

export function generateStaticParams() {
  return MOCK_ITEM_IDS.map((id) => ({ id }));
}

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
