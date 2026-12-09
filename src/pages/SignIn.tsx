import { useState } from 'react';
import { ChevronRight, GraduationCap, Info, KeyRound, Loader2, Mail } from 'lucide-react';
import type { Role, User } from '../types';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccount } from '../data/seed';
import { initialsOf } from '../lib/api';
import { go, useStore } from '../lib/store';
import { Avatar } from '../components/ui';

const home = (role: Role) => (role === 'admin' ? 'admin' : 'home');

export function SignIn() {
  const { signIn, signInDemo, toast } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const welcome = (u: User) => {
    toast(`Welcome back, ${u.name.split(' ')[0]}!`);
    go(home(u.role));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setError('Enter your campus email.');
    if (!/@cpp\.edu$/i.test(email.trim())) return setError('Use your @cpp.edu email address.');
    if (!password) return setError('Enter your password.');
    setBusy('form');
    try {
      welcome(await signIn(email.trim(), password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(null);
    }
  };

  const demo = async (a: DemoAccount) => {
    setBusy(a.email);
    const u = await signInDemo(a.role, a.email);
    setBusy(null);
    if (u) welcome(u);
  };

  return (
    <main className="signin">
      <div className="signincard">
        <div className="signinhead">
          <span className="brandmark big">v.</span>
          <h1>Welcome to <em>vouch.</em></h1>
          <p>Sign in with your campus account to get started.</p>
        </div>
        <button className="ssobtn" onClick={() => demo(DEMO_ACCOUNTS[0])} disabled={busy !== null}>
          <GraduationCap size={18} /> Continue with Cal Poly Pomona SSO
        </button>
        <div className="divider"><span>or use email</span></div>
        <form onSubmit={submit} noValidate>
          <label className="field">
            Campus email
            <span className="inputicon"><Mail size={16} /><input type="email" autoComplete="username" placeholder="you@cpp.edu" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} aria-invalid={!!error} aria-describedby="signin-err" /></span>
          </label>
          <label className="field">
            Password
            <span className="inputicon"><KeyRound size={16} /><input type="password" autoComplete="current-password" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} aria-invalid={!!error} aria-describedby="signin-err" /></span>
          </label>
          {error && <p className="fielderror" id="signin-err" role="alert">{error}</p>}
          <button className="primary full" type="submit" disabled={busy !== null}>
            {busy === 'form' ? <><Loader2 size={16} className="spin" /> Signing in…</> : <>Sign in <ChevronRight size={17} /></>}
          </button>
        </form>
        <div className="demonote"><Info size={15} /> Prototype: SSO is simulated and signs you in as the demo student. Every demo account uses the password <code>{DEMO_PASSWORD}</code>.</div>
      </div>

      <div className="demoaccounts">
        <div className="kicker">DEMO ACCOUNTS</div>
        <h2>Try every side of <em>Vouch.</em></h2>
        <p>Switch accounts any time from the menu in the top right.</p>
        {DEMO_ACCOUNTS.map(a => (
          <button key={a.email} className="democard" onClick={() => demo(a)} disabled={busy !== null}>
            <Avatar user={{ initials: initialsOf(a.name), color: '#e9efe6' }} size={46} />
            <span className="dc-text"><strong>{a.name}</strong><small>{a.email}</small><span>{busy === a.email ? 'Signing in…' : a.blurb}</span></span>
            <span className={`rolepill role-${a.role}`}>{a.role}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
