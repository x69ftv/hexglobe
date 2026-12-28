import { useEffect, useRef, useState } from 'react';
import { authStore } from '../game/auth';
import { getDisplayCountry } from '../game/factions';
import type { GameController } from '../game/GameController';
import { openExclusiveDrawer, sessionStore } from '../game/profile';
import { settingsStore } from '../game/settings';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconClose, IconSend } from './icons';
import { PicAccount, PicChat } from './PictureIcons';

function relTime(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 10) return 'now';
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h`;
}

export function ChatPanel({ game, mobileHideTrigger = false }: { game: GameController; mobileHideTrigger?: boolean }) {
  const showChat = useStore(settingsStore, (s) => s.showChat);
  const mode = useStore(sessionStore, (s) => s.mode);
  const open = useStore(sessionStore, (s) => s.chatOpen);
  const messages = useStore(sessionStore, (s) => s.chatMessages);
  const unread = useStore(sessionStore, (s) => s.chatUnread);
  const cooldownUntil = useStore(sessionStore, (s) => s.chatCooldownUntil);
  const chatError = useStore(sessionStore, (s) => s.chatError);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const auth = useStore(authStore, (s) => s);
  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, open]);

  if (!showChat) return null;

  const cdRem = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (game.sendChatMessage(draft)) setDraft('');
  };

  if (!open) {
    if (mobileHideTrigger) return null;
    return (
      <button
        onClick={() => openExclusiveDrawer('chat')}
        className="glass pointer-events-auto relative flex h-10 items-center gap-2 rounded-full px-3.5 text-[12px] font-medium text-white/85 transition-transform hover:scale-105 hover:text-white active:scale-95"
        aria-label={mode === 'multiplayer' ? 'Open global chat' : 'Open event feed'}
      >
        <PicChat size={18} />
        <span className="hidden sm:inline">{mode === 'multiplayer' ? 'Chat' : 'Events'}</span>
        {unread > 0 && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[9.5px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="glass animate-rise pointer-events-auto flex w-[min(90vw,310px)] flex-col overflow-hidden rounded-2xl sm:w-[330px]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
          <PicChat size={17} />
          <span>{mode === 'multiplayer' ? 'Global Chat' : 'Event Feed'}</span>
        </div>
        <button
          onClick={() => game.toggleChat()}
          className="rounded-full p-1 text-white/45 hover:bg-white/10 hover:text-white"
          aria-label="Collapse chat"
        >
          <IconClose size={13} />
        </button>
      </div>

      <div ref={listRef} className="scroll-thin flex max-h-[210px] min-h-[120px] flex-col gap-1.5 overflow-y-auto px-3 py-2.5">
        {messages.length === 0 && (
          <div className="py-6 text-center text-[11.5px] text-white/35">
            {mode === 'multiplayer' ? 'No messages yet. Say hello!' : 'Empire formations & province conquests appear here.'}
          </div>
        )}
        {messages.map((m) => {
          const disp = getDisplayCountry(m.countryId, activeFormations);
          return (
            <div key={m.id} className={`flex items-start gap-2 text-[11.5px] leading-snug ${m.system ? 'text-amber-100/85' : 'text-white/85'}`}>
              <CountryFlag code={disp.code} formableId={disp.formableId} size="xs" className="mt-0.5" />
              <div className="min-w-0 flex-1 break-words">
                <span className="font-semibold text-white">{m.name}</span>{' '}
                <span className={m.system ? 'text-amber-200/80' : 'text-white/80'}>{m.text}</span>
              </div>
              <span className="shrink-0 font-mono text-[9.5px] text-white/30">{relTime(m.at)}</span>
            </div>
          );
        })}
      </div>

      {mode === 'multiplayer' && (
        auth.isGuest ? (
          <div className="flex flex-col gap-2 border-t border-white/[0.08] bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
            <div className="flex items-start gap-2 leading-snug">
              <PicAccount size={18} className="mt-0.5" />
              <span>Create a free account to unlock chat & remove the 40-troop limit</span>
            </div>
            <button
              onClick={() => sessionStore.set({ accountOpen: true })}
              className="w-full rounded-xl bg-amber-400 py-1.5 text-[11.5px] font-bold text-slate-950 transition-colors hover:bg-amber-300"
            >
              Create Free Account / Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col border-t border-white/[0.08] p-2">
            {chatError && <div className="mb-1 text-[10.5px] text-rose-300">{chatError}</div>}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={draft}
                maxLength={200}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={cdRem > 0 ? `Wait ${cdRem}s...` : `Chat as ${auth.username}...`}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[12px] text-white placeholder-white/30 outline-none focus:border-sky-400/50"
              />
              <button
                type="submit"
                disabled={!draft.trim() || cdRem > 0}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white transition-colors hover:bg-sky-400 disabled:bg-white/10 disabled:text-white/30"
                aria-label="Send message"
              >
                <IconSend />
              </button>
            </div>
          </form>
        )
      )}
    </div>
  );
}
