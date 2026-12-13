import type { Metadata } from "next";
import { Tags } from "lucide-react";
import { requireAdmin } from "@/server/auth/session";
import { listCategoriesWithCounts } from "@/lib/categories";
import { CategoryActions, CreateCategoryForm } from "./CategoryForms";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Categories" };

const productLabel = (n: number) => `${n} ${n === 1 ? "product" : "products"}`;

// US-05 (FR-ADM-03): admins create, rename and list categories. There is no delete in v1.
export default async function AdminCategoriesPage() {
  await requireAdmin("/admin/categories");
  const categories = await listCategoriesWithCounts();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Categories</h1>

      <Card>
        <CardContent>
          <CreateCategoryForm />
        </CardContent>
      </Card>

      <Card className="overflow-hidden py-0">
        {categories.length === 0 ? (
          <EmptyState icon={Tags} message="No categories yet.">
            <Button variant="outline" asChild>
              <a href="#new-category">Add category</a>
            </Button>
          </EmptyState>
        ) : (
          <>
            {/* Desktop and tablet: a table. */}
            <Table className="hidden md:table">
              <TableHeader className="bg-neutral-100">
                <TableRow className="border-neutral-200 hover:bg-transparent">
                  <TableHead className="px-4 text-xs font-medium text-neutral-600">Name</TableHead>
                  <TableHead className="text-xs font-medium text-neutral-600">Slug</TableHead>
                  <TableHead className="text-right text-xs font-medium text-neutral-600">Products</TableHead>
                  <TableHead className="w-12 px-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categories.map((c) => (
                  <TableRow key={c.id} className="border-neutral-200">
                    <TableCell className="px-4 font-medium">{c.name}</TableCell>
                    <TableCell className="font-mono text-sm text-neutral-600">{c.slug}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.productCount}</TableCell>
                    <TableCell className="px-4 text-right">
                      <CategoryActions id={c.id} name={c.name} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Mobile: stacked cards. */}
            <ul className="divide-y divide-neutral-200 md:hidden" aria-label="Categories">
              {categories.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="truncate font-mono text-xs text-neutral-600">{c.slug}</p>
                    <p className="text-xs text-neutral-600 tabular-nums">{productLabel(c.productCount)}</p>
                  </div>
                  <CategoryActions id={c.id} name={c.name} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
