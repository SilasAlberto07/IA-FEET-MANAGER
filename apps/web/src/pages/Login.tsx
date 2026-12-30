import { useEffect, useState, type FormEvent } from 'react';
import { ErrorNote } from '../components/ui.tsx';
import { api, RequestError } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';

type Mode = 'login' | 'setup' | 'activate' | 'forgot' | 'code' | 'reset';
const ENDPOINT = { login: '/auth/login', setup: '/setup', activate: '/activate', forgot: '/auth/recovery', code: '/auth/recovery/code', reset: '/auth/recovery/password' } as const;

export function Login({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>();
  const [onlyOnComputer, setOnlyOnComputer] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  useEffect(() => {
    api<{ needed: boolean; onlyOnComputer: boolean; recovery: boolean }>('/setup').then((s) => { setMode(s.needed ? 'setup' : 'login'); setOnlyOnComputer(s.onlyOnComputer); setRecovery(s.recovery); }, () => setMode('login'));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (mode === 'reset' && fields.password !== fields.confirm) return setError(new RequestError(400, 'passwords_differ'));
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'forgot') {
        await api(ENDPOINT.forgot, { method: 'POST', body: fields });
        setEmail(fields.email!); setResent(false); setMode('code');
      } else if (mode === 'code') {
        setToken((await api<{ token: string }>(ENDPOINT.code, { method: 'POST', body: { email, code: fields.code } })).token);
        setMode('reset');
      } else {
        await api(ENDPOINT[mode!], { method: 'POST', body: mode === 'reset' ? { token, password: fields.password } : fields });
        await onSignedIn();
      }
    } catch (e) {
      if (e instanceof RequestError) setError(e);
    } finally { setBusy(false); }
  }
  async function resend() {
    setBusy(true); setError(undefined); setResent(false);
    try { await api(ENDPOINT.forgot, { method: 'POST', body: { email } }); setResent(true); } catch (e) { if (e instanceof RequestError) setError(e); } finally { setBusy(false); }
  }
  const go = (next: Mode) => { setError(undefined); setMode(next); };
  if (!mode) return <p className="muted pad" role="status">{t('state.loading')}</p>;
  return (
    <main className="login">
      <div className="login-brand"><img src="/icon.svg" alt="" width="44" height="44" /><p className="login-name">AI Fleet Manager</p><p>{t('login.intro')}</p></div>
      <form onSubmit={submit} key={mode}>
        <h1>{t(`${mode}.title`)}</h1>
        {mode !== 'login' && <p className="muted">{t(`${mode}.hint`)}{mode === 'code' && <> <b>{email}</b></>}</p>}
        {onlyOnComputer && <p className="note">{t('setup.onlyOnComputer')}</p>}
        {mode === 'forgot' && !recovery ? <p className="note">{t('forgot.off')}</p> : <>
          {mode === 'activate' && <label>{t('activate.code')}<input name="code" className="code-input" required maxLength={20} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX" /></label>}
          {mode === 'code' && <label>{t('code.code')}<input name="code" className="code-input" required maxLength={20} inputMode="numeric" autoComplete="one-time-code" autoFocus /></label>}
          {mode === 'setup' && <label>{t('setup.name')}<input name="name" autoComplete="name" required minLength={2} maxLength={80} /></label>}
          {(mode === 'login' || mode === 'setup' || mode === 'forgot') && <label>{t('login.email')}<input name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={email} /></label>}
          {mode === 'login' && <label>{t('login.password')}<input name="password" type="password" autoComplete="current-password" required maxLength={200} /></label>}
          {(mode === 'setup' || mode === 'reset') && <label>{t(`${mode}.password`)}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></label>}
          {mode === 'reset' && <label>{t('reset.confirm')}<input name="confirm" type="password" autoComplete="new-password" required maxLength={200} /></label>}
          {error && <ErrorNote error={error} />}
          {resent && <p role="status">{t('code.resent')}</p>}
          <button className="button primary" disabled={busy}>{busy ? t('login.busy') : t(`${mode}.submit`)}</button>
        </>}
        {mode === 'login' && <><button type="button" className="link" onClick={() => go('forgot')}>{t('forgot.open')}</button><button type="button" className="button" onClick={() => go('activate')}>{t('activate.open')}</button></>}
        {mode === 'code' && <button type="button" className="link" disabled={busy} onClick={() => void resend()}>{t('code.resend')}</button>}
        {(mode !== 'login' && mode !== 'setup') && <button type="button" className="button" onClick={() => go('login')}>{t('activate.back')}</button>}
      </form>
    </main>
  );
}
