"use client";

import { memo } from "react";
import { ChevronDown } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  MEASUREMENT_FIELDS,
  SUBCATEGORY_SUGGESTIONS,
  type ErrorKey,
  type FormErrors,
  type ItemDraft,
  type MeasurementDraft,
  type MeasurementField,
} from "@/components/closet/item-form-types";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  FORMALITY_LABELS,
  SEASON_LABELS,
  STATUS_META,
} from "@/lib/catalog";
import { cn } from "@/lib/utils";
import {
  FORMALITIES,
  ITEM_STATUSES,
  SEASONS,
  UNITS,
  type Formality,
  type ItemCategory,
  type ItemStatus,
  type Season,
  type Unit,
} from "@/types/domain";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-label-sm text-error">
      {message}
    </p>
  );
}

interface EssentialDetailsSectionProps {
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  errors: Pick<
    FormErrors,
    "name" | "subcategory" | "color" | "brand" | "size"
  >;
  onUpdateDraft: (patch: Partial<ItemDraft>, clearErrorKey?: ErrorKey) => void;
}

export const EssentialDetailsSection = memo(function EssentialDetailsSection({
  name,
  category,
  subcategory,
  color,
  brand,
  size,
  errors,
  onUpdateDraft,
}: EssentialDetailsSectionProps) {
  return (
    <section
      aria-labelledby="essential-details-heading"
      className="flex flex-col gap-5 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-5 shadow-[var(--shadow-ambient)] sm:p-6"
    >
      <h2
        id="essential-details-heading"
        className="text-title-lg text-on-surface"
      >
        Essential details
      </h2>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="item-name" className="text-label-md text-on-surface">
          Item name
        </label>
        <Input
          id="item-name"
          type="text"
          value={name}
          onChange={(event) =>
            onUpdateDraft({ name: event.target.value }, "name")
          }
          placeholder="e.g. Oatmeal waffle henley"
          autoComplete="off"
          className="h-11"
          aria-required="true"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "item-name-error" : undefined}
        />
        <FieldError id="item-name-error" message={errors.name} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="item-category"
            className="text-label-md text-on-surface"
          >
            Category
          </label>
          <Select
            id="item-category"
            value={category}
            onChange={(event) =>
              onUpdateDraft({
                category: event.target.value as ItemCategory,
              })
            }
            className="h-11"
          >
            {CATEGORY_ORDER.map((option) => (
              <option key={option} value={option}>
                {CATEGORY_LABELS[option]}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="item-subcategory"
            className="text-label-md text-on-surface"
          >
            Subcategory
          </label>
          <Input
            id="item-subcategory"
            type="text"
            list="item-subcategory-options"
            value={subcategory}
            onChange={(event) =>
              onUpdateDraft({ subcategory: event.target.value }, "subcategory")
            }
            placeholder="e.g. Jacket or Cardigan"
            autoComplete="off"
            className="h-11"
            aria-required="true"
            aria-invalid={Boolean(errors.subcategory)}
            aria-describedby={
              errors.subcategory ? "item-subcategory-error" : undefined
            }
          />
          <datalist id="item-subcategory-options">
            {SUBCATEGORY_SUGGESTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          <FieldError
            id="item-subcategory-error"
            message={errors.subcategory}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-color" className="text-label-md text-on-surface">
            Primary color
          </label>
          <Input
            id="item-color"
            type="text"
            value={color}
            onChange={(event) =>
              onUpdateDraft({ color: event.target.value }, "color")
            }
            placeholder="e.g. Washed Indigo"
            autoComplete="off"
            className="h-11"
            aria-required="true"
            aria-invalid={Boolean(errors.color)}
            aria-describedby={errors.color ? "item-color-error" : undefined}
          />
          <FieldError id="item-color-error" message={errors.color} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-brand" className="text-label-md text-on-surface">
            Brand
          </label>
          <Input
            id="item-brand"
            type="text"
            value={brand}
            onChange={(event) =>
              onUpdateDraft({ brand: event.target.value }, "brand")
            }
            placeholder="e.g. Levi's"
            autoComplete="off"
            className="h-11"
            aria-required="true"
            aria-invalid={Boolean(errors.brand)}
            aria-describedby={errors.brand ? "item-brand-error" : undefined}
          />
          <FieldError id="item-brand-error" message={errors.brand} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="item-size" className="text-label-md text-on-surface">
            Size label
          </label>
          <Input
            id="item-size"
            type="text"
            value={size}
            onChange={(event) =>
              onUpdateDraft({ size: event.target.value }, "size")
            }
            placeholder="e.g. M or 32×30"
            autoComplete="off"
            className="h-11 font-mono text-[13px]"
            aria-required="true"
            aria-invalid={Boolean(errors.size)}
            aria-describedby={errors.size ? "item-size-error" : undefined}
          />
          <FieldError id="item-size-error" message={errors.size} />
        </div>
      </div>
    </section>
  );
});

interface StylingAvailabilitySectionProps {
  seasons: Season[];
  formality: Formality;
  status: ItemStatus;
  seasonsError?: string;
  onToggleSeason: (season: Season) => void;
  onUpdateDraft: (patch: Partial<ItemDraft>) => void;
}

export const StylingAvailabilitySection = memo(
  function StylingAvailabilitySection({
    seasons,
    formality,
    status,
    seasonsError,
    onToggleSeason,
    onUpdateDraft,
  }: StylingAvailabilitySectionProps) {
    return (
      <section
        aria-labelledby="styling-heading"
        className="flex flex-col gap-5 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-5 shadow-[var(--shadow-ambient)] sm:p-6"
      >
        <h2 id="styling-heading" className="text-title-lg text-on-surface">
          Styling &amp; availability
        </h2>

        <div className="flex flex-col gap-2">
          <span
            id="item-seasons-label"
            className="text-label-md text-on-surface"
          >
            Seasons
          </span>
          <div
            role="group"
            aria-labelledby="item-seasons-label"
            aria-describedby={seasonsError ? "item-seasons-error" : undefined}
            className="flex flex-wrap gap-2"
          >
            {SEASONS.map((season) => (
              <Chip
                key={season}
                id={`item-season-${season}`}
                selected={seasons.includes(season)}
                onClick={() => onToggleSeason(season)}
              >
                {SEASON_LABELS[season]}
              </Chip>
            ))}
          </div>
          {seasonsError ? (
            <p
              id="item-seasons-error"
              role="alert"
              className="text-label-sm text-error"
            >
              {seasonsError}
            </p>
          ) : (
            <p className="text-label-sm text-on-surface-variant">
              Choose every season this piece fits into.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="item-formality"
              className="text-label-md text-on-surface"
            >
              Style / formality
            </label>
            <Select
              id="item-formality"
              value={formality}
              onChange={(event) =>
                onUpdateDraft({
                  formality: event.target.value as Formality,
                })
              }
              className="h-11"
            >
              {FORMALITIES.map((option) => (
                <option key={option} value={option}>
                  {FORMALITY_LABELS[option]}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="item-status"
              className="text-label-md text-on-surface"
            >
              Availability status
            </label>
            <Select
              id="item-status"
              value={status}
              onChange={(event) =>
                onUpdateDraft({
                  status: event.target.value as ItemStatus,
                })
              }
              className="h-11"
            >
              {ITEM_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {option === "repair"
                    ? "In repair"
                    : STATUS_META[option].label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </section>
    );
  }
);

interface GarmentMeasurementsSectionProps {
  detailsOpen: boolean;
  fabric: string;
  fit: string;
  fitOptions: string[];
  styleTags: string;
  measurementDraft: MeasurementDraft;
  measurementsError?: string;
  onToggleOpen: (open: boolean) => void;
  onUpdateDraft: (patch: Partial<ItemDraft>) => void;
  onUpdateMeasurement: (
    key: MeasurementField | "notes",
    value: string
  ) => void;
  onChangeMeasurementUnit: (unit: Unit) => void;
}

export const GarmentMeasurementsSection = memo(
  function GarmentMeasurementsSection({
    detailsOpen,
    fabric,
    fit,
    fitOptions,
    styleTags,
    measurementDraft,
    measurementsError,
    onToggleOpen,
    onUpdateDraft,
    onUpdateMeasurement,
    onChangeMeasurementUnit,
  }: GarmentMeasurementsSectionProps) {
    return (
      <details
        open={detailsOpen}
        onToggle={(event) => onToggleOpen(event.currentTarget.open)}
        className="group rounded-[12px] border border-outline-variant bg-surface-container-low p-5 sm:p-6"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[4px] text-title-md text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
          <span>Optional construction &amp; garment measurements</span>
          <ChevronDown
            className="h-5 w-5 shrink-0 text-on-surface-variant transition-transform duration-[120ms] ease-out group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="mt-5 flex flex-col gap-5 border-t border-outline-variant pt-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="item-fabric"
                className="text-label-md text-on-surface"
              >
                Material
              </label>
              <Input
                id="item-fabric"
                type="text"
                value={fabric}
                onChange={(event) =>
                  onUpdateDraft({ fabric: event.target.value })
                }
                placeholder="e.g. 100% cotton denim"
                autoComplete="off"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="item-fit"
                className="text-label-md text-on-surface"
              >
                Fit
              </label>
              <Select
                id="item-fit"
                value={fit}
                onChange={(event) =>
                  onUpdateDraft({ fit: event.target.value })
                }
              >
                {fitOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div
            role="group"
            aria-labelledby="measurement-heading"
            aria-describedby={
              measurementsError ? "item-measurements-error" : undefined
            }
            className="flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                id="measurement-heading"
                className="text-label-md text-on-surface"
              >
                Garment measurements{" "}
                <span className="font-normal text-on-surface-variant">
                  (optional)
                </span>
              </span>
              <div
                role="group"
                aria-label="Measurement unit"
                className="inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest p-1"
              >
                {UNITS.map((unit) => {
                  const selected = measurementDraft.unit === unit;
                  return (
                    <button
                      key={unit}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onChangeMeasurementUnit(unit)}
                      className={cn(
                        "cursor-pointer rounded-full px-3 py-1 text-label-sm transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                        selected
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-variant hover:text-on-surface"
                      )}
                    >
                      {unit === "in" ? "Inches" : "Centimetres"}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {MEASUREMENT_FIELDS.map((field) => (
                <div key={field.key} className="flex flex-col gap-1.5">
                  <label
                    htmlFor={`item-measure-${field.key}`}
                    className="text-label-sm text-on-surface-variant"
                  >
                    {field.label}
                  </label>
                  <div className="relative">
                    <Input
                      id={`item-measure-${field.key}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.1"
                      value={measurementDraft[field.key]}
                      onChange={(event) =>
                        onUpdateMeasurement(field.key, event.target.value)
                      }
                      placeholder="—"
                      className="pr-10 font-mono text-[13px]"
                      aria-invalid={Boolean(measurementsError)}
                      aria-describedby={
                        measurementsError ? "item-measurements-error" : undefined
                      }
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-sm text-on-surface-variant">
                      {measurementDraft.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {measurementsError ? (
              <p
                id="item-measurements-error"
                role="alert"
                className="text-label-sm text-error"
              >
                {measurementsError}
              </p>
            ) : (
              <p className="text-label-sm text-on-surface-variant">
                Measured flat, in the unit selected above. Leave blank if you
                don&apos;t want to track this piece.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="item-notes"
              className="text-label-md text-on-surface"
            >
              Personal notes
            </label>
            <Textarea
              id="item-notes"
              rows={3}
              maxLength={280}
              value={measurementDraft.notes}
              onChange={(event) =>
                onUpdateMeasurement("notes", event.target.value)
              }
              placeholder="Layers well over waffle henleys and hoodies."
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="item-style-tags"
              className="text-label-md text-on-surface"
            >
              Style tags
            </label>
            <Input
              id="item-style-tags"
              type="text"
              value={styleTags}
              onChange={(event) =>
                onUpdateDraft({ styleTags: event.target.value })
              }
              placeholder="Minimalist, Layering"
              autoComplete="off"
            />
            <p className="text-label-sm text-on-surface-variant">
              Comma-separated words that describe how you style it.
            </p>
          </div>
        </div>
      </details>
    );
  }
);
