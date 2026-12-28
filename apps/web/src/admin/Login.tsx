import { useState, type FormEvent } from 'react';
import { AdminLoginSchema } from '@tune/shared';
import controls from '../styles/controls.module.css';
import { AdminApiError, type AdminApi } from './api';
import { errorMessage, WRONG_PASSWORD } from './messages';
import styles from './admin.module.css';

function loginMessage(err: unknown): string {
  return err instanceof AdminApiError && err.code === 'UNAUTHORIZED' ? WRONG_PASSWORD : errorMessage(err);
}

export function Login(props: { api: AdminApi; notice: string | null; onLogin: (token: string) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password === '') return setError('Enter the admin password.');
    if (!AdminLoginSchema.safeParse({ password }).success) return setError(WRONG_PASSWORD);
    setBusy(true);
    setError(null);
    try {
      const { token } = await props.api.login(password);
      props.onLogin(token);
    } catch (err) {
      setError(loginMessage(err));
      setBusy(false);
    }
  };

  return (
    <main className={styles.login}>
      <form className={controls.panel} onSubmit={(e) => void submit(e)} noValidate>
        <h2 className={styles.heading}>Log in</h2>
        {props.notice ? (
          <p className={styles.loginNotice} role="status">
            {props.notice}
          </p>
        ) : null}
        <label className={controls.label} htmlFor="admin-password">
          Password
        </label>
        <input
          id="admin-password"
          className={controls.input}
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          aria-invalid={error !== null}
          aria-describedby="login-error"
          onChange={(e) => setPassword(e.target.value)}
        />
        <p id="login-error" className={styles.fieldError} role="alert">
          {error}
        </p>
        <button type="submit" className={`${controls.button} ${styles.full}`} disabled={busy}>
          {busy ? 'Logging in' : 'Log in'}
        </button>
      </form>
    </main>
  );
}
