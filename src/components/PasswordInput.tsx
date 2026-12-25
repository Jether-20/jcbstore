"use client";

import { useState, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = Omit<ComponentProps<typeof Input>, "type"> & {
  /** What the button shows and hides, for screen readers: "Show password". Unique within a form. */
  toggleLabel?: string;
};

/** A password field with an eye button that shows or hides what was typed. Hidden again on submit. */
export function PasswordInput({ toggleLabel = "password", className, ...props }: Props) {
  const [visible, setVisible] = useState(false);
  const { pending } = useFormStatus();
  if (pending && visible) setVisible(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        spellCheck={false}
        // Edge adds its own eye button to password fields; one is enough.
        className={cn("pr-11 [&::-ms-reveal]:hidden", className)}
      />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={`${visible ? "Hide" : "Show"} ${toggleLabel}`}
        aria-controls={props.id}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-md text-neutral-600 outline-none hover:text-neutral-900 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Icon className="size-4" aria-hidden />
      </button>
    </div>
  );
}
