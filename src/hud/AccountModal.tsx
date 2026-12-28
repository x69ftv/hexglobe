import { useState } from 'react';
import { sound } from '../audio/soundEngine';
import { authStore, loginAccount, logoutAccount, registerAccount } from '../game/auth';
import { sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconClose } from './icons';
import { PicAccount, PicChat, PicShield } from './PictureIcons';

export function AccountModal() {
  const open = useStore(sessionStore, (s) => s.accountOpen);
  const auth = useStore(authStore, (s) => s);
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  if (!open) return null;

  const close = () => {
    sound.tick();
    authStore.set({ error: null });
    sessionStore.set({ accountOpen: false });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = mode === 'register'
      ? await registerAccount(username, password)
      : await loginAccount(username, password);
    if (res.ok) {
      sound.chime();
      setUsername('');
      setPassword('');
      close();
    }
  };

  return (
    <div
      className="animate-fade pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]"
      onClick={close}
    >
      <div className="glass animate-rise relative w-full max-w-[400px] rounded-3xl p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={close}
          className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          aria-label="Close account modal"
        >
          <IconClose />
        </button>

        <div className="flex items-center gap-3 pr-8">
          <PicAccount size={32} loggedIn={!auth.isGuest} />
          <div>
            <h2 className="text-lg font-bold text-white">{auth.isGuest ? 'Account' : auth.username}</h2>
            <p className="text-[11.5px] text-white/50">
              {auth.isGuest ? `Playing as ${auth.guestName} (Guest)` : 'Signed in · Chat & full troop limit unlocked'}
            </p>
          </div>
        </div>

        {!auth.isGuest ? (
          <div className="mt-5 space-y-3">
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-[12px] text-emerald-100">
              <div className="flex items-center gap-2 font-semibold"><PicChat size={16} /> Global Chat Unlocked</div>
              <div className="mt-1.5 flex items-center gap-2 font-semibold"><PicShield size={16} /> Full Troop Limit (no 40 cap)</div>
            </div>
            <button
              onClick={async () => {
                sound.tick();
                await logoutAccount();
                close();
              }}
              className="w-full rounded-xl border border-rose-400/30 bg-rose-500/15 py-2.5 text-[13px] font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <div className="rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-[11.5px] text-amber-100">
              Create a free account to unlock chat & remove the 40-troop limit.
            </div>

            <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1">
              {(['register', 'login'] as const).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  onClick={() => { sound.tick(); setMode(tab); authStore.set({ error: null }); }}
                  className={`flex-1 rounded-lg py-1.5 text-[12px] font-semibold capitalize transition-colors ${
                    mode === tab ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
                  }`}
                >
                  {tab === 'register' ? 'Create Account' : 'Sign In'}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-white/60">Username</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={20}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. ZagrosLeader"
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[13px] text-white placeholder-white/30 outline-none focus:border-sky-400/50"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-white/60">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[13px] text-white placeholder-white/30 outline-none focus:border-sky-400/50"
              />
            </div>

            {auth.error && (
              <div className="rounded-lg bg-rose-500/20 px-3 py-2 text-[11.5px] text-rose-200">{auth.error}</div>
            )}

            <button
              type="submit"
              disabled={auth.loading}
              className="w-full rounded-xl bg-sky-500 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-sky-400 disabled:opacity-50"
            >
              {auth.loading ? 'Please wait...' : mode === 'register' ? 'Create Free Account' : 'Sign In'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
