import { useEffect, useRef, useState } from 'react';
import { factionByCountryId } from '../game/factions';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { settingsStore } from '../game/settings';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconChat, IconClose, IconSend } from './icons';

function relTime(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 10) return 'now';
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h`;
}

export function ChatPanel({ game }: { game: GameController }) {
  const showChat = useStore(settingsStore, (s) => s.showChat);
  const mode = useStore(sessionStore, (s) => s.mode);
  const open = useStore(sessionStore, (s) => s.chatOpen);
  const messages = useStore(sessionStore, (s) => s.chatMessages);
  const unread = useStore(sessionStore, (s) => s.chatUnread);
  const cooldownUntil = useStore(sessionStore, (s) => s.chatCooldownUntil);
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
    return (
      <button
        onClick={() => game.toggleChat()}
        className="glass pointer-events-auto relative flex h-10 items-center gap-2 rounded-full px-3.5 text-[12px] font-medium text-white/85 transition-transform hover:scale-105 hover:text-white active:scale-95"
        aria-label={mode === 'multiplayer' ? 'Open global chat' : 'Open event feed'}
      >
        <IconChat size={16} />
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
    <div className="glass animate-rise pointer-events-auto flex w-[290px] flex-col overflow-hidden rounded-2xl sm:w-[320px]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
          <IconChat size={15} className="text-sky-300" />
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
            {mode === 'multiplayer' ? 'No messages yet. Say hello!' : 'Province conquests will appear here.'}
          </div>
        )}
        {messages.map((m) => {
          const f = factionByCountryId(m.countryId);
          return (
            <div key={m.id} className={`flex items-start gap-2 text-[11.5px] leading-snug ${m.system ? 'text-amber-100/85' : 'text-white/85'}`}>
              <CountryFlag code={f?.code} size="xs" className="mt-0.5" />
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
        <form onSubmit={submit} className="flex items-center gap-1.5 border-t border-white/[0.08] p-2">
          <input
            type="text"
            value={draft}
            maxLength={200}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={cdRem > 0 ? `Wait ${cdRem}s...` : 'Message global lobby...'}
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
        </form>
      )}
    </div>
  );
}
