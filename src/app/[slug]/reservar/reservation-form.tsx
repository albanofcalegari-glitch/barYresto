"use client";

import { useState, useTransition, useCallback } from "react";

interface TimeSlot {
  time: string;
  available: boolean;
  availableSeats: number;
  shift: "lunch" | "dinner";
}

interface AvailabilityResponse {
  slots: TimeSlot[];
  closed: boolean;
  past?: boolean;
}

export function ReservationForm({
  action,
  restaurantName,
  slug,
  waLink,
  cancelBaseUrl,
}: {
  action: (formData: FormData) => Promise<string>;
  restaurantName: string;
  slug: string;
  waLink: string | null;
  cancelBaseUrl: string;
}) {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState("");
  const [pax, setPax] = useState(2);
  const [selectedTime, setSelectedTime] = useState("");
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [closed, setClosed] = useState(false);
  const [slotsLoaded, setSlotsLoaded] = useState(false);

  const [submittedDate, setSubmittedDate] = useState("");
  const [submittedTime, setSubmittedTime] = useState("");
  const [submittedPax, setSubmittedPax] = useState(0);

  const todayLocal = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

  const fetchSlots = useCallback(
    async (d: string, p: number) => {
      if (!d) return;
      setLoadingSlots(true);
      setSelectedTime("");
      setError(null);
      try {
        const res = await fetch(`/api/${slug}/availability?date=${d}&pax=${p}`);
        if (!res.ok) throw new Error("Error al consultar disponibilidad");
        const data: AvailabilityResponse = await res.json();
        if (data.past) {
          setSlots([]);
          setClosed(false);
          setSlotsLoaded(true);
          setError("No se puede reservar en una fecha pasada");
        } else {
          setSlots(data.slots);
          setClosed(data.closed);
          setSlotsLoaded(true);
        }
      } catch {
        setError("No se pudo consultar la disponibilidad");
        setSlots([]);
        setSlotsLoaded(true);
      } finally {
        setLoadingSlots(false);
      }
    },
    [slug],
  );

  function handleDateChange(newDate: string) {
    setDate(newDate);
    setSlotsLoaded(false);
    setSelectedTime("");
    if (newDate) fetchSlots(newDate, pax);
  }

  function handlePaxChange(newPax: number) {
    setPax(newPax);
    if (date) {
      setSlotsLoaded(false);
      setSelectedTime("");
      fetchSlots(date, newPax);
    }
  }

  function handleSubmit(formData: FormData) {
    setError(null);
    setSubmittedDate(date);
    setSubmittedTime(selectedTime);
    setSubmittedPax(pax);
    startTransition(async () => {
      try {
        const t = await action(formData);
        setToken(t);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error al reservar");
      }
    });
  }

  if (token) {
    const formatted = submittedDate
      ? new Date(submittedDate + "T12:00:00").toLocaleDateString("es-AR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "";

    return (
      <div className="text-center space-y-5 max-w-xl mx-auto bg-surface-elevated border border-th-border p-8 md:p-10">
        <div className="text-gold text-5xl font-serif">✓</div>
        <h2 className="font-serif text-2xl md:text-3xl">Reserva recibida</h2>

        <div className="text-left bg-black/20 border border-th-border p-5 space-y-2 text-sm">
          <p><span className="text-th-text-muted">Restaurante:</span> {restaurantName}</p>
          <p><span className="text-th-text-muted">Fecha:</span> {formatted}</p>
          <p><span className="text-th-text-muted">Hora:</span> {submittedTime} hs</p>
          <p><span className="text-th-text-muted">Personas:</span> {submittedPax}</p>
          <p><span className="text-th-text-muted">Estado:</span>{" "}
            <span className="text-amber-400">Pendiente de confirmación</span>
          </p>
        </div>

        <p className="text-th-text-muted font-light text-sm">
          Guardá este código por si necesitás cancelar:
        </p>
        <div className="flex items-center justify-center gap-2">
          <span className="font-mono bg-surface-elevated border border-th-border px-4 py-2 text-sm text-gold">
            {token}
          </span>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(token)}
            className="text-xs text-zinc-500 hover:text-gold border border-th-border px-3 py-2 transition-colors"
          >
            Copiar
          </button>
        </div>

        <div className="pt-2">
          <a
            href={`${cancelBaseUrl}?token=${token}`}
            className="text-sm text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            ¿Necesitás cancelar? →
          </a>
        </div>
      </div>
    );
  }

  const lunchSlots = slots.filter((s) => s.shift === "lunch");
  const dinnerSlots = slots.filter((s) => s.shift === "dinner");
  const hasAvailable = slots.some((s) => s.available);

  return (
    <form
      action={handleSubmit}
      className="space-y-6 max-w-xl mx-auto bg-surface-elevated border border-th-border p-6 md:p-8"
    >
      {error && (
        <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 p-3">
          {error}
        </div>
      )}

      {/* Step 1: Date + Pax */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs uppercase tracking-widest text-th-text-muted mb-2">
            Fecha *
          </label>
          <input
            type="date"
            required
            min={todayLocal}
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
            className="w-full bg-surface-elevated border border-th-border px-4 py-3 text-sm focus:outline-none focus:border-gold transition-colors"
          />
        </div>
        <div>
          <label className="block text-xs uppercase tracking-widest text-th-text-muted mb-2">
            Personas *
          </label>
          <select
            value={pax}
            onChange={(e) => handlePaxChange(Number(e.target.value))}
            className="w-full bg-surface-elevated border border-th-border px-4 py-3 text-sm focus:outline-none focus:border-gold transition-colors"
          >
            {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "persona" : "personas"}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Step 2: Slot selection */}
      {loadingSlots && (
        <div className="text-center py-6 text-sm text-th-text-muted">
          Consultando disponibilidad...
        </div>
      )}

      {slotsLoaded && !loadingSlots && closed && (
        <div className="text-center py-6 text-sm text-amber-400 bg-amber-500/10 border border-amber-500/20 p-4">
          El restaurante no tiene horarios cargados para este día.
        </div>
      )}

      {slotsLoaded && !loadingSlots && !closed && slots.length === 0 && !error && (
        <div className="text-center py-6 text-sm text-amber-400 bg-amber-500/10 border border-amber-500/20 p-4">
          No hay turnos disponibles para esta fecha.
        </div>
      )}

      {slotsLoaded && !loadingSlots && slots.length > 0 && (
        <div className="space-y-4">
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="time" value={selectedTime} />
          <input type="hidden" name="pax" value={pax} />

          {lunchSlots.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-widest text-th-text-muted mb-2">
                Almuerzo
              </p>
              <div className="flex flex-wrap gap-2">
                {lunchSlots.map((s) => (
                  <button
                    key={s.time}
                    type="button"
                    disabled={!s.available}
                    onClick={() => setSelectedTime(s.time)}
                    className={`px-4 py-2 text-sm border transition-colors ${
                      selectedTime === s.time
                        ? "border-gold bg-gold/20 text-gold"
                        : s.available
                          ? "border-th-border hover:border-gold/50 text-th-text"
                          : "border-th-border/50 text-zinc-600 cursor-not-allowed opacity-50"
                    }`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            </div>
          )}

          {dinnerSlots.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-widest text-th-text-muted mb-2">
                Cena
              </p>
              <div className="flex flex-wrap gap-2">
                {dinnerSlots.map((s) => (
                  <button
                    key={s.time}
                    type="button"
                    disabled={!s.available}
                    onClick={() => setSelectedTime(s.time)}
                    className={`px-4 py-2 text-sm border transition-colors ${
                      selectedTime === s.time
                        ? "border-gold bg-gold/20 text-gold"
                        : s.available
                          ? "border-th-border hover:border-gold/50 text-th-text"
                          : "border-th-border/50 text-zinc-600 cursor-not-allowed opacity-50"
                    }`}
                  >
                    {s.time}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!hasAvailable && (
            <p className="text-sm text-amber-400 text-center">
              Todos los horarios están completos. Probá otra fecha o menos personas.
            </p>
          )}
        </div>
      )}

      {/* Step 3: Personal data (shown after slot selected) */}
      {selectedTime && (
        <div className="space-y-4 border-t border-th-border pt-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs uppercase tracking-widest text-th-text-muted mb-2">
                Nombre *
              </label>
              <input
                name="contactName"
                required
                minLength={2}
                maxLength={80}
                className="w-full bg-surface-elevated border border-th-border px-4 py-3 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-gold transition-colors"
                placeholder="Tu nombre"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-widest text-th-text-muted mb-2">
                Teléfono *
              </label>
              <input
                name="contactPhone"
                required
                type="tel"
                className="w-full bg-surface-elevated border border-th-border px-4 py-3 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-gold transition-colors"
                placeholder="11 2345-6789"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-widest text-th-text-muted mb-2">
              Email (opcional)
            </label>
            <input
              name="contactEmail"
              type="email"
              className="w-full bg-surface-elevated border border-th-border px-4 py-3 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-gold transition-colors"
              placeholder="tu@email.com"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-widest text-th-text-muted mb-2">
              Notas (opcional)
            </label>
            <textarea
              name="notes"
              maxLength={500}
              rows={2}
              className="w-full bg-surface-elevated border border-th-border px-4 py-3 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-gold transition-colors"
              placeholder="Cumpleaños, alergias, silla para bebé..."
            />
          </div>

          <button
            type="submit"
            disabled={pending || !selectedTime}
            className="pub-btn-gold w-full py-4 disabled:opacity-50"
          >
            {pending ? "Enviando..." : `Reservar en ${restaurantName}`}
          </button>

          <p className="text-xs text-zinc-600 text-center font-light">
            Al enviar, aceptás que te contactemos para confirmar la reserva.
          </p>
        </div>
      )}
    </form>
  );
}
