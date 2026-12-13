"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { CircleAlert, LoaderCircle, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { createCategoryAction, renameCategoryAction, type CategoryState } from "./actions";
import { CATEGORY_NAME_MAX } from "@/lib/validation/category";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function NameField({
  id,
  label,
  error,
  defaultValue,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  defaultValue?: string;
  /** Shown next to the input (the "Add category" button). */
  children?: React.ReactNode;
}) {
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          id={id}
          name="name"
          required
          autoComplete="off"
          defaultValue={defaultValue}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : helpId}
          className="h-10 flex-1 rounded-md"
        />
        {children}
      </div>
      {!error && (
        <p id={helpId} className="text-sm text-muted-foreground">
          Up to {CATEGORY_NAME_MAX} characters. The link is made from the name.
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

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

/** "Add category": one field and a button above the list. The field clears after a save. */
export function CreateCategoryForm() {
  const [state, formAction, pending] = useActionState<CategoryState, FormData>(createCategoryAction, undefined);

  useEffect(() => {
    if (state?.savedAt) toast.success("Category added.");
  }, [state?.savedAt]);

  // Remount after each result: empty after a save, the typed name after an error.
  const formKey = `${state?.savedAt ?? ""}-${state?.name ?? ""}`;
  return (
    <form action={formAction} noValidate key={formKey} className="space-y-3">
      <NameField id="new-category" label="New category" error={state?.nameError} defaultValue={state?.name}>
        <Button disabled={pending} className="h-10 rounded-md px-4">
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          {pending ? "Adding…" : "Add category"}
        </Button>
      </NameField>
      <FormError message={state?.formError} />
    </form>
  );
}

function RenameForm({ id, name, onSaved }: { id: string; name: string; onSaved: () => void }) {
  const [state, formAction, pending] = useActionState<CategoryState, FormData>(renameCategoryAction, undefined);

  useEffect(() => {
    if (!state?.savedAt) return;
    toast.success("Category renamed.");
    onSaved();
  }, [state?.savedAt, onSaved]);

  return (
    <form action={formAction} noValidate key={state?.name ?? ""} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <NameField id={`rename-${id}`} label="Name" error={state?.nameError} defaultValue={state?.name ?? name} />
      <FormError message={state?.formError} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden />}
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Row actions: a ghost "⋯" menu (docs/05 Tables) with Rename, which opens a dialog. */
export function CategoryActions({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <Pencil aria-hidden />
            Rename
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename category</DialogTitle>
            <DialogDescription>The link to this category changes with its name.</DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so it starts fresh each time. */}
          {open && <RenameForm id={id} name={name} onSaved={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
