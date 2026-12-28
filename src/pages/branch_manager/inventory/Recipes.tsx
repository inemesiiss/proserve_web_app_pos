import { useState, type FormEvent } from "react";
import { PencilLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import DataTable from "@/components/admin/table/Tables";
import TabsHeader from "@/components/admin/table/Tabs";
import { ComboBox } from "@/components/reusables/Barangay";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { Search } from "@/components/ui/search";
import { useReportBranch } from "@/context/ReportBranch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  useGetIngredientsQuery,
  useGetRecipesQuery,
  useSaveIngredientMutation,
  useSaveRecipeMutation,
  type Ingredient,
  type RecipeRow,
} from "@/store/api/Stock";
import { amount } from "./format";

const recipeColumns = [
  { key: "name", label: "Product" },
  { key: "category", label: "Category" },
  { key: "uses", label: "One sold uses" },
  { key: "edit", label: "EDIT" },
];
const ingredientColumns = [
  { key: "name", label: "Ingredient" },
  { key: "unit", label: "Unit" },
  { key: "active", label: "Active" },
  { key: "edit", label: "EDIT" },
];

/** Ingredients of the company, and how much of them each product uses */
export default function Recipes() {
  const { branchId } = useReportBranch();
  const [tab, setTab] = useState("recipes");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [recipe, setRecipe] = useState<RecipeRow | null>(null);
  const [ingredient, setIngredient] = useState<Partial<Ingredient> | null>(
    null,
  );
  const search = useDebouncedValue(searchQuery, 300);
  const recipes = useGetRecipesQuery({
    bid: branchId,
    search,
    page,
    pageSize,
  });
  const ingredients = useGetIngredientsQuery(branchId);
  const all = ingredients.data ?? [];
  const isRecipes = tab === "recipes";
  const { isError, isFetching } = isRecipes ? recipes : ingredients;

  const pencil = (label: string, onClick: () => void) => (
    <button aria-label={label} onClick={onClick}>
      <PencilLine size={18} className="text-orange-500" />
    </button>
  );
  const rows = isRecipes
    ? (recipes.data?.results ?? []).map((r) => ({
        name: r.name,
        category: r.category || "-",
        uses: r.lines.length ? (
          r.lines
            .map((l) => `${amount(l.qty)} ${l.unit} ${l.name}`)
            .join(", ")
        ) : (
          <span className="text-gray-500">
            {r.counted ? "Counted as a finished product" : "No recipe"}
          </span>
        ),
        edit: pencil(`Recipe of ${r.name}`, () => setRecipe(r)),
      }))
    : all
        .filter((i) => i.name.toLowerCase().includes(search.toLowerCase()))
        .map((i) => ({
          name: i.name,
          unit: i.unit,
          active: i.is_active ? "Yes" : "No",
          edit: pencil(`Edit ${i.name}`, () => setIngredient(i)),
        }));

  return (
    <div className="p-6">
      <div className="mb-1 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Recipes</h1>
        <Button
          className="bg-green-600 hover:bg-green-700 text-white"
          onClick={() => setIngredient({})}
        >
          Add Ingredient
        </Button>
      </div>
      <p className="mb-4 text-sm text-gray-600">
        The same for every branch of the company. Something sold as it is, like
        a can of cola, needs no recipe: count it under Stock.
      </p>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <TabsHeader
          tabs={[
            { value: "recipes", label: "Recipes" },
            { value: "ingredients", label: `Ingredients (${all.length})` },
          ]}
          value={tab}
          onChange={setTab}
        />
        <Search
          placeholder="Search name"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          onClear={() => {
            setSearchQuery("");
            setPage(1);
          }}
          containerClassName="w-72"
        />
      </div>

      {isError && (
        <div className="mb-4 rounded-md bg-red-100 p-4 text-red-700">
          This could not be loaded. Check the connection and open this page
          again.
        </div>
      )}
      <DataTable
        columns={isRecipes ? recipeColumns : ingredientColumns}
        data={rows}
      />
      {!isError && rows.length === 0 && (
        <p className="py-8 text-center text-gray-500">
          {isFetching ? "Loading..." : "Nothing here"}
        </p>
      )}
      {isRecipes && (
        <Pagination
          currentPage={page}
          totalPages={Math.max(
            1,
            Math.ceil((recipes.data?.count ?? 0) / pageSize),
          )}
          onPageChange={setPage}
          pageSize={pageSize}
          onPageSizeChange={(size: number) => {
            setPageSize(size);
            setPage(1);
          }}
          pageSizeOptions={[10, 20, 50, 100]}
          totalItems={recipes.data?.count ?? 0}
          showMore={false}
          onShowMore={() => {}}
          className="mt-6"
        />
      )}

      {recipe && (
        <RecipeDialog
          key={recipe.id}
          branch={branchId}
          recipe={recipe}
          ingredients={all}
          onClose={() => setRecipe(null)}
        />
      )}
      {ingredient && (
        <IngredientDialog
          key={ingredient.id ?? "new"}
          branch={branchId}
          ingredient={ingredient}
          onClose={() => setIngredient(null)}
        />
      )}
    </div>
  );
}

