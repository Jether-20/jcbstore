"use client";

import { useActionState, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CircleAlert, ImagePlus, LoaderCircle, X } from "lucide-react";
import {
  createProductAction,
  updateProductAction,
  uploadProductImageAction,
  type ProductFormState,
  type ProductValues,
} from "./actions";
import {
  IMAGES_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_DESCRIPTION_MIN,
  PRODUCT_NAME_MAX,
  type ProductField,
} from "@/lib/validation/product";
import { IMAGE_MAX_BYTES, IMAGE_MIN_SIDE } from "@/server/domain/image-type";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type Aria = { "aria-invalid"?: true; "aria-describedby"?: string };

function Field({
  name,
  label,
  help,
  error,
  children,
}: {
  name: ProductField;
  label: string;
  help?: string;
  error?: string;
  children: (aria: Aria) => React.ReactNode;
}) {
  const helpId = `${name}-help`;
  const errorId = `${name}-error`;
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      {children({
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : help ? helpId : undefined,
      })}
      {help && !error && (
        <p id={helpId} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger-800">
          {error}
        </p>
      )}
    </div>
  );
}

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

const readUrls = (json: string): string[] => {
  try {
    const value: unknown = JSON.parse(json || "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
};

/** Upload, remove and reorder up to 5 images; the first is the cover. Kept in one hidden field. */
function ImagesField({
  initial,
  error,
  onBusyChange,
}: {
  initial: string[];
  error?: string;
  onBusyChange: (busy: boolean) => void;
}) {
  const [urls, setUrls] = useState(initial);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const shownError = uploadError ?? error;
  const room = IMAGES_MAX - urls.length;

  async function upload(files: File[]) {
    setUploadError(null);
    const chosen = files.slice(0, room);
    if (files.length > room) setUploadError(`You can add ${room} more image${room === 1 ? "" : "s"}.`);
    // Quick checks here for a fast answer; the server checks every file again by its bytes.
    for (const file of chosen) {
      if (!ACCEPT.includes(file.type)) return setUploadError("Use JPEG, PNG or WebP images.");
      if (file.size > IMAGE_MAX_BYTES) return setUploadError("Use images of at most 4 MB.");
    }
    setUploading(chosen.length);
    onBusyChange(true);
    try {
      // One file per request: Vercel's request limit is 4.5 MB.
      for (const file of chosen) {
        const data = new FormData();
        data.set("image", file);
        const result = await uploadProductImageAction(data);
        if ("error" in result) {
          setUploadError(result.error);
          break;
        }
        setUrls((prev) => [...prev, result.url]);
        setUploading((n) => n - 1);
      }
    } catch {
      setUploadError("Could not upload the image. Use one of at most 4 MB and try again.");
    } finally {
      setUploading(0);
      onBusyChange(false);
      if (input.current) input.current.value = "";
    }
  }

  const remove = (url: string) => setUrls((prev) => prev.filter((u) => u !== url));
  const makeCover = (url: string) => setUrls((prev) => [url, ...prev.filter((u) => u !== url)]);

  return (
    <fieldset className="space-y-2" aria-describedby={shownError ? "imageUrls-error" : "imageUrls-help"}>
      <legend className="text-sm leading-none font-medium">Images</legend>
      <input type="hidden" name="imageUrls" value={JSON.stringify(urls)} />
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5" aria-label="Product images">
        {urls.map((url, i) => (
          <li key={url} className="space-y-1">
            <div className="relative aspect-square overflow-hidden rounded-lg bg-neutral-100">
              <Image src={url} alt={`Image ${i + 1}`} fill sizes="120px" className="object-cover" />
              <button
                type="button"
                onClick={() => remove(url)}
                aria-label={`Remove image ${i + 1}`}
                className="absolute top-1 right-1 rounded-full bg-white/90 p-1 text-neutral-700 shadow-sm hover:bg-white"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            {i === 0 ? (
              <p className="text-center text-xs font-medium text-neutral-700">Cover</p>
            ) : (
              <button
                type="button"
                onClick={() => makeCover(url)}
                className="block w-full text-center text-xs text-primary-700 hover:underline"
              >
                Make cover
              </button>
            )}
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`uploading-${i}`} aria-label="Uploading">
            <div className="flex aspect-square items-center justify-center rounded-lg bg-neutral-100">
              <LoaderCircle className="size-6 animate-spin text-neutral-600" aria-hidden />
            </div>
          </li>
        ))}
        {room > uploading && (
          <li>
            <label
              htmlFor="image-upload"
              className={cn(
                "flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-200 text-sm text-neutral-600 hover:bg-neutral-50",
                shownError && "border-danger-600",
              )}
            >
              <ImagePlus className="size-6" aria-hidden />
              Add image
            </label>
            <input
              ref={input}
              id="image-upload"
              type="file"
              accept={ACCEPT.join(",")}
              multiple
              disabled={uploading > 0}
              className="sr-only"
              onChange={(e) => upload(Array.from(e.target.files ?? []))}
            />
          </li>
        )}
      </ul>
      {shownError ? (
        <p id="imageUrls-error" className="text-sm text-danger-800">
          {shownError}
        </p>
      ) : (
        <p id="imageUrls-help" className="text-sm text-muted-foreground">
          1 to {IMAGES_MAX} JPEG, PNG or WebP images, at most 4 MB each and at least {IMAGE_MIN_SIDE}×{IMAGE_MIN_SIDE}{" "}
          pixels. They are cropped to a square. The first one is the cover.
        </p>
      )}
    </fieldset>
  );
}

type Props = {
  /** Set when editing. */
  productId?: string;
  initial: ProductValues;
  categories: { id: string; name: string }[];
  commissionRange: string;
};

/** Add or edit a product (US-08). */
export function ProductForm({ productId, initial, categories, commissionRange }: Props) {
  const [state, formAction, pending] = useActionState<ProductFormState, FormData>(
    productId ? updateProductAction : createProductAction,
    undefined,
  );
  const [uploading, setUploading] = useState(false);

  // After an error, show what was typed; otherwise the starting values. The inputs remount when the
  // shown values change (React resets uncontrolled forms after an action).
  const values = state?.values ?? initial;
  const formKey = JSON.stringify(values);
  const errors = state?.fieldErrors ?? {};
  const inputClass = "h-10 rounded-md";

  return (
    <form action={formAction} noValidate key={formKey} className="space-y-5">
      {productId && <input type="hidden" name="id" value={productId} />}

      <Field name="name" label="Product name" help={`Up to ${PRODUCT_NAME_MAX} characters.`} error={errors.name}>
        {(aria) => <Input id="name" name="name" required defaultValue={values.name} className={inputClass} {...aria} />}
      </Field>

      <Field
        name="description"
        label="Description"
        help={`What it is, its size or contents, in ${PRODUCT_DESCRIPTION_MIN} to ${PRODUCT_DESCRIPTION_MAX.toLocaleString("en-PH")} characters.`}
        error={errors.description}
      >
        {(aria) => (
          <textarea
            id="description"
            name="description"
            required
            rows={5}
            defaultValue={values.description}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
            {...aria}
          />
        )}
      </Field>

      <Field name="categoryId" label="Category" error={errors.categoryId}>
        {(aria) => (
          <NativeSelect
            id="categoryId"
            name="categoryId"
            required
            defaultValue={values.categoryId}
            className="w-full [&>select]:h-10 [&>select]:rounded-md"
            {...aria}
          >
            <NativeSelectOption value="" disabled>
              Choose a category
            </NativeSelectOption>
            {categories.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-3">
        <Field name="price" label="Price (₱)" help="For example 1299.50" error={errors.price}>
          {(aria) => (
            <Input
              id="price"
              name="price"
              inputMode="decimal"
              required
              defaultValue={values.price}
              className={cn(inputClass, "tabular-nums")}
              {...aria}
            />
          )}
        </Field>
        <Field name="stock" label="Stock" help="0 shows it as out of stock." error={errors.stock}>
          {(aria) => (
            <Input
              id="stock"
              name="stock"
              inputMode="numeric"
              required
              defaultValue={values.stock}
              className={cn(inputClass, "tabular-nums")}
              {...aria}
            />
          )}
        </Field>
        <Field
          name="commission"
          label="Affiliate commission (%)"
          help={`From ${commissionRange}.`}
          error={errors.commission}
        >
          {(aria) => (
            <Input
              id="commission"
              name="commission"
              inputMode="decimal"
              required
              defaultValue={values.commission}
              className={cn(inputClass, "tabular-nums")}
              {...aria}
            />
          )}
        </Field>
      </div>

      <ImagesField initial={readUrls(values.imageUrls)} error={errors.imageUrls} onBusyChange={setUploading} />

      {state?.formError && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{state.formError}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-3">
        {/* Disabled while sending or uploading, so a double click saves once and no image is left out. */}
        <Button disabled={pending || uploading} className="h-10 rounded-md px-4">
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {pending ? "Saving…" : productId ? "Save changes" : "Add product"}
        </Button>
        <Button variant="outline" asChild className="h-10 rounded-md px-4">
          <Link href="/merchant/products">
            <ArrowLeft aria-hidden />
            Cancel
          </Link>
        </Button>
      </div>
    </form>
  );
}
