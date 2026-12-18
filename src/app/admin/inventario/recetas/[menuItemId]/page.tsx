import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { SafeForm } from "@/components/safe-form";
import { addRecipeIngredient, removeRecipeIngredient } from "@/modules/inventory/actions";
import { safeRemoveRecipeIngredient } from "@/modules/inventory/safe-actions";

export const metadata = { title: "Receta del plato" };

const UNIT_LABELS: Record<string, string> = {
  KG: "kg",
  G: "g",
  LT: "lt",
  ML: "ml",
  UNIT: "u",
};

export default async function RecetaDetailPage({
  params,
}: {
  params: Promise<{ menuItemId: string }>;
}) {
  const { menuItemId } = await params;
  await requirePermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const menuItem = await prisma.menuItem.findFirst({
    where: { id: menuItemId, restaurantId: restaurant.id },
    include: {
      category: { select: { name: true } },
      recipe: {
        include: { rawMaterial: { select: { id: true, name: true, unit: true, costPerUnit: true } } },
        orderBy: { rawMaterial: { name: "asc" } },
      },
    },
  });
  if (!menuItem) notFound();

  const allMaterials = await prisma.rawMaterial.findMany({
    where: { restaurantId: restaurant.id },
    orderBy: { name: "asc" },
    select: { id: true, name: true, unit: true },
  });

  const usedIds = new Set(menuItem.recipe.map((r) => r.rawMaterialId));
  const available = allMaterials.filter((m) => !usedIds.has(m.id));

  async function handleAdd(formData: FormData) {
    "use server";
    await addRecipeIngredient(formData);
    redirect(`/admin/inventario/recetas/${menuItemId}`);
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-baseline justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold">{menuItem.name}</h1>
          <div className="text-sm text-th-text-muted">{menuItem.category.name}</div>
        </div>
        <Link href="/admin/inventario/recetas" className="text-sm text-th-text-muted hover:underline">
          ← volver
        </Link>
      </div>

      {menuItem.recipe.length > 0 && (() => {
        const recipeCosts = menuItem.recipe.map((r) => {
          const qty = Number(r.quantity);
          const cost = Number(r.rawMaterial.costPerUnit);
          return { ...r, ingredientCost: qty * cost };
        });
        const totalCost = recipeCosts.reduce((s, r) => s + r.ingredientCost, 0);
        const pricePesos = menuItem.priceCents / 100;
        const margin = pricePesos - totalCost;
        const foodCostPct = pricePesos > 0 ? (totalCost / pricePesos) * 100 : 0;

        return (
          <>
            <div className="card p-0 overflow-x-auto mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-th-border bg-surface-elevated text-left text-xs uppercase tracking-wide text-th-text-muted">
                    <th className="px-4 py-3">Materia prima</th>
                    <th className="px-4 py-3">Cantidad</th>
                    <th className="px-4 py-3">Unidad</th>
                    <th className="px-4 py-3">Costo unit.</th>
                    <th className="px-4 py-3">Costo total</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-th-border">
                  {recipeCosts.map((r) => (
                    <tr key={r.id} className="hover:bg-surface-elevated">
                      <td className="px-4 py-3 font-medium">{r.rawMaterial.name}</td>
                      <td className="px-4 py-3">{Number(r.quantity)}</td>
                      <td className="px-4 py-3 text-th-text-muted">
                        {UNIT_LABELS[r.rawMaterial.unit]}
                      </td>
                      <td className="px-4 py-3 text-th-text-muted">${Number(r.rawMaterial.costPerUnit).toFixed(2)}/{UNIT_LABELS[r.rawMaterial.unit]}</td>
                      <td className="px-4 py-3 font-medium">${r.ingredientCost.toFixed(2)}</td>
                      <td className="px-4 py-3 text-right">
                        <SafeForm action={safeRemoveRecipeIngredient}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="text-xs text-red-400 hover:underline">
                            Quitar
                          </button>
                        </SafeForm>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card mb-6 grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
              <div>
                <div className="text-xs text-th-text-muted uppercase">Costo MP</div>
                <div className="text-lg font-bold">${totalCost.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-xs text-th-text-muted uppercase">Precio venta</div>
                <div className="text-lg font-bold">${pricePesos.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-xs text-th-text-muted uppercase">Margen bruto</div>
                <div className={`text-lg font-bold ${margin >= 0 ? "text-green-400" : "text-red-400"}`}>
                  ${margin.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-xs text-th-text-muted uppercase">Food cost</div>
                <div className={`text-lg font-bold ${foodCostPct <= 35 ? "text-green-400" : foodCostPct <= 50 ? "text-amber-400" : "text-red-400"}`}>
                  {foodCostPct.toFixed(1)}%
                </div>
              </div>
            </div>
          </>
        );
      })()}

      {available.length > 0 ? (
        <form action={handleAdd} className="card space-y-4">
          <h2 className="font-heading font-semibold">Agregar ingrediente</h2>
          <input type="hidden" name="menuItemId" value={menuItem.id} />

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Materia prima *</label>
              <select name="rawMaterialId" required className="input">
                <option value="">Elegir...</option>
                {available.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({UNIT_LABELS[m.unit]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Cantidad *</label>
              <input name="quantity" type="number" step="0.001" min="0.001" required className="input" placeholder="Ej: 0.4" />
            </div>
          </div>

          <div className="flex justify-end">
            <button className="btn-primary">+ Agregar</button>
          </div>
        </form>
      ) : (
        <div className="card text-center text-th-text-muted">
          {allMaterials.length === 0 ? (
            <>
              No hay materias primas cargadas.{" "}
              <Link href="/admin/inventario/materias-primas/nuevo" className="text-brand-400 hover:underline">
                Crear la primera
              </Link>
            </>
          ) : (
            "Todas las materias primas ya están asignadas a este plato."
          )}
        </div>
      )}
    </div>
  );
}
