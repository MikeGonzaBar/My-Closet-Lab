import { updateMockDatabase } from "@/data/mock-store";
import type {
  GarmentMeasurement,
  ItemImage,
  ItemStatus,
  WardrobeItem,
} from "@/types/domain";

export interface SaveItemOptions {
  /** Inserts or replaces the primary image row when supplied. */
  image?: ItemImage;
  /**
   * Inserts or replaces the optional tag/care-label photo. Pass `null` to
   * remove existing non-primary photos; omit to leave them untouched.
   */
  tagImage?: ItemImage | null;
  /** Pass `null` to remove an existing measurement; omit to leave it untouched. */
  garmentMeasurement?: GarmentMeasurement | null;
}

function withStatus(
  item: WardrobeItem,
  status: ItemStatus,
  nowIso: string
): WardrobeItem {
  if (item.status === status) return item;
  return {
    ...item,
    status,
    archivedAt: status === "archived" ? nowIso : null,
    updatedAt: nowIso,
  };
}

export const closetRepository = {
  /** Soft-archives a piece so historical outfits remain intact. */
  archiveItem(itemId: string): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => {
      const exists = db.wardrobeItems.some((item) => item.id === itemId);
      if (!exists) return db;
      return {
        ...db,
        wardrobeItems: db.wardrobeItems.map((item) =>
          item.id === itemId ? withStatus(item, "archived", nowIso) : item
        ),
      };
    });
  },

  /** Restores an archived piece to `available`. */
  restoreItem(itemId: string): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => {
      const exists = db.wardrobeItems.some((item) => item.id === itemId);
      if (!exists) return db;
      return {
        ...db,
        wardrobeItems: db.wardrobeItems.map((item) =>
          item.id === itemId ? withStatus(item, "available", nowIso) : item
        ),
      };
    });
  },

  setItemStatus(itemId: string, status: ItemStatus): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => ({
      ...db,
      wardrobeItems: db.wardrobeItems.map((item) =>
        item.id === itemId ? withStatus(item, status, nowIso) : item
      ),
    }));
  },

  /**
   * Inserts or replaces a wardrobe piece plus its optional primary image and
   * garment measurement rows (used by the Add/Edit item form).
   */
  saveItem(item: WardrobeItem, options: SaveItemOptions = {}): void {
    updateMockDatabase((db) => {
      const existingIndex = db.wardrobeItems.findIndex(
        (candidate) => candidate.id === item.id
      );
      const wardrobeItems =
        existingIndex === -1
          ? [...db.wardrobeItems, item]
          : db.wardrobeItems.map((candidate) =>
              candidate.id === item.id ? item : candidate
            );

      let itemImages = db.itemImages;
      if (options.image) {
        const image = options.image;
        const imageIndex = itemImages.findIndex(
          (candidate) => candidate.id === image.id
        );
        itemImages =
          imageIndex === -1
            ? [...itemImages, image]
            : itemImages.map((candidate) =>
                candidate.id === image.id ? image : candidate
              );
      }

      if (options.tagImage === null) {
        itemImages = itemImages.filter(
          (candidate) =>
            !(candidate.itemId === item.id && !candidate.isPrimary)
        );
      } else if (options.tagImage) {
        const tagImage = options.tagImage;
        const tagIndex = itemImages.findIndex(
          (candidate) => candidate.id === tagImage.id
        );
        itemImages =
          tagIndex === -1
            ? [...itemImages, tagImage]
            : itemImages.map((candidate) =>
                candidate.id === tagImage.id ? tagImage : candidate
              );
      }

      let garmentMeasurements = db.garmentMeasurements;
      if (options.garmentMeasurement === null) {
        garmentMeasurements = garmentMeasurements.filter(
          (candidate) => candidate.itemId !== item.id
        );
      } else if (options.garmentMeasurement) {
        const measurement = options.garmentMeasurement;
        const measurementIndex = garmentMeasurements.findIndex(
          (candidate) => candidate.id === measurement.id
        );
        garmentMeasurements =
          measurementIndex === -1
            ? [...garmentMeasurements, measurement]
            : garmentMeasurements.map((candidate) =>
                candidate.id === measurement.id ? measurement : candidate
              );
      }

      return { ...db, wardrobeItems, itemImages, garmentMeasurements };
    });
  },
};
