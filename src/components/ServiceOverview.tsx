import { useState } from 'react';
import { Icon, type IconName } from './Icon';
import { money } from '../lib/format';
import type { Diagnostico } from '../types/api';

interface Props {
  diagnostico: Diagnostico | null;
  latenciaMs: number | null;
  online: boolean | null;
  error: string | null;
  onRetry: () => void;
}

const CAPACIDADES: { icon: IconName; titulo: string; texto: string }[] = [
  {
    icon: 'seat',
    titulo: 'Mapa del bus en vivo',
    texto: 'Estado de cada asiento (2 + pasillo + 2): libre, apartado por ti, apartado por otro pasajero o vendido.',
  },
  {
    icon: 'lock',
    titulo: 'Bloqueo temporal',
    texto: 'Aparta los asientos mientras el pasajero paga. Es todo o nada: si uno falla, no se bloquea ninguno.',
  },
  {
    icon: 'banknote',
    titulo: 'El precio lo calcula el servidor',
    texto: 'Precio de la ruta + descuento por volumen. El navegador nunca envía el importe, así que no se puede manipular.',
  },
  {
    icon: 'card',
    titulo: 'Cobro con PayPal',
    texto: 'Crea la orden, captura el pago y solo entonces convierte el bloqueo en reserva. Un reintento no cobra dos veces.',
  },
];

const FLUJO: { metodo: string; ruta: string; texto: string }[] = [
  { metodo: 'GET', ruta: '/api/asientos/view-model', texto: 'Pinta el bus' },
  { metodo: 'POST', ruta: '/api/asientos/reservar', texto: 'Aparta los asientos' },
  { metodo: 'POST', ruta: '/api/checkout/crear-orden', texto: 'Crea la orden en PayPal' },
  { metodo: 'POST', ruta: '/api/checkout/capturar-orden', texto: 'Cobra y confirma' },
];

const ENDPOINTS: { metodo: string; ruta: string; texto: string }[] = [
  { metodo: 'GET', ruta: '/api/asientos/view-model', texto: 'Mapa completo del bus para una ruta y fecha' },
  { metodo: 'GET', ruta: '/api/asientos/disponibles', texto: 'Asientos libres (contrato original)' },
  { metodo: 'POST', ruta: '/api/asientos/reservar', texto: 'Bloquear uno o varios asientos' },
  { metodo: 'DELETE', ruta: '/api/asientos/holds', texto: 'Liberar bloqueos (idempotente)' },
  { metodo: 'POST', ruta: '/api/asientos/calcular-precio', texto: 'Cotizar N asientos con el precio de la ruta' },
  { metodo: 'POST', ruta: '/api/checkout/crear-orden', texto: 'Orden de pago a partir de los bloqueos' },
  { metodo: 'POST', ruta: '/api/checkout/capturar-orden', texto: 'Cobrar y convertir en reserva' },
  { metodo: 'GET', ruta: '/api/reportes/resumen', texto: 'Ingresos, ocupación y embudo de ventas' },
  { metodo: 'GET', ruta: '/api/sistema/diagnostico', texto: 'Estado del despliegue (lo que ves aquí)' },
];

const CLAVE_OCULTO = 'seat-api:overview-oculto';

function leerOculto() {
  try {
    return localStorage.getItem(CLAVE_OCULTO) === '1';
  } catch {
    return false;
  }
}

function minutos(ms: number) {
  return `${Math.round(ms / 60000)} min`;
}

/**
 * Qué hace este microservicio, contado para quien lo ve por primera vez.
 *
 * Antes la página solo mostraba una píldora de estado ("API conectada" o "API
 * sin respuesta"). Para presentar el proyecto eso no basta: hay que poder
 * explicar qué resuelve el servicio, quién lo consume y cómo encaja con
 * PayPal. Los datos de la columna "En vivo" salen de `/api/sistema/diagnostico`,
 * no están escritos a mano, así que también sirven de prueba de que el
 * despliegue funciona.
 */
