import { useState } from 'react';
import { AlertCircle, FileCheck2, Loader2, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { authService } from '../../services/api';

export function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('signup');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSubmitting(true);
    try {
      const session =
        mode === 'signup'
          ? await authService.signUp({ display_name: displayName, email, password })
          : await authService.signIn({ email, password });
      await onAuthenticated(session);
    } catch (error) {
      setErrorMessage(
        error.response?.data?.detail || 'Unable to connect to the account service. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isSignup = mode === 'signup';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F3F4F6] px-4 py-10">
      <section className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
        <div className="bg-[#131921] px-8 py-7 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#FF9900] text-[#131921]">
              <FileCheck2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">InvoicePilot</h1>
              <p className="text-xs text-slate-300">Your invoice workspace</p>
            </div>
          </div>
          <h2 className="mt-7 text-2xl font-bold">
            {isSignup ? 'Create your account' : 'Welcome back'}
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            {isSignup
              ? 'Save your invoice history and pick up where you left off.'
              : 'Sign in to open your saved invoices and history.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-8">
          {isSignup && (
            <label className="block text-xs font-semibold text-slate-700">
              Your name
              <span className="relative mt-1.5 block">
                <UserRound className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Name"
                  className="w-full rounded-md border border-slate-300 py-2.5 pr-3 pl-10 text-sm font-normal text-[#131921] outline-none focus:border-[#FF9900] focus:ring-2 focus:ring-amber-100"
                />
              </span>
            </label>
          )}

          <label className="block text-xs font-semibold text-slate-700">
            Email address
            <span className="relative mt-1.5 block">
              <Mail className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-md border border-slate-300 py-2.5 pr-3 pl-10 text-sm font-normal text-[#131921] outline-none focus:border-[#FF9900] focus:ring-2 focus:ring-amber-100"
              />
            </span>
          </label>

          <label className="block text-xs font-semibold text-slate-700">
            Password
            <span className="relative mt-1.5 block">
              <LockKeyhole className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                required
                minLength={isSignup ? 8 : 1}
                maxLength={256}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
                className="w-full rounded-md border border-slate-300 py-2.5 pr-3 pl-10 text-sm font-normal text-[#131921] outline-none focus:border-[#FF9900] focus:ring-2 focus:ring-amber-100"
              />
            </span>
          </label>

          {errorMessage && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#FF9900] px-4 py-2.5 text-sm font-bold text-[#131921] transition hover:bg-[#E68A00] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? 'Please wait...' : isSignup ? 'Create account' : 'Sign in'}
          </button>

          <p className="text-center text-xs text-slate-500">
            {isSignup ? 'Already have an account?' : 'New to InvoicePilot?'}{' '}
            <button
              type="button"
              onClick={() => {
                setErrorMessage('');
                setMode(isSignup ? 'login' : 'signup');
              }}
              className="font-semibold text-[#9A4D00] hover:underline"
            >
              {isSignup ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
