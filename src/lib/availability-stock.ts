import { prisma } from "@/db/client";
import { toBaseUnit, areUnitsCompatible } from "@/lib/stock-units";
import type { StockUnit } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";

export type IngredientDetail = {
  materialId: string;
  materialName: string;
  materialUnit: StockUnit;
  availableStock: Decimal;
  neededPerPortion: Decimal;
  maxPortions: number;
};

export type ItemAvailability = {
  menuItemId: string;
  available: number;
  status: "OK" | "LOW" | "CRITICAL" | "OUT";
  limitingIngredient?: string;
  details: IngredientDetail[];
};

const LOW_THRESHOLD = 5;
const CRITICAL_THRESHOLD = 3;

function statusFromCount(available: number): ItemAvailability["status"] {
  if (available <= 0) return "OUT";
  if (available <= CRITICAL_THRESHOLD) return "CRITICAL";
  if (available <= LOW_THRESHOLD) return "LOW";
  return "OK";
}

export async function calculateItemAvailability(
  restaurantId: string,
  menuItemId: string,
): Promise<ItemAvailability> {
  const menuItem = await prisma.menuItem.findFirst({
    where: { id: menuItemId, restaurantId },
    select: {
      id: true,
      requiresStock: true,
      recipe: {
        include: {
          rawMaterial: {
            select: { id: true, name: true, unit: true, currentStock: true, committedStock: true },
          },
        },
      },
    },
  });

  if (!menuItem) {
    return { menuItemId, available: 0, status: "OUT", details: [] };
  }

  if (!menuItem.requiresStock) {
    return { menuItemId, available: 999, status: "OK", details: [] };
  }

  if (menuItem.recipe.length === 0) {
    return { menuItemId, available: 999, status: "OK", details: [] };
  }

  const details: IngredientDetail[] = [];
  let minPortions = Infinity;
  let limitingIngredient: string | undefined;

  for (const ingredient of menuItem.recipe) {
    const mat = ingredient.rawMaterial;
    const currentStock = mat.currentStock as unknown as Decimal;
    const committedStock = mat.committedStock as unknown as Decimal;
    const availableStock = currentStock.sub(committedStock);

    const recipeUnit: StockUnit = ingredient.unit ?? mat.unit;
    const recipeQty = ingredient.quantity as unknown as Decimal;

    let neededInMatUnit: Decimal;
    if (areUnitsCompatible(recipeUnit, mat.unit)) {
      neededInMatUnit = toBaseUnit(recipeQty, recipeUnit, mat.unit);
    } else {
      neededInMatUnit = recipeQty;
    }

    let maxPortions: number;
    if (neededInMatUnit.isZero() || neededInMatUnit.isNegative()) {
      maxPortions = 999;
    } else {
      maxPortions = Math.max(0, Math.floor(availableStock.div(neededInMatUnit).toNumber()));
    }

    details.push({
      materialId: mat.id,
      materialName: mat.name,
      materialUnit: mat.unit,
      availableStock,
      neededPerPortion: neededInMatUnit,
      maxPortions,
    });

    if (maxPortions < minPortions) {
      minPortions = maxPortions;
      limitingIngredient = mat.name;
    }
  }

  const available = minPortions === Infinity ? 999 : minPortions;

  return {
    menuItemId,
    available,
    status: statusFromCount(available),
    limitingIngredient: available < 999 ? limitingIngredient : undefined,
    details,
  };
}

export async function calculateMenuAvailability(
  restaurantId: string,
): Promise<Map<string, ItemAvailability>> {
  const items = await prisma.menuItem.findMany({
    where: { restaurantId, available: true },
    select: {
      id: true,
      requiresStock: true,
      recipe: {
        include: {
          rawMaterial: {
            select: { id: true, name: true, unit: true, currentStock: true, committedStock: true },
          },
        },
      },
    },
  });

  const materials = await prisma.rawMaterial.findMany({
    where: { restaurantId, isActive: true },
    select: { id: true, name: true, unit: true, currentStock: true, committedStock: true },
  });

  const matMap = new Map(materials.map((m) => [m.id, m]));
  const result = new Map<string, ItemAvailability>();

  for (const item of items) {
    if (!item.requiresStock || item.recipe.length === 0) {
      result.set(item.id, { menuItemId: item.id, available: 999, status: "OK", details: [] });
      continue;
    }

    const details: IngredientDetail[] = [];
    let minPortions = Infinity;
    let limitingIngredient: string | undefined;

    for (const ingredient of item.recipe) {
      const mat = matMap.get(ingredient.rawMaterialId) ?? ingredient.rawMaterial;
      const currentStock = (mat.currentStock as unknown as Decimal);
      const committedStock = (mat.committedStock as unknown as Decimal);
      const availableStock = currentStock.sub(committedStock);

      const recipeUnit: StockUnit = ingredient.unit ?? mat.unit;
      const recipeQty = ingredient.quantity as unknown as Decimal;

      let neededInMatUnit: Decimal;
      if (areUnitsCompatible(recipeUnit, mat.unit)) {
        neededInMatUnit = toBaseUnit(recipeQty, recipeUnit, mat.unit);
      } else {
        neededInMatUnit = recipeQty;
      }

      let maxPortions: number;
      if (neededInMatUnit.isZero() || neededInMatUnit.isNegative()) {
        maxPortions = 999;
      } else {
        maxPortions = Math.max(0, Math.floor(availableStock.div(neededInMatUnit).toNumber()));
      }

      details.push({
        materialId: mat.id,
        materialName: mat.name,
        materialUnit: mat.unit,
        availableStock,
        neededPerPortion: neededInMatUnit,
        maxPortions,
      });

      if (maxPortions < minPortions) {
        minPortions = maxPortions;
        limitingIngredient = mat.name;
      }
    }

    const available = minPortions === Infinity ? 999 : minPortions;
    result.set(item.id, {
      menuItemId: item.id,
      available,
      status: statusFromCount(available),
      limitingIngredient: available < 999 ? limitingIngredient : undefined,
      details,
    });
  }

  return result;
}
