import { useState, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { BADGES, RIPPLES, THEMES } from '../game/cosmetics';
import { factionById } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore } from '../game/profile';
import { hasUnclaimedRewards, isQuestComplete, questProgress, QUESTS } from '../game/quests';
import { sound } from '../audio/soundEngine';
import { IconBots, IconCheck, IconLock, IconMute, IconPalette, IconQuests, IconSound } from './icons';

type Panel = 'quests' | 'style' | null;

export function TopControls({ game }: { game: GameController }) {
  const [panel, setPanel] = useState<Panel>(null);
  const muted = useStore(profileStore, (s) => s.muted);
  const bots = useStore(profileStore, (s) => s.botsEnabled);
  const unread = useStore(profileStore, hasUnclaimedRewards);
  const toggle = (p: Panel) => {
    sound.tick();
    setPanel((cur) => (cur === p ? null : p));
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-full p-1">
        <RoundButton label="Quests" active={panel === 'quests'} onClick={() => toggle('quests')}>
          <IconQuests />
          {unread && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2">
              <span className="animate-ping-dot absolute inset-0 rounded-full bg-amber-300" />
              <span className="absolute inset-0 rounded-full bg-amber-300 ring-2 ring-[#0b1220]" />
            </span>
          )}
        </RoundButton>
        <RoundButton label="Atmosphere & ripples" active={panel === 'style'} onClick={() => toggle('style')}>
          <IconPalette />
        </RoundButton>
        <div className="mx-0.5 h-5 w-px bg-white/10" />
        <RoundButton label={muted ? 'Unmute' : 'Mute'} active={!muted} onClick={() => game.toggleMute()}>
          {muted ? <IconMute className="text-white/45" /> : <IconSound />}
        </RoundButton>
        <RoundButton label={bots ? 'Pause bot activity' : 'Resume bot activity'} active={bots} onClick={() => game.toggleBots()}>
          <IconBots className={bots ? '' : 'text-white/40'} />
          {bots && <span className="absolute right-2 bottom-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />}
        </RoundButton>
      </div>

      {panel === 'quests' && <QuestsDrawer game={game} />}
      {panel === 'style' && <StyleMenu game={game} />}
    </div>
  );
}

function RoundButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 active:scale-90 ${
        active ? 'bg-white/[0.09] text-white' : 'text-white/70 hover:bg-white/[0.06] hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

function QuestsDrawer({ game }: { game: GameController }) {
  const profile = useStore(profileStore, (s) => s);
  const color = factionById(profile.factionId)?.color ?? '#ffffff';
  const done = QUESTS.filter((q) => profile.questsClaimed.includes(q.id)).length;

  return (
    <div className="glass animate-rise pointer-events-auto w-[300px] overflow-hidden rounded-2xl">
      <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2">
        <span className="text-[13px] font-semibold">Quests</span>
        <span className="font-mono text-[10px] text-white/40 tabular-nums">{done}/{QUESTS.length} claimed</span>
      </div>
      <ul className="scroll-thin max-h-[min(62vh,460px)] space-y-1.5 overflow-y-auto px-2.5 pb-2.5">
        {QUESTS.map((q) => {
          const progress = questProgress(q, profile);
          const complete = isQuestComplete(q, profile);
          const claimed = profile.questsClaimed.includes(q.id);
          return (
            <li key={q.id} className={`rounded-xl border p-3 transition-colors ${complete && !claimed ? 'border-amber-300/30 bg-amber-300/[0.05]' : 'border-white/[0.06] bg-white/[0.025]'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-semibold ${claimed ? 'text-white/55' : ''}`}>{q.title}</div>
                  <div className="text-[11.5px] text-white/50">{q.description}</div>
                </div>
                {claimed ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-white/55">
                    <IconCheck /> Claimed
                  </span>
                ) : complete ? (
                  <button
                    onClick={() => game.claimQuest(q.id)}
                    className="shrink-0 rounded-full bg-amber-300 px-3 py-1 text-[11px] font-bold text-black shadow-[0_0_18px_rgba(252,211,77,0.35)] transition-transform hover:scale-105 active:scale-95"
                  >
                    Claim
                  </button>
                ) : (
                  <span className="shrink-0 font-mono text-[10.5px] text-white/45 tabular-nums">
                    {progress}/{q.target}
                  </span>
                )}
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full transition-[width] duration-500 ease-out"
                  style={{ width: `${(progress / q.target) * 100}%`, background: claimed ? 'rgba(255,255,255,0.3)' : complete ? '#fcd34d' : color }}
                />
              </div>
              <div className="mt-1.5 text-[10.5px] text-white/35">Reward · {q.reward.label}</div>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-white/[0.06] px-4 py-2.5">
        <div className="mb-1.5 text-[10px] font-semibold tracking-[0.16em] text-white/40 uppercase">Badges</div>
        <div className="flex flex-wrap gap-1.5">
          {BADGES.map((b) => {
            const owned = profile.badges.includes(b.id);
            return (
              <span
                key={b.id}
                title={`${b.name} — ${b.description}`}
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] ${owned ? 'bg-white/10 text-white/85' : 'bg-white/[0.03] text-white/25'}`}
              >
                <span>{b.glyph}</span>
                {b.name}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StyleMenu({ game }: { game: GameController }) {
  const theme = useStore(profileStore, (s) => s.theme);
  const themes = useStore(profileStore, (s) => s.themes);
  const ripple = useStore(profileStore, (s) => s.ripple);
  const ripples = useStore(profileStore, (s) => s.ripples);

  return (
    <div className="glass animate-rise pointer-events-auto w-[260px] rounded-2xl p-3">
      <div className="px-1 pb-2 text-[10px] font-semibold tracking-[0.16em] text-white/40 uppercase">Atmosphere</div>
      <div className="grid grid-cols-5 gap-1.5">
        {THEMES.map((t) => {
          const unlocked = themes.includes(t.id);
          const active = theme === t.id;
          return (
            <button
              key={t.id}
              disabled={!unlocked}
              onClick={() => game.setTheme(t.id)}
              title={unlocked ? t.name : `${t.name} — unlock via Quests`}
              className="group flex flex-col items-center gap-1 disabled:cursor-not-allowed"
            >
              <span
                className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-150 ${unlocked ? 'group-hover:scale-105 group-active:scale-95' : 'opacity-40'}`}
                style={{
                  background: `radial-gradient(circle at 50% 55%, ${t.shallow} 0%, ${t.deep} 58%, ${t.atmosphere} 74%, transparent 77%)`,
                  boxShadow: active ? `0 0 0 2px ${t.atmosphere}, 0 0 16px ${t.atmosphere}55` : 'inset 0 0 0 1px rgba(255,255,255,0.08)',
                }}
              >
                {!unlocked && <IconLock className="text-white/80" />}
              </span>
              <span className={`text-[10px] ${active ? 'text-white' : 'text-white/45'}`}>{t.name}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 px-1 pb-2 text-[10px] font-semibold tracking-[0.16em] text-white/40 uppercase">Tap ripple</div>
      <div className="grid grid-cols-2 gap-1.5">
        {RIPPLES.map((r) => {
          const unlocked = ripples.includes(r.id);
          const active = ripple === r.id;
          return (
            <button
              key={r.id}
              disabled={!unlocked}
              onClick={() => game.setRipple(r.id)}
              title={unlocked ? r.description : 'Unlock via Quests'}
              className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-[11.5px] transition-colors disabled:cursor-not-allowed ${
                active ? 'bg-white/[0.12] text-white' : unlocked ? 'bg-white/[0.03] text-white/70 hover:bg-white/[0.07]' : 'bg-white/[0.02] text-white/30'
              }`}
            >
              {r.name}
              {active ? <IconCheck /> : !unlocked ? <IconLock /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
