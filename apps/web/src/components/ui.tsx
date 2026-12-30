import type { Sourced } from '@fleet/shared';
import { Component, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Loaded, RequestError } from '../lib/api.ts';
import { I18nContext, useI18n, type Key } from '../lib/i18n.ts';

export const DemoTag = () => <span className="demo-tag">DEMO DATA</span>;

export function Page({ title, demo, action, children }: { title: string; demo?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="page-head"><h1>{title}</h1>{demo && <DemoTag />}{action && <div className="page-action">{action}</div>}</header>
      {children}
    </>
  );
}

export function Panel({ title, hint, demo, children, className = '' }: { title: string; hint?: string; demo?: boolean; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-head"><h2>{title}</h2>{demo && <DemoTag />}{hint && <p>{hint}</p>}</div>
      {children}
    </section>
  );
}

/** Nenhum sistema ligado: não é um erro, é uma etapa que falta. */
export function NotConnected() {
  const { t } = useI18n();
  return <section className="panel connect"><h2>{t('connect.title')}</h2><p>{t('connect.text')}</p><p className="muted">{t('connect.demo')}</p><Link className="button" to="/settings">{t('connect.go')}</Link></section>;
}

export function ErrorNote({ error, onRetry }: { error: RequestError; onRetry?: () => void }) {
  const { t, tv } = useI18n();
  const known = tv('error', error.code);
  return (
    <div className="note note-error" role="alert">
      <p>{known === error.code ? t('error.unknown') : known}</p>
      {error.status >= 500 && error.requestId && <p className="muted">{t('state.code')}: {error.requestId}</p>}
      {onRetry && error.status !== 403 && <button className="button" onClick={onRetry}>{t('state.retry')}</button>}
    </div>
  );
}

/** Mostra carregando, erro ou conteúdo. */
export function Load<T>({ from, children }: { from: Loaded<T>; children: (data: T) => ReactNode }) {
  const { t } = useI18n();
  if (from.error?.code === 'integration_not_configured') return <NotConnected />;
  if (from.error) return <ErrorNote error={from.error} onRetry={() => void from.reload()} />;
  if (from.data === undefined) return <p className="muted" role="status">{t('state.loading')}</p>;
  return <>{children(from.data)}</>;
}

const TONES: Record<string, string> = {
  available: 'good', completed: 'quiet', done: 'quiet', active: 'blue', rented: 'blue', in_progress: 'blue', upcoming: 'sky', scheduled: 'sky',
  late: 'red', overdue: 'red', waiting: 'amber', paid: 'quiet', pending: 'sky', resolved: 'quiet', cancelled: 'quiet',
  maintenance: 'amber', warning: 'amber', critical: 'red', info: 'sky', planned: 'plan', in_development: 'amber', paused: 'quiet', open: 'sky',
};
export const Status = ({ value, prefix = 'status' }: { value: string; prefix?: string }) => {
  const { tv } = useI18n();
  return <span className={`status tone-${TONES[value] ?? 'quiet'}`}>{tv(prefix, value)}</span>;
};

const PAGE_ROWS = 30;
export interface Column<T> { title: Key; cell: (row: T) => ReactNode; numeric?: boolean; main?: boolean }

/** Tabela no computador; no celular cada linha vira um cartão, com o nome da coluna ao lado do valor. */
export function DataTable<T extends { id: string }>({ rows, columns, label, statusOf }: { rows: T[]; columns: Column<T>[]; label: string; statusOf?: (row: T) => string }) {
  const { t, tv } = useI18n();
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(PAGE_ROWS);
  const options = statusOf ? [...new Set(rows.map(statusOf))] : [];
  const visible = filter && statusOf ? rows.filter((r) => statusOf(r) === filter) : rows;
  return (
    <div className="table-block">
      {statusOf && (
        <div className="table-tools">
          <label>{t('filter.status')}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{t('filter.all')}</option>
              {options.map((o) => <option key={o} value={o}>{tv('status', o)}</option>)}
            </select>
          </label>
          <span className="muted" aria-live="polite">{visible.length} {t('table.count')}</span>
        </div>
      )}
      {visible.length === 0 ? <p className="muted pad">{t('state.empty')}</p> : (
        <table role="table" aria-label={label}>
          <thead role="rowgroup"><tr role="row">{columns.map((c) => <th role="columnheader" key={c.title} className={c.numeric ? 'num' : ''}>{t(c.title)}</th>)}</tr></thead>
          <tbody role="rowgroup">
            {visible.slice(0, limit).map((row) => (
              <tr role="row" key={row.id}>
                {columns.map((c) => <td role="cell" key={c.title} data-label={t(c.title)} className={`${c.numeric ? 'num' : ''} ${c.main ? 'main' : ''}`}>{c.cell(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {visible.length > limit && <button className="button more" onClick={() => setLimit(limit + PAGE_ROWS)}>{t('watch.more')} ({visible.length - limit})</button>}
    </div>
  );
}

export const isDemo = (sourced: Sourced<unknown> | undefined) => sourced?.source === 'demo';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  static contextType = I18nContext;
  declare context: React.ContextType<typeof I18nContext>;
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="note note-error" role="alert"><p>{this.context.t('state.crash')}</p><button className="button" onClick={() => location.reload()}>{this.context.t('state.reload')}</button></div>;
  }
}
