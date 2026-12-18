"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createAndReceivePurchase } from "./actions";

type Supplier = { id: string; name: string };
type Material = { id: string; name: string; unit: string; costPerUnit: number };
type LineItem = {
  rawMaterialId: string;
  quantity: string;
  unit: string;
  unitCost: string;
};

const EMPTY_LINE: LineItem = { rawMaterialId: "", quantity: "", unit: "KG", unitCost: "" };

export function PurchaseForm({
  suppliers,
  materials,
}: {
  suppliers: Supplier[];
  materials: Material[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineItem[]>([{ ...EMPTY_LINE }]);

  function addLine() {
    setLines((prev) => [...prev, { ...EMPTY_LINE }]);
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLine(idx: number, field: keyof LineItem, value: string) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));
  }

  function onMaterialSelect(idx: number, matId: string) {
    const mat = materials.find((m) => m.id === matId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              rawMaterialId: matId,
              unit: mat?.unit ?? l.unit,
              unitCost: mat ? (mat.costPerUnit * 100).toFixed(0) : l.unitCost,
            }
          : l,
      ),
    );
  }

  const total = lines.reduce((sum, l) => {
    const q = Number(l.quantity) || 0;
    const c = Number(l.unitCost) || 0;
    return sum + q * c;
  }, 0);

  function handleSubmit() {
    setError("");
    const validLines = lines.filter((l) => l.rawMaterialId && Number(l.quantity) > 0);
    if (validLines.length === 0) {
      setError("Agregá al menos un insumo");
      return;
    }
    startTransition(async () => {
      try {
        await createAndReceivePurchase({
          supplierId: supplierId || undefined,
          invoiceNumber: invoiceNumber || undefined,
          notes: notes || undefined,
          items: validLines.map((l) => ({
            rawMaterialId: l.rawMaterialId,
            quantity: Number(l.quantity),
            unit: l.unit as "KG" | "G" | "LT" | "ML" | "UNIT",
            unitCostCents: Math.round(Number(l.unitCost)),
          })),
        });
        setLines([{ ...EMPTY_LINE }]);
        setSupplierId("");
        setInvoiceNumber("");
        setNotes("");
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error al registrar compra");
      }
    });
  }

  return (
    <div className="card p-4 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Proveedor</label>
          <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Sin proveedor</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Nro. comprobante</label>
          <input className="input" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="Opcional" />
        </div>
      </div>

      <div>
        <label className="label mb-2">Insumos</label>
        <div className="space-y-2">
          {lines.map((line, idx) => (
            <div key={idx} className="flex gap-2 items-end">
              <div className="flex-1">
                <select
                  className="input text-sm"
                  value={line.rawMaterialId}
                  onChange={(e) => onMaterialSelect(idx, e.target.value)}
                >
                  <option value="">Seleccionar insumo...</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>
                  ))}
                </select>
              </div>
              <input
                className="input w-20 text-sm"
                type="number"
                step="0.01"
                min="0"
                placeholder="Cant."
                value={line.quantity}
                onChange={(e) => updateLine(idx, "quantity", e.target.value)}
              />
              <select
                className="input w-20 text-sm"
                value={line.unit}
                onChange={(e) => updateLine(idx, "unit", e.target.value)}
              >
                {["KG", "G", "LT", "ML", "UNIT"].map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
              <input
                className="input w-24 text-sm"
                type="number"
                step="1"
                min="0"
                placeholder="$ c/u (¢)"
                value={line.unitCost}
                onChange={(e) => updateLine(idx, "unitCost", e.target.value)}
              />
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeLine(idx)}
                  className="text-red-400 hover:text-red-300 px-1 text-lg"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
        <button type="button" onClick={addLine} className="mt-2 text-sm text-brand-400 hover:underline">
          + Agregar insumo
        </button>
      </div>

      <div>
        <label className="label">Notas</label>
        <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />
      </div>

      <div className="flex items-center justify-between">
        <span className="text-sm text-th-text-muted">
          Total: ${(total / 100).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
        </span>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isPending}
          className="btn-primary"
        >
          {isPending ? "Registrando..." : "Registrar y recibir"}
        </button>
      </div>

      {error && <p className="text-red-400 text-sm">{error}</p>}
    </div>
  );
}
