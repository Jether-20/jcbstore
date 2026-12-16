"use client";

import { useRouter } from "next/navigation";
import { sortOptions, type ProductSort } from "@/server/domain/product-list";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/**
 * Sort dropdown (US-18, docs/05 8.2). The server builds each option's URL; this only navigates.
 * "Best match" is offered only while searching (US-11b).
 */
export function SortSelect({
  value,
  hrefs,
  q,
}: {
  value: ProductSort;
  hrefs: Record<ProductSort, string>;
  q?: string;
}) {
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
        {sortOptions(q).map((s) => (
          <NativeSelectOption key={s.value} value={s.value}>
            {s.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
