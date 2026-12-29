import { useEffect, useMemo, useState } from 'react';
import { createAdminApi } from './api';
import { ADMIN_TOKEN_KEY } from './config';
import { Login } from './Login';
import { MESSAGES } from './messages';
import { Workspace } from './Workspace';
import styles from './admin.module.css';

type Auth = {
  token: string | null;
  /** Why the login form is showing, if there is a reason to give. */
  notice: string | null;
  /** The login ran out while someone was working: keep their form, hidden, until they log in again. */
  suspended: boolean;
};

function readToken(): string | null {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token === null) window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    else window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // Storage is blocked: the login lasts until the page is closed or refreshed.
  }
}

export function AdminPage() {
  const [auth, setAuth] = useState<Auth>(() => ({ token: readToken(), notice: null, suspended: false }));
  const { token } = auth;

  useEffect(() => {
    document.title = 'Admin - Tune Game';
  }, []);
  useEffect(() => storeToken(token), [token]);

  const api = useMemo(
    () =>
      createAdminApi({
        token,
        // A late reply to an old token must not end a new login.
        onUnauthorized: () =>
          setAuth((now) => (now.token === token ? { token: null, notice: MESSAGES.UNAUTHORIZED, suspended: true } : now)),
      }),
    [token],
  );

  const logOut = () => {
    // The token is dropped here whatever the server answers.
    api.logout().catch(() => undefined);
    setAuth({ token: null, notice: 'You are logged out.', suspended: false });
  };

  return (
    <div className={styles.page}>
      <meta name="robots" content="noindex" />
      <header className={styles.top}>
        <h1 className={styles.brand}>Tune Game admin</h1>
      </header>
      {token === null ? (
        <Login
          api={api}
          notice={auth.notice}
          onLogin={(next) => setAuth({ token: next, notice: null, suspended: false })}
        />
      ) : null}
      {token !== null || auth.suspended ? (
        <div hidden={token === null}>
          <Workspace api={api} active={token !== null} onLogOut={logOut} />
        </div>
      ) : null}
    </div>
  );
}
