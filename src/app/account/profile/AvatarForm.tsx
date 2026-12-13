"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removeAvatarAction, uploadAvatarAction, type AvatarResult } from "./avatar-actions";
import { AVATAR_MAX_BYTES, AVATAR_MIN_SIDE, AVATAR_TYPES } from "@/lib/avatar";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// docs/05 Buttons: Danger is danger 600 with white text, always behind a confirm dialog.
const DANGER = "bg-danger-600 text-white hover:bg-danger-600/90";

/** Profile picture on the profile page (US-03b): upload, replace or remove. */
export function AvatarForm({ name, image }: { name: string; image: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [uploading, startUpload] = useTransition();
  const [removing, startRemove] = useTransition();
  const busy = uploading || removing;

  function done(result: AvatarResult, message: string) {
    if ("error" in result) {
      setError(result.error);
      return;
    }
    toast.success(message);
    // The browser now has the refreshed session cookie, so a refresh shows the new picture in the header.
    router.refresh();
  }

  function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    // Quick checks here for a fast answer; the server checks the file again by its bytes.
    if (!AVATAR_TYPES.includes(file.type)) return setError("Use a JPEG, PNG or WebP image.");
    if (file.size > AVATAR_MAX_BYTES) return setError("Use an image of at most 2 MB.");
    const data = new FormData();
    data.set("image", file);
    startUpload(async () => {
      try {
        done(await uploadAvatarAction(data), image ? "Profile picture changed." : "Profile picture added.");
      } catch {
        setError("Could not upload the picture. Use one of at most 2 MB and try again.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  function remove() {
    setError(null);
    startRemove(async () => {
      try {
        done(await removeAvatarAction(), "Profile picture removed.");
      } catch {
        setError("Could not remove the picture. Please try again.");
      }
      setConfirming(false);
    });
  }

  return (
    <section aria-labelledby="avatar-heading" className="flex items-center gap-4">
      <UserAvatar name={name} image={image} size={96} label={image ? "Your profile picture" : `${name} (no picture)`} />
      <div className="min-w-0 space-y-2">
        <h2 id="avatar-heading" className="text-sm font-medium">
          Profile picture
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id="avatar-upload"
            type="file"
            accept={AVATAR_TYPES.join(",")}
            disabled={busy}
            className="peer sr-only"
            aria-describedby={error ? "avatar-error" : "avatar-help"}
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <Button
            asChild
            variant="outline"
            size="sm"
            className={cn(
              "peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
              busy && "pointer-events-none opacity-50",
            )}
          >
            <label htmlFor="avatar-upload" className="cursor-pointer">
              {uploading ? <LoaderCircle className="animate-spin" aria-hidden /> : <Camera aria-hidden />}
              {uploading ? "Uploading…" : image ? "Change photo" : "Upload photo"}
            </label>
          </Button>
          {image && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(true)}>
              <Trash2 aria-hidden />
              Remove
            </Button>
          )}
        </div>
        {error ? (
          <p id="avatar-error" role="alert" className="text-sm text-danger-800">
            {error}
          </p>
        ) : (
          <p id="avatar-help" className="text-sm text-muted-foreground">
            JPEG, PNG or WebP, at most 2 MB and at least {AVATAR_MIN_SIDE}×{AVATAR_MIN_SIDE} pixels. It is cropped to a
            square.
          </p>
        )}
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !removing && setConfirming(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove your profile picture?</DialogTitle>
            <DialogDescription>Your initials will show instead. The picture is deleted.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={removing}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="button" className={DANGER} disabled={removing} onClick={remove}>
              {removing && <LoaderCircle className="animate-spin" aria-hidden />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
