"use client";

import { useRouter } from "next/navigation";
import { PRODUCT_SORTS, type ProductSort } from "@/server/domain/product-list";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/** Sort dropdown (US-18, docs/05 8.2). The server builds each option's URL; this only navigates. */
export function SortSelect({ value, hrefs }: { value: ProductSort; hrefs: Record<ProductSort, string> }) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="sort" className="text-sm font-medium text-neutral-700">
        Sort
      </label>
      <NativeSelect
        id="sort"
        value={value}
        onChange={(e) => router.push(hrefs[e.target.value as ProductSort])}
        className="[&>select]:h-10 [&>select]:rounded-md [&>select]:bg-white [&>select]:text-base"
      >
        {PRODUCT_SORTS.map((s) => (
          <NativeSelectOption key={s.value} value={s.value}>
            {s.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
