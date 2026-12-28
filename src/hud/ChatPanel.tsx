import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Radio, Shield, Sparkles, Swords } from 'lucide-react';
import { authStore } from '../game/auth';
import { getDisplayCountry } from '../game/factions';
import type { GameController } from '../game/GameController';
import { openExclusiveDrawer, sessionStore, type WarFeedEntry } from '../game/profile';
import { settingsStore } from '../game/settings';
import { useStore } from '../lib/store';
import { BadgeIcon } from './BadgeIcon';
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

function eventIcon(kind: WarFeedEntry['kind']) {
  switch (kind) {
    case 'formation': return <Sparkles size={13} className="mt-0.5 shrink-0 text-amber-300" />;
    case 'collapse': return <AlertTriangle size={13} className="mt-0.5 shrink-0 text-rose-400" />;
    case 'shield': return <Shield size={13} className="mt-0.5 shrink-0 text-sky-300" />;
    case 'quiz': return <Radio size={13} className="mt-0.5 shrink-0 text-amber-200" />;
    default: return <Swords size={13} className="mt-0.5 shrink-0 text-emerald-300" />;
  }
}

export function ChatPanel({ game, mobileHideTrigger = false }: { game: GameController; mobileHideTrigger?: boolean }) {
  const showChat = useStore(settingsStore, (s) => s.showChat);
  const mode = useStore(sessionStore, (s) => s.mode);
  const open = useStore(sessionStore, (s) => s.chatOpen);
  const tab = useStore(sessionStore, (s) => s.chatTab);
  const messages = useStore(sessionStore, (s) => s.chatMessages);
  const events = useStore(sessionStore, (s) => s.eventFeed);
  const chatUnread = useStore(sessionStore, (s) => s.chatUnread);
  const eventsUnread = useStore(sessionStore, (s) => s.eventsUnread);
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

  // Auto-scroll active tab whenever new messages or events arrive
  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, events.length, tab, open]);

  if (!showChat) return null;

  const totalUnread = chatUnread + eventsUnread;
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
        aria-label="Open chat and events"
      >
        <PicChat size={18} />
        <span className="hidden sm:inline">Chat & Events</span>
        {totalUnread > 0 && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[9.5px] font-bold text-white">
            {totalUnread > 99 ? '99+' : totalUnread}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="glass animate-rise pointer-events-auto flex w-[min(92vw,340px)] flex-col overflow-hidden rounded-2xl">
      {/* Dedicated Chat / Events Top Tabs */}
      <div className="flex items-center gap-1 border-b border-white/[0.08] px-2 py-2">
        <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-white/[0.05] p-0.5">
          <button
            onClick={() => game.setChatTab('chat')}
            className={`relative flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11.5px] font-semibold transition-colors ${
              tab === 'chat' ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
            }`}
          >
            <span>Chat</span>
            {chatUnread > 0 && tab !== 'chat' && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[9px] font-bold text-white">
                {chatUnread > 99 ? '99+' : chatUnread}
              </span>
            )}
          </button>
          <button
            onClick={() => game.setChatTab('events')}
            className={`relative flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11.5px] font-semibold transition-colors ${
              tab === 'events' ? 'bg-white/15 text-amber-100' : 'text-white/50 hover:text-white/80'
            }`}
          >
            <span>Events</span>
            {eventsUnread > 0 && tab !== 'events' && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[9px] font-bold text-slate-950">
                {eventsUnread > 99 ? '99+' : eventsUnread}
              </span>
            )}
          </button>
        </div>
        <button
          onClick={() => game.toggleChat()}
          className="ml-1 flex h-8 w-8 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white"
          aria-label="Collapse chat"
        >
          <IconClose size={13} />
        </button>
      </div>

      {/* Scrollable Message / Event List */}
      <div ref={listRef} className="scroll-thin flex max-h-[220px] min-h-[130px] flex-col gap-1.5 overflow-y-auto px-3 py-2.5">
        {tab === 'chat' ? (
          messages.length === 0 ? (
            <div className="py-6 text-center text-[11.5px] text-white/35">
              {mode === 'multiplayer' ? 'No player messages yet. Say hello!' : 'Join Global Multiplayer to chat with players.'}
            </div>
          ) : (
            messages.map((m) => {
              const disp = getDisplayCountry(m.countryId, activeFormations);
              return (
                <div key={m.id} className="flex items-start gap-2 text-[11.5px] leading-snug text-white/85">
                  <CountryFlag code={disp.code} formableId={disp.formableId} size="xs" className="mt-0.5" />
                  <div className="min-w-0 flex-1 break-words">
                    <span className="inline-flex items-center gap-1 align-middle">
                      <span className="font-semibold text-white">{m.name}</span>
                      {m.badge && <BadgeIcon id={m.badge} size={15} />}
                    </span>{' '}
                    <span className="text-white/80">{m.text}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[9.5px] text-white/30">{relTime(m.at)}</span>
                </div>
              );
            })
          )
        ) : (
          events.length === 0 ? (
            <div className="py-6 text-center text-[11.5px] text-white/35">
              Province conquests, formations, collapses, shield blocks & NEW QUIZ alerts appear here.
            </div>
          ) : (
            events.map((e) => {
              const disp = e.countryId ? getDisplayCountry(e.countryId, activeFormations) : null;
              return (
                <div key={e.id} className="flex items-start gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5 text-[11px] leading-snug text-amber-100/90">
                  {eventIcon(e.kind)}
                  {disp && <CountryFlag code={disp.code} formableId={e.formableId ?? disp.formableId} size="xs" className="mt-0.5" />}
                  <span className="min-w-0 flex-1 break-words">{e.text}</span>
                  <span className="shrink-0 font-mono text-[9.5px] text-white/30">{relTime(e.at)}</span>
                </div>
              );
            })
          )
        )}
      </div>

      {/* Chat Composer (shown only on Chat tab in multiplayer) */}
      {tab === 'chat' && mode === 'multiplayer' && (
        auth.isGuest ? (
          <div className="flex flex-col gap-2 border-t border-white/[0.08] bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
            <div className="flex items-start gap-2 leading-snug">
              <PicAccount size={18} className="mt-0.5" />
              <span>Create a free account to claim your <strong>Tester</strong> badge, unlock chat & remove the 40-troop limit</span>
            </div>
            <button
              onClick={() => sessionStore.set({ accountOpen: true })}
              className="min-h-[38px] w-full rounded-xl bg-amber-400 py-1.5 text-[11.5px] font-bold text-slate-950 transition-colors hover:bg-amber-300"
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
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 py-2 text-[12px] text-white placeholder-white/30 outline-none focus:border-sky-400/50"
              />
              <button
                type="submit"
                disabled={!draft.trim() || cdRem > 0}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white transition-colors hover:bg-sky-400 disabled:bg-white/10 disabled:text-white/30"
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