export function ServiceOverview({ diagnostico, latenciaMs, online, error, onRetry }: Props) {
  const [oculto, setOculto] = useState(leerOculto);

  const alternar = () => {
    setOculto((actual) => {
      const siguiente = !actual;
      try {
        localStorage.setItem(CLAVE_OCULTO, siguiente ? '1' : '0');
      } catch {
        /* almacenamiento bloqueado: solo se pierde la preferencia */
      }
      return siguiente;
    });
  };

  const precios = diagnostico?.precios;
  const tramos = precios
    ? Object.entries(precios.tramosDescuento)
        .map(([desde, pct]) => ({ desde: Number(desde), pct: Math.round(pct * 100) }))
        .sort((a, b) => a.desde - b.desde)
    : [];

  const estado =
    online === null
      ? { clase: 'overview__state--wait', texto: 'Comprobando…' }
      : online
        ? { clase: 'overview__state--ok', texto: latenciaMs != null ? `En línea · ${latenciaMs} ms` : 'En línea' }
        : { clase: 'overview__state--bad', texto: 'Sin respuesta' };

  return (
    <section className="glass overview" aria-labelledby="overview-title">
      <div className="overview__head">
        <div>
          <span className="overview__eyebrow">
            <Icon name="server" size={14} /> Microservicio · Seat API v{diagnostico?.version ?? '2'}
          </span>
          <h2 id="overview-title" className="overview__title">
            Asientos y cobro de los boletos de CulturalTrip
          </h2>
          {!oculto && (
            <p className="overview__lead">
              CulturalTrip no maneja el inventario del bus ni habla con PayPal directamente: se lo pide a este
              servicio por HTTP. Aquí vive la regla de qué asiento está libre, cuánto cuesta y cuándo queda vendido.
              Esta misma página es una demostración del flujo completo.
            </p>
          )}
        </div>
        <button type="button" className="btn overview__toggle" onClick={alternar} aria-expanded={!oculto}>
          <Icon name={oculto ? 'info' : 'x'} size={15} /> {oculto ? 'Qué hace este servicio' : 'Ocultar explicación'}
        </button>
      </div>

      {!oculto && (
        <>
          <div className="overview__grid">
            <div className="overview__caps">
              {CAPACIDADES.map((cap) => (
                <article key={cap.titulo} className="glass--flat overview__cap">
                  <span className="overview__cap-icon" aria-hidden="true">
                    <Icon name={cap.icon} size={18} />
                  </span>
                  <div>
                    <h3>{cap.titulo}</h3>
                    <p>{cap.texto}</p>
                  </div>
                </article>
              ))}
            </div>

            <aside className="glass--flat overview__live" aria-label="Estado en vivo del servicio">
              <div className="overview__live-head">
                <span>
                  <Icon name="activity" size={15} /> En vivo
                </span>
                <span className={`overview__state ${estado.clase}`}>{estado.texto}</span>
              </div>

              {online === false ? (
                <div className="overview__offline">
                  <p>{error ?? 'El servicio no respondió.'}</p>
                  <p className="overview__muted">
                    En Vercel la primera petición tras un rato sin uso puede tardar unos segundos.
                  </p>
                  <button type="button" className="btn btn--primary" onClick={onRetry}>
                    <Icon name="refresh" size={15} /> Reintentar
                  </button>
                </div>
              ) : (
                <dl className="overview__facts">
                  <div>
                    <dt>Plataforma</dt>
                    <dd>{diagnostico?.entorno.plataforma ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>PayPal</dt>
                    <dd>
                      {diagnostico
                        ? diagnostico.pagos.configurado
                          ? `Conectado (${diagnostico.pagos.modo})`
                          : 'Sin credenciales'
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Precio base</dt>
                    <dd>{precios ? money(precios.precioUnitario, precios.moneda) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Asientos por bus</dt>
                    <dd>{diagnostico?.asientos.totalPorBus ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Bloqueo dura</dt>
                    <dd>{diagnostico ? minutos(diagnostico.asientos.holdTtlMs) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Bloqueos activos</dt>
                    <dd>{diagnostico?.asientos.holdsActivos ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Reservas confirmadas</dt>
                    <dd>{diagnostico?.asientos.reservasConfirmadas ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Órdenes pagadas</dt>
                    <dd>{diagnostico?.pagos.ordenes.pagadas ?? '—'}</dd>
                  </div>
                </dl>
              )}

              {tramos.length > 0 && (
                <div className="overview__tiers" aria-label="Descuentos por volumen">
                  {tramos.map((t) => (
                    <span key={t.desde} className="overview__tier">
                      {t.desde}
                      {t.desde === tramos[tramos.length - 1].desde ? '+' : ''} asientos <strong>−{t.pct}%</strong>
                    </span>
                  ))}
                </div>
              )}

              <div className="overview__links">
                <a className="btn" href="/api-docs" target="_blank" rel="noopener noreferrer">
                  <Icon name="book" size={15} /> Documentación
                </a>
                <a className="btn" href="/api/sistema/diagnostico" target="_blank" rel="noopener noreferrer">
                  <Icon name="code" size={15} /> Diagnóstico
                </a>
              </div>
            </aside>
          </div>

          <div className="overview__flow" aria-label="Cómo lo consume CulturalTrip">
            <div className="overview__actors">
              <span className="overview__actor">
                <Icon name="users" size={15} /> CulturalTrip
              </span>
              <Icon name="arrow-right" size={14} />
              <span className="overview__actor overview__actor--me">
                <Icon name="server" size={15} /> Seat API
              </span>
              <Icon name="arrow-right" size={14} />
              <span className="overview__actor">
                <Icon name="card" size={15} /> PayPal
              </span>
            </div>
            <ol className="overview__steps">
              {FLUJO.map((paso, i) => (
                <li key={paso.ruta}>
                  <span className="overview__step-num">{i + 1}</span>
                  <span>
                    <strong>{paso.texto}</strong>
                    <code>
                      {paso.metodo} {paso.ruta}
                    </code>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <details className="overview__endpoints">
            <summary>
              <Icon name="layers" size={15} /> Endpoints principales y arquitectura
            </summary>
            <p className="overview__muted">
              {diagnostico?.arquitectura ?? 'Arquitectura hexagonal (puertos y adaptadores) con MVC en la capa HTTP'}.
              El dominio no sabe que existen Express ni PayPal: cambiar el almacenamiento o la pasarela es cambiar un
              adaptador.
            </p>
            <table>
              <tbody>
                {ENDPOINTS.map((e) => (
                  <tr key={`${e.metodo}-${e.ruta}`}>
                    <td>
                      <span className={`overview__verb overview__verb--${e.metodo.toLowerCase()}`}>{e.metodo}</span>
                    </td>
                    <td>
                      <code>{e.ruta}</code>
                    </td>
                    <td>{e.texto}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
