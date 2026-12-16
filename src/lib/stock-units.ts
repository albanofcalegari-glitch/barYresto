import type { StockUnit } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";

const CONVERSION_TABLE: Record<string, Decimal> = {
  "KG->G": new Decimal(1000),
  "G->KG": new Decimal("0.001"),
  "LT->ML": new Decimal(1000),
  "ML->LT": new Decimal("0.001"),
};

const COMPATIBLE_GROUPS: StockUnit[][] = [
  ["KG", "G"],
  ["LT", "ML"],
];

export function areUnitsCompatible(a: StockUnit, b: StockUnit): boolean {
  if (a === b) return true;
  return COMPATIBLE_GROUPS.some(
    (group) => group.includes(a) && group.includes(b),
  );
}

export function convertUnit(
  quantity: Decimal,
  from: StockUnit,
  to: StockUnit,
): Decimal {
  if (from === to) return quantity;
  const key = `${from}->${to}`;
  const factor = CONVERSION_TABLE[key];
  if (!factor) {
    throw new Error(`No se puede convertir de ${from} a ${to}`);
  }
  return quantity.mul(factor);
}

export function toBaseUnit(
  quantity: Decimal,
  unit: StockUnit,
  materialUnit: StockUnit,
): Decimal {
  return convertUnit(quantity, unit, materialUnit);
}
