import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { safeUpdateRestaurantInfo } from "@/modules/cms/safe-actions";
import { SafeForm } from "@/components/safe-form";
import { SUPPORTED_CURRENCIES } from "@/lib/utils";

export const metadata = { title: "Configuración" };

export default async function ConfigPage() {
  await requirePermission("restaurant.edit");
  const { restaurant } = await requireCurrentRestaurant();

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-heading font-bold mb-1">Configuración</h1>
      <p className="text-sm text-th-text-muted mb-6">
        Datos del restaurante y URL publica.
      </p>

      <SafeForm action={safeUpdateRestaurantInfo} className="card space-y-4" successMessage="Guardado" resetOnSuccess={false}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="label">Nombre *</label>
            <input
              name="name"
              required
              defaultValue={restaurant.name}
              maxLength={80}
              minLength={2}
              className="input"
            />
          </div>
          <div>
            <label className="label">Slug (URL publica) *</label>
            <input
              name="slug"
              required
              defaultValue={restaurant.slug}
              maxLength={40}
              minLength={2}
              pattern="[a-z0-9][a-z0-9\-]*[a-z0-9]"
              className="input font-mono"
            />
            <p className="text-xs text-th-text-muted mt-1">{process.env.APP_BASE_URL?.replace(/^https?:\/\//, "") ?? "baryresto.qngine.com.ar"}/{restaurant.slug}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="label">Teléfono</label>
            <input
              name="phone"
              defaultValue={restaurant.phone ?? ""}
              placeholder="+54 11 4444-5555"
              className="input"
            />
          </div>
          <div>
            <label className="label">WhatsApp (con código país)</label>
            <input
              name="whatsappPhone"
              defaultValue={restaurant.whatsappPhone ?? ""}
              placeholder="5491144445555"
              className="input"
            />
            <p className="text-xs text-th-text-muted mt-1">Sin + ni espacios. Ej: 5491144445555</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="label">Dirección</label>
            <input
              name="address"
              defaultValue={restaurant.address ?? ""}
              placeholder="Av. Corrientes 1234, CABA"
              className="input"
            />
          </div>
          <div>
            <label className="label">Moneda principal</label>
            <select name="currency" defaultValue={restaurant.currency} className="input">
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="label">Moneda secundaria (turismo)</label>
            <select name="secondaryCurrency" defaultValue={restaurant.secondaryCurrency ?? ""} className="input">
              <option value="">Ninguna</option>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
            <p className="text-xs text-th-text-muted mt-1">Se muestra como referencia en la carta pública</p>
          </div>
          <div>
            <label className="label">Tipo de cambio</label>
            <input
              name="exchangeRate"
              type="number"
              step="0.01"
              min="0.01"
              defaultValue={restaurant.exchangeRate}
              className="input"
            />
            <p className="text-xs text-th-text-muted mt-1">
              1 unidad de moneda principal = X de secundaria
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-4 border-t">
          <button className="btn-primary">Guardar</button>
        </div>
      </SafeForm>

      <div className="mt-8 card bg-surface-elevated border-th-border text-sm">
        <div className="font-semibold mb-2">Datos de la cuenta</div>
        <dl className="grid grid-cols-[140px_1fr] gap-y-1 text-th-text-muted">
          <dt>Zona horaria</dt>
          <dd>{restaurant.timezone}</dd>
          <dt>Estado</dt>
          <dd>{restaurant.status}</dd>
        </dl>
      </div>
    </div>
  );
}
