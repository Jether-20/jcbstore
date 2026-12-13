import Image from "next/image";
import { initials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/**
 * Round profile picture (US-03b); without one, the user's initials on primary 50 (docs/05: avatars
 * are rounded-full). Decorative next to the user's name, so alt is empty unless `label` is set.
 */
export function UserAvatar({
  name,
  image,
  size,
  label,
  className,
}: {
  name: string;
  image: string | null;
  /** Pixels: 32 in the header, 96 on the profile page. */
  size: number;
  /** Alt text when the picture is shown on its own. */
  label?: string;
  className?: string;
}) {
  const box = cn("relative inline-flex shrink-0 overflow-hidden rounded-full", className);
  if (image) {
    return (
      <span className={box} style={{ width: size, height: size }}>
        <Image src={image} alt={label ?? ""} width={size} height={size} sizes={`${size}px`} className="object-cover" />
      </span>
    );
  }
  return (
    <span
      className={cn(box, "items-center justify-center bg-primary-50 font-semibold text-primary-700")}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {initials(name)}
    </span>
  );
}
