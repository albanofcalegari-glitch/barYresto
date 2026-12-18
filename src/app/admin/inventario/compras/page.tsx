import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import Link from "next/link";
import { PurchaseForm } from "./purchase-form";

export const metadata = { title: "Compras" };

export default async function ComprasPage() {
  await requirePermission("inventory.stock");
  const { restaurant } = await requireCurrentRestaurant();

  const [suppliers, materials, recentPOs] = await Promise.all([
    prisma.supplier.findMany({
      where: { restaurantId: restaurant.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.rawMaterial.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: true, costPerUnit: true },
    }),
    prisma.purchaseOrder.findMany({
      where: { restaurantId: restaurant.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        supplier: { select: { name: true } },
        items: { select: { rawMaterial: { select: { name: true } }, quantity: true, unit: true } },
      },
    }),
  ]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold">Compras</h1>
          <p className="text-sm text-th-text-muted">Registrar ingreso de mercadería</p>
        </div>
        <Link href="/admin/inventario" className="btn-ghost !text-sm">← Inventario</Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h2 className="text-lg font-semibold mb-3">Nueva compra</h2>
          <PurchaseForm
            suppliers={suppliers}
            materials={materials.map((m) => ({
              ...m,
              costPerUnit: Number(m.costPerUnit),
            }))}
          />
        </div>

        <div>
          <h2 className="text-lg font-semibold mb-3">Últimas compras</h2>
          <div className="space-y-2">
            {recentPOs.length === 0 && (
              <div className="card text-center text-th-text-muted py-8">Sin compras registradas.</div>
            )}
            {recentPOs.map((po) => (
              <div key={po.id} className="card p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium">
                    {po.supplier?.name ?? "Sin proveedor"}
                    {po.invoiceNumber && <span className="text-th-text-muted ml-2">#{po.invoiceNumber}</span>}
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded ${
                    po.status === "RECEIVED" ? "bg-green-500/10 text-green-400" :
                    po.status === "CANCELED" ? "bg-red-500/10 text-red-400" :
                    "bg-amber-500/10 text-amber-400"
                  }`}>
                    {po.status === "RECEIVED" ? "Recibida" : po.status === "CANCELED" ? "Anulada" : "Borrador"}
                  </span>
                </div>
                <div className="text-xs text-th-text-muted">
                  {po.items.map((i) => `${Number(i.quantity)} ${i.unit} ${i.rawMaterial.name}`).join(", ")}
                </div>
                <div className="text-xs text-th-text-muted mt-1">
                  ${(po.totalCents / 100).toLocaleString("es-AR", { minimumFractionDigits: 2 })} ·{" "}
                  {new Date(po.date).toLocaleDateString("es-AR")}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