function RecipeDialog({
  branch,
  recipe,
  ingredients,
  onClose,
}: {
  branch: number;
  recipe: RecipeRow;
  ingredients: Ingredient[];
  onClose: () => void;
}) {
  const [lines, setLines] = useState(() =>
    recipe.lines.map((l) => ({ item: l.item, qty: String(l.qty) })),
  );
  const [save, { isLoading }] = useSaveRecipeMutation();
  const change = (index: number, patch: Partial<(typeof lines)[number]>) =>
    setLines((old) =>
      old.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (lines.some((l) => !l.item || !(Number(l.qty) > 0))) {
      toast.error("Choose an ingredient and a quantity on every line.");
      return;
    }
    try {
      await save({ branch, product: recipe.id, lines }).unwrap();
      toast.success(
        lines.length ? "Recipe saved." : "This product has no recipe now.",
      );
      onClose();
    } catch {
      // The message is already on the screen
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Recipe of {recipe.name}</DialogTitle>
          <DialogDescription>
            What one sold {recipe.name} uses.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          {ingredients.length === 0 && (
            <p className="text-sm text-gray-600">
              There are no ingredients yet. Close this window and add them
              first.
            </p>
          )}
          {lines.map((line, index) => {
            const chosen = ingredients.find((i) => i.id === line.item);
            return (
              <div key={index} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <ComboBox
                    label=""
                    valueId={line.item}
                    list={ingredients.filter(
                      (i) =>
                        i.id === line.item ||
                        (i.is_active && !lines.some((l) => l.item === i.id)),
                    )}
                    onSelect={(id: number) => change(index, { item: id })}
                  />
                </div>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  className="w-28"
                  aria-label={`Quantity ${index + 1}`}
                  value={line.qty}
                  onChange={(e) => change(index, { qty: e.target.value })}
                />
                <span className="w-14 truncate pb-2 text-sm">
                  {chosen?.unit}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Remove line ${index + 1}`}
                  onClick={() => setLines(lines.filter((_, i) => i !== index))}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            disabled={lines.length >= ingredients.length}
            onClick={() => setLines([...lines, { item: 0, qty: "" }])}
          >
            Add line
          </Button>
          <div className="flex gap-3 pt-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isLoading}
              className="flex-1 bg-green-600 hover:bg-green-700 text-white"
            >
              {isLoading ? "Saving..." : "Save Recipe"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IngredientDialog({
  branch,
  ingredient,
  onClose,
}: {
  branch: number;
  ingredient: Partial<Ingredient>;
  onClose: () => void;
}) {
  const [name, setName] = useState(ingredient.name ?? "");
  const [unit, setUnit] = useState(ingredient.unit ?? "");
  const [active, setActive] = useState(ingredient.is_active ?? true);
  const [save, { isLoading }] = useSaveIngredientMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !unit.trim()) {
      toast.error("Fill in the name and the unit.");
      return;
    }
    try {
      await save({
        branch,
        id: ingredient.id,
        name,
        unit,
        is_active: active,
      }).unwrap();
      toast.success("Ingredient saved.");
      onClose();
    } catch {
      // The message is already on the screen
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {ingredient.id ? "Update" : "Add"} Ingredient
          </DialogTitle>
          <DialogDescription>
            Use the smallest unit your recipes need, such as g instead of kg.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-1">
            <Label htmlFor="ingredient-name">Name</Label>
            <Input
              id="ingredient-name"
              maxLength={255}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ingredient-unit">Unit</Label>
            <Input
              id="ingredient-unit"
              maxLength={30}
              placeholder="pc, g, ml"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </div>
          {ingredient.id && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="ingredient-active"
                checked={active}
                onCheckedChange={(v) => setActive(v === true)}
              />
              <Label htmlFor="ingredient-active">
                Active: sales are deducted from it
              </Label>
            </div>
          )}
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isLoading}
              className="flex-1 bg-green-600 hover:bg-green-700 text-white"
            >
              {isLoading ? "Saving..." : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
