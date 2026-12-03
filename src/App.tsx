import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckoutPanel } from './components/CheckoutPanel';
import { Icon } from './components/Icon';
import { SeatMap } from './components/SeatMap';
import { ServiceOverview } from './components/ServiceOverview';
import { Toasts } from './components/Toasts';
import { TopBar } from './components/TopBar';
import { TripControls } from './components/TripControls';
import { useCheckout } from './hooks/useCheckout';
import { useQuote } from './hooks/useQuote';
import { useSeatMap } from './hooks/useSeatMap';
import { useTheme } from './hooks/useTheme';
import { useToasts } from './hooks/useToasts';
import { useUserId } from './hooks/useUserId';
import { api, diagnosticoConLatencia } from './lib/api';
import { todayIso, tripDate } from './lib/format';
import type { Diagnostico, GatewayConfig } from './types/api';

export default function App() {
  const { theme, toggle } = useTheme();
  const { toasts, push, dismiss } = useToasts();
  const userId = useUserId();

  const [rutaId, setRutaId] = useState('123');
  const [fecha, setFecha] = useState(() => todayIso(7));
  // Precio por asiento de la ruta. Vacío = el BASE_PRICE del API. En
  // CulturalTrip este valor sale del catálogo de rutas (p. ej. 18 USD para
  // Guayaquil-Quito); aquí se puede escribir para probar el mismo flujo.
  const [precioTexto, setPrecioTexto] = useState('');
  const precioUnitario = (() => {
    const n = Number(precioTexto.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [gateway, setGateway] = useState<GatewayConfig | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [diagnostico, setDiagnostico] = useState<Diagnostico | null>(null);
  const [latenciaMs, setLatenciaMs] = useState<number | null>(null);
  const [errorConexion, setErrorConexion] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  const { data, loading, refreshing, error, reload, refresh } = useSeatMap({
    rutaId,
    fecha,
    userId,
    onError: (err) => push('bad', 'No se pudo cargar el bus', err.message),
  });

  const checkout = useCheckout({
    rutaId,
    fecha,
    userId,
    onInfo: push,
    onSeatsChanged: refresh,
  });

  const { quote, loading: quoteLoading } = useQuote(
    checkout.hold ? checkout.hold.asientos.length : selected.size,
    checkout.hold ? (checkout.hold.pricing?.precioUnitario ?? precioUnitario) : precioUnitario
  );

  // Estado de la conexión, diagnóstico en vivo y configuración de la pasarela.
  // Se repite al pulsar "Reintentar" (cambia `intento`).
  useEffect(() => {
    const controller = new AbortController();
    setOnline(null);

    diagnosticoConLatencia(controller.signal)
      .then(({ data, latenciaMs: ms }) => {
        setDiagnostico(data);
        setLatenciaMs(ms);
        setErrorConexion(null);
        setOnline(true);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorConexion(err instanceof Error ? err.message : 'El servicio no respondió.');
        setOnline(false);
      });

    api
      .gatewayConfig(controller.signal)
      .then(setGateway)
      .catch(() => {
        /* el panel de pago ya avisa si falta la configuración */
      });

    return () => controller.abort();
  }, [intento]);

  // Al cambiar de viaje, la selección anterior deja de tener sentido.
  useEffect(() => {
    setSelected(new Set());
  }, [rutaId, fecha]);

  /**
   * Descarta las selecciones que ya no estén libres.
   *
   * Entre dos refrescos otro comprador puede haberse quedado con un asiento
   * que este usuario tenía marcado; dejarlo seleccionado solo serviría para que
   * el bloqueo falle después.
   */
  useEffect(() => {
    if (!data || checkout.phase !== 'selecting') return;

    setSelected((current) => {
      const free = new Set(
        data.asientos.filter((seat) => seat.estado === 'disponible').map((seat) => seat.numero)
      );
      const kept = [...current].filter((numero) => free.has(numero));

      if (kept.length === current.size) return current;

      const lost = current.size - kept.length;
      push(
        'warn',
        `${lost} asiento(s) ya no están libres`,
        'Otro comprador se adelantó. Se quitaron de tu selección.'
      );
      return new Set(kept);
    });
  }, [data, checkout.phase, push]);

  const maxSeats = data?.precios.maxAsientos ?? 10;

  const toggleSeat = useCallback(
    (numero: number) => {
      setSelected((current) => {
        const next = new Set(current);

        if (next.has(numero)) {
          next.delete(numero);
          return next;
        }

        if (next.size >= maxSeats) {
          push('warn', `Máximo ${maxSeats} asientos`, 'Quita alguno para elegir otro.');
          return current;
        }

        next.add(numero);
        return next;
      });
    },
    [maxSeats, push]
  );

  const removeSeat = useCallback((numero: number) => {
    setSelected((current) => {
      const next = new Set(current);
      next.delete(numero);
      return next;
    });
  }, []);

  const handleHold = useCallback(
    (companyName?: string) => {
      void checkout.holdSeats([...selected], companyName, precioUnitario);
      setSelected(new Set());
    },
    [checkout, selected, precioUnitario]
  );

  const handleApprove = useCallback(
    async (orderId: string) => {
      await checkout.capture(orderId);
    },
    [checkout]
  );

  const seatsSelected = useMemo(() => [...selected], [selected]);
  const locked = checkout.phase !== 'selecting';

  return (
    <div className="app">
      <div className="aurora" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />

      <div className="shell">
        <TopBar gateway={gateway} online={online} latenciaMs={latenciaMs} theme={theme} onToggleTheme={toggle} />

        {/* La pista de arrancar el API en local solo tiene sentido en desarrollo:
            en producción el API vive en este mismo dominio. */}
        {online === false && import.meta.env.DEV && (
          <div className="alert alert--bad" style={{ marginBottom: 18 }}>
            <span className="alert__icon" aria-hidden="true">
              <Icon name="x-circle" size={18} />
            </span>
            <div>
              No hay respuesta del Seat API. Arráncala con{' '}
              <code>cd seat-api &amp;&amp; npm run dev</code> y reinicia este servidor para que el
              proxy la encuentre. Para ver qué puertos están en uso:{' '}
              <code>npm run puertos</code>.
            </div>
          </div>
        )}

        <ServiceOverview
          diagnostico={diagnostico}
          latenciaMs={latenciaMs}
          online={online}
          error={errorConexion}
          onRetry={() => {
            setIntento((n) => n + 1);
            reload();
          }}
        />

        <div className="layout">
          <section className="glass panel" aria-label="Mapa de asientos">
            <div className="panel__head">
              <div>
                <h1 className="panel__title">
                  <Icon name="seat" size={18} /> Elige tu asiento
                </h1>
                <p className="panel__sub">
                  Ruta {rutaId} · {tripDate(fecha)}
                  {data ? ` · ${data.resumen.disponibles} de ${data.totalAsientos} libres` : ''}
                </p>
              </div>
              {refreshing && (
                <span className="pill panel__aside">
                  <span className="pill__dot pill__dot--live" />
                  En vivo
                </span>
              )}
            </div>

            <div style={{ marginBottom: 20 }}>
              <TripControls
                rutaId={rutaId}
                fecha={fecha}
                precio={precioTexto}
                precioBase={data?.precios.precioUnitario ?? null}
                moneda={data?.precios.moneda ?? 'USD'}
                refreshing={refreshing || loading}
                locked={locked}
                onRutaChange={setRutaId}
                onFechaChange={setFecha}
                onPrecioChange={setPrecioTexto}
                onRefresh={reload}
              />
            </div>

            {locked && (
              <div className="alert alert--ok" style={{ marginBottom: 18 }}>
                <span className="alert__icon" aria-hidden="true">
                  <Icon name="lock" size={18} />
                </span>
                <div>
                  Tienes asientos bloqueados para este viaje. Completa o cancela el pago para
                  cambiar de ruta o fecha.
                </div>
              </div>
            )}

            {error && !loading && (
              <div className="alert alert--bad" style={{ marginBottom: 18 }}>
                <span className="alert__icon" aria-hidden="true">
                  <Icon name="x-circle" size={18} />
                </span>
                <div>
                  {error}
                  <button
                    type="button"
                    className="btn"
                    style={{ marginTop: 10 }}
                    onClick={reload}
                  >
                    Reintentar
                  </button>
                </div>
              </div>
            )}

            <SeatMap
              seats={data?.asientos ?? []}
              seatsPerRow={4}
              selected={selected}
              summary={data?.resumen ?? null}
              loading={loading}
              locked={locked}
              onToggle={toggleSeat}
            />
          </section>

          <div className="rail">
            <CheckoutPanel
              phase={checkout.phase}
              selected={seatsSelected}
              hold={checkout.hold}
              receipt={checkout.receipt}
              quote={quote}
              quoteLoading={quoteLoading}
              tripPricing={data?.precios ?? null}
              gateway={gateway}
              fecha={fecha}
              onRemoveSeat={removeSeat}
              onClear={() => setSelected(new Set())}
              onHold={handleHold}
              onCreateOrder={checkout.createOrder}
              onApprove={handleApprove}
              onCancelPayment={() =>
                push('warn', 'Pago cancelado', 'Tus asientos siguen bloqueados hasta que expire el tiempo.')
              }
              onPaymentError={(message) => push('bad', 'Error de PayPal', message)}
              onRelease={() => void checkout.release()}
              onExpire={checkout.expire}
              onNew={checkout.reset}
            />
          </div>
        </div>
      </div>

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
