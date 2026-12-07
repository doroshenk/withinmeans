import { checkingForecast, weekForecastLine, type ForecastData } from '@withinmeans/domain';
import type { Route } from '../../shell/Shell';

/** Spec §6.1: one line on whether checking covers the next 7 days. */
export function ForecastLine({
  data,
  onNavigate,
}: {
  data: ForecastData;
  onNavigate: (route: Route) => void;
}) {
  const forecast = checkingForecast(data);
  if (forecast === null) return null;
  const line = weekForecastLine(forecast, data);
  return (
    <section className={`forecast-line forecast-${line.tone}`} aria-label="Checking forecast">
      <strong>{line.title}</strong>
      <span>{line.text}</span>
      <a
        href="/accounts"
        onClick={(event) => {
          event.preventDefault();
          onNavigate('accounts');
        }}
      >
        See forecast →
      </a>
    </section>
  );
}
