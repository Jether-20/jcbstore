"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** docs/05 8.3: the main image with thumbnails below; a thumbnail shows that image. */
export function ProductGallery({ name, images, soldOut }: { name: string; images: string[]; soldOut: boolean }) {
  const [selected, setSelected] = useState(0);
  const main = images[selected];

  return (
    <div className="space-y-3">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-neutral-100 shadow-sm">
        {main ? (
          <Image
            src={main}
            alt={name}
            fill
            preload
            fetchPriority="high"
            sizes="(min-width: 768px) 50vw, 100vw"
            className={cn("object-cover", soldOut && "opacity-60")}
          />
        ) : (
          <ImageOff className="absolute inset-0 m-auto size-8 text-neutral-600" aria-label="No image" />
        )}
      </div>
      {images.length > 1 && (
        <ul className="grid grid-cols-5 gap-2">
          {images.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => setSelected(i)}
                aria-label={`Show image ${i + 1} of ${images.length}`}
                aria-current={i === selected ? "true" : undefined}
                className={cn(
                  "relative block aspect-square w-full overflow-hidden rounded-md bg-neutral-100 ring-offset-2",
                  i === selected ? "ring-2 ring-primary" : "opacity-80 hover:opacity-100",
                )}
              >
                <Image src={src} alt="" fill sizes="96px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
