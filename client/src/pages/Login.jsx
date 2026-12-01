import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const ROLE_LABELS = { public: 'Read-only', ranger: 'Ranger', staff: 'Park staff', guide: 'Guide lead', admin: 'Administrator' };
export const roleLabel = role => ROLE_LABELS[role] || role;

export default function Login() {
  const { user, loading, canEdit, login, register, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [justRegistered, setJustRegistered] = useState(false);
  const returnTo = typeof location.state?.from === 'string' ? location.state.from : '/';

  async function handleLogin(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await login(String(form.get('identifier')).trim(), String(form.get('password')));
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function handleRegister(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== String(form.get('confirm'))) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await register({
        name: String(form.get('name')).trim(),
        username: String(form.get('username')).trim(),
        email: String(form.get('email')).trim(),
        password,
      });
      setJustRegistered(true);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  if (loading) {
    return <main className="auth-page"><p role="status">Checking your login…</p></main>;
  }

  if (user) {
    return (
      <main className="auth-page">
        <section className="auth-card" aria-labelledby="auth-heading">
          <h1 id="auth-heading">{justRegistered ? 'Account created' : 'You are logged in'}</h1>
          <p>
            Signed in as <strong>{user.name}</strong> (@{user.username}) with the role <strong>{roleLabel(user.role)}</strong>.
          </p>
          {!canEdit && (
            <p className="read-only-notice" role="note">
              Your account can view everything but cannot make changes. Ask an administrator to give you a ranger, staff or guide role.
            </p>
          )}
          <div className="trail-actions">
            <Link className="primary-button" to="/">Go to the dashboard</Link>
            <button className="secondary-button" onClick={logout}>Log out</button>
          </div>
        </section>
      </main>
    );
  }

  const switchMode = next => { setMode(next); setError(''); };

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-heading">
        <h1 id="auth-heading">{mode === 'login' ? 'Log in' : 'Create an account'}</h1>
        <div className="auth-tabs" role="tablist" aria-label="Account">
          <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>Log in</button>
          <button role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>Create account</button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="auth-form">
            <label>
              Username or email
              <input name="identifier" autoComplete="username" autoCapitalize="none" required />
            </label>
            <label>
              Password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="auth-form">
            <label>
              Full name
              <input name="name" autoComplete="name" required maxLength={100} />
            </label>
            <label>
              Username
              <input name="username" autoComplete="username" autoCapitalize="none" required minLength={3} maxLength={30} pattern="[A-Za-z0-9._\-]{3,30}" title="3 to 30 letters, numbers, dots, dashes or underscores" />
            </label>
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password (at least 8 characters)
              <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />
            </label>
            <label>
              Confirm password
              <input name="confirm" type="password" autoComplete="new-password" required />
            </label>
            <p className="form-hint">New accounts can view everything. An administrator can later give you permission to make changes.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
          </form>
        )}
      </section>
    </main>
  );
}
