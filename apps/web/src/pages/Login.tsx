import { useState, type FormEvent } from 'react';
import { ErrorNote } from '../components/ui.tsx';
import { api, RequestError } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';

export function Login({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      await api('/auth/login', { method: 'POST', body: { email: form.get('email'), password: form.get('password') } });
      await onSignedIn();
    } catch (e) {
      if (e instanceof RequestError) setError(e);
    } finally { setBusy(false); }
  }
  return (
    <main className="login">
      <div className="login-brand"><img src="/icon.svg" alt="" width="44" height="44" /><p className="login-name">AI Fleet Manager</p><p>{t('login.intro')}</p></div>
      <form onSubmit={submit}>
        <h1>{t('login.title')}</h1>
        <label>{t('login.email')}<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
        <label>{t('login.password')}<input name="password" type="password" autoComplete="current-password" required maxLength={200} /></label>
        {error && <ErrorNote error={error} />}
        <button className="button primary" disabled={busy}>{busy ? t('login.busy') : t('login.submit')}</button>
      </form>
    </main>
  );
}
