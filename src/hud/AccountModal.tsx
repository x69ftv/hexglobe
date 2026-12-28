import { useState } from 'react';
import { BADGE_DEFS } from '../../shared/badges.js';
import { sound } from '../audio/soundEngine';
import { authStore, equipBadge, loginAccount, logoutAccount, registerAccount } from '../game/auth';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { BadgeIcon } from './BadgeIcon';
import { IconCheck, IconClose, IconLock } from './icons';
import { PicAccount, PicChat, PicShield } from './PictureIcons';

export function AccountModal({ game }: { game: GameController }) {
  const open = useStore(sessionStore, (s) => s.accountOpen);
  const auth = useStore(authStore, (s) => s);
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [badgeError, setBadgeError] = useState<string | null>(null);
  const [savingBadge, setSavingBadge] = useState(false);

  if (!open) return null;

  const close = () => {
    sound.tick();
    setBadgeError(null);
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

  const onEquip = async (badgeId: string) => {
    if (savingBadge) return;
    setBadgeError(null);
    const next = auth.activeBadge === badgeId ? '' : badgeId;
    setSavingBadge(true);
    const res = await equipBadge(next);
    setSavingBadge(false);
    if (res.ok) {
      sound.reward();
      if (game.adapter === game.remoteAdapter) game.remoteAdapter.sendSetBadge(next);
    } else {
      sound.deflect();
      setBadgeError(res.error || 'Could not update badge.');
    }
  };

  return (
    <div
      className="animate-fade pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[3px]"
      onClick={close}
    >
      <div className="glass animate-rise scroll-thin relative max-h-[86dvh] w-full max-w-[430px] overflow-y-auto rounded-3xl p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={close}
          className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
          aria-label="Close account modal"
        >
          <IconClose />
        </button>

        <div className="flex items-center gap-3 pr-8">
          <PicAccount size={34} loggedIn={!auth.isGuest} />
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-lg font-bold text-white">
              <span className="truncate">{auth.isGuest ? 'Account' : auth.username}</span>
              {!auth.isGuest && auth.activeBadge && <BadgeIcon id={auth.activeBadge} size={20} />}
            </h2>
            <p className="text-[11.5px] text-white/50">
              {auth.isGuest ? `Playing as ${auth.guestName} (Guest)` : `${auth.badges.length}/${BADGE_DEFS.length} badges unlocked`}
            </p>
          </div>
        </div>

        {!auth.isGuest ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-[12px] text-emerald-100">
              <div className="flex items-center gap-2 font-semibold"><PicChat size={15} /> Global Chat Unlocked</div>
              <div className="mt-1 flex items-center gap-2 font-semibold"><PicShield size={15} /> Full Troop Limit (no 40 cap)</div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-bold tracking-[0.14em] text-white/50 uppercase">Equipped Badge</span>
                <span className="text-[10px] text-white/40">Tap an unlocked badge to equip</span>
              </div>
              {badgeError && <div className="mb-2 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-[11px] text-rose-200">{badgeError}</div>}
              <div className="grid grid-cols-2 gap-2">
                {BADGE_DEFS.map((b) => {
                  const unlocked = auth.badges.includes(b.id);
                  const equipped = auth.activeBadge === b.id;
                  return (
                    <button
                      key={b.id}
                      disabled={!unlocked || savingBadge}
                      onClick={() => onEquip(b.id)}
                      title={b.description}
                      className={`flex min-h-[52px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                        equipped
                          ? 'border-amber-300/60 bg-amber-400/15 text-white ring-1 ring-amber-300/30'
                          : unlocked
                            ? 'border-white/10 bg-white/[0.04] text-white/90 hover:bg-white/[0.09] active:scale-[0.98]'
                            : 'border-white/[0.05] bg-white/[0.02] text-white/35 opacity-60'
                      }`}
                    >
                      <BadgeIcon id={b.id} size={24} interactive={false} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-[11.5px] font-bold">
                          <span className="truncate">{b.name}</span>
                          {equipped && <IconCheck size={11} className="text-amber-300" />}
                          {!unlocked && <IconLock size={10} className="text-white/35" />}
                        </div>
                        <div className="line-clamp-2 text-[9.5px] leading-tight text-white/45">{b.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={async () => {
                sound.tick();
                await logoutAccount();
                close();
              }}
              className="min-h-[44px] w-full rounded-xl border border-rose-400/30 bg-rose-500/15 py-2.5 text-[13px] font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <div className="rounded-xl border border-teal-300/30 bg-teal-400/10 px-3 py-2 text-[11.5px] text-teal-100 flex items-center gap-2">
              <BadgeIcon id="TESTER" size={22} interactive={false} />
              <span>Create a free account now to claim the permanent <strong>Tester</strong> badge, unlock chat & remove the 40-troop limit!</span>
            </div>

            <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1">
              {(['register', 'login'] as const).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  onClick={() => { sound.tick(); setMode(tab); authStore.set({ error: null }); }}
                  className={`flex-1 rounded-lg py-2 text-[12px] font-semibold capitalize transition-colors ${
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
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[13px] text-white placeholder-white/30 outline-none focus:border-sky-400/50"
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
                className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-[13px] text-white placeholder-white/30 outline-none focus:border-sky-400/50"
              />
            </div>

            {auth.error && (
              <div className="rounded-lg bg-rose-500/20 px-3 py-2 text-[11.5px] text-rose-200">{auth.error}</div>
            )}

            <button
              type="submit"
              disabled={auth.loading}
              className="min-h-[44px] w-full rounded-xl bg-sky-500 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-sky-400 disabled:opacity-50"
            >
              {auth.loading ? 'Please wait...' : mode === 'register' ? 'Create Free Account' : 'Sign In'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
