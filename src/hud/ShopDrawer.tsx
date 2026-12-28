import { useState } from 'react';
import { sound } from '../audio/soundEngine';
import { ABILITIES, MAX_PLAYER_SHIELDS, type AbilityId } from '../game/abilities';
import { BADGES, RIPPLES, THEMES } from '../game/cosmetics';
import {
  ACHIEVEMENTS,
  buyAbility,
  buyClickTank,
  buyRegenTuning,
  clickTankCost,
  economyStore,
  getActiveMilestones,
  MAX_CLICK_TANK_LEVEL,
  MAX_REGEN_LEVEL,
  regenTuningCost,
} from '../game/economy';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import {
  IconAward,
  IconBomb,
  IconCheck,
  IconCheckCircle,
  IconClose,
  IconCoin,
  IconCrown,
  IconFill,
  IconFlag,
  IconGift,
  IconGlobe,
  IconOvercharge,
  IconShieldCheck,
  IconShieldPlus,
  IconSparkles,
  IconSpear,
  IconUpgradeRegen,
  IconUpgradeTank,
} from './icons';

type Tab = 'shop' | 'milestones' | 'awards' | 'cosmetics';

const ABILITY_ICONS: Record<AbilityId, typeof IconBomb> = {
  bomb: IconBomb,
  fill: IconFill,
  shield: IconShieldPlus,
  spear: IconSpear,
  overcharge: IconOvercharge,
};

const AWARD_ICONS = {
  crown: IconCrown,
  flag: IconFlag,
  globe: IconGlobe,
  shield: IconShieldCheck,
  sparkles: IconSparkles,
  flame: IconBomb,
};

export function ShopDrawer({ game, asModal = false }: { game: GameController; asModal?: boolean }) {
  const [tab, setTab] = useState<Tab>('shop');
  const econ = useStore(economyStore, (s) => s);
  const profile = useStore(profileStore, (s) => s);
  const milestones = getActiveMilestones(profile.totalCaptures, profile.regionsCaptured.length, profile.bestTerritory, econ.milestoneTiers);
  const anyClaimable = milestones.some((m) => m.complete);
  const tankCost = clickTankCost(econ.clickTankLevel);
  const regenCost = regenTuningCost(econ.regenLevel);

  const stats = {
    totalCaptures: profile.totalCaptures,
    provincesConquered: profile.provincesConquered,
    shieldsPlaced: profile.shieldsPlaced,
    quizzesWon: profile.quizzesWon,
    bestStreak: profile.bestStreak,
    regionsCount: profile.regionsCaptured.length,
  };

  const close = () => {
    sound.tick();
    sessionStore.set({ shopOpen: false });
  };

  const panel = (
    <div
      className={`glass animate-rise pointer-events-auto flex flex-col overflow-hidden rounded-2xl ${
        asModal ? 'max-h-[82dvh] w-[min(94vw,440px)] rounded-3xl' : 'w-[332px]'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <span className="text-[14px] font-bold text-white">Progression & Shop</span>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 rounded-full bg-amber-300/15 px-2.5 py-1 font-mono text-[11.5px] font-bold text-amber-200 tabular-nums">
            <IconCoin className="text-amber-300" />
            {econ.tokens.toLocaleString()}
          </span>
          {asModal && (
            <button
              onClick={close}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:bg-white/15 hover:text-white"
              aria-label="Close shop"
            >
              <IconClose />
            </button>
          )}
        </div>
      </div>

      <div className="mx-3 mb-2 grid grid-cols-4 gap-1 rounded-xl bg-white/[0.04] p-1">
        {([
          ['shop', 'Shop'],
          ['milestones', 'Goals'],
          ['awards', 'Awards'],
          ['cosmetics', 'Looks'],
        ] as [Tab, string][]).map(([id, label]) => (
          <button
            key={id}
            onClick={() => { sound.tick(); setTab(id); }}
            className={`relative rounded-lg py-1 text-[11px] font-medium transition-colors ${
              tab === id ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
            }`}
          >
            {label}
            {id === 'milestones' && anyClaimable && (
              <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-300 align-middle" />
            )}
          </button>
        ))}
      </div>

      <div className="scroll-thin max-h-[min(60vh,430px)] space-y-2 overflow-y-auto px-3 pb-3">
        {tab === 'shop' && (
          <>
            <div className="text-[9.5px] font-semibold tracking-[0.16em] text-white/40 uppercase">Long-Term Upgrades</div>
            <ShopUpgradeCard
              icon={<IconUpgradeTank className="text-sky-300" />}
              title="Click Tank"
              subtitle={`Lv.${econ.clickTankLevel}/${MAX_CLICK_TANK_LEVEL} · +5 max clicks (cap 120)`}
              cost={tankCost}
              tokens={econ.tokens}
              maxed={econ.clickTankLevel >= MAX_CLICK_TANK_LEVEL}
              onBuy={() => { if (buyClickTank()) sound.reward(); else sound.deflect(); }}
            />
            <ShopUpgradeCard
              icon={<IconUpgradeRegen className="text-emerald-300" />}
              title="Regen Tuning"
              subtitle={`Lv.${econ.regenLevel}/${MAX_REGEN_LEVEL} · +0.02/s (cap +0.20/s)`}
              cost={regenCost}
              tokens={econ.tokens}
              maxed={econ.regenLevel >= MAX_REGEN_LEVEL}
              onBuy={() => { if (buyRegenTuning()) sound.reward(); else sound.deflect(); }}
            />

            <div className="pt-1.5 text-[9.5px] font-semibold tracking-[0.16em] text-white/40 uppercase">Tactical Abilities</div>
            {ABILITIES.map((a) => {
              const Icon = ABILITY_ICONS[a.id];
              const owned = econ.abilities[a.id] ?? 0;
              const stockMaxed = a.id === 'shield' && owned >= MAX_PLAYER_SHIELDS;
              const canAfford = !stockMaxed && econ.tokens >= a.cost;
              return (
                <div key={a.id} className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/85">
                    <Icon />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[12px] font-semibold text-white">{a.name}</span>
                      <span className="font-mono text-[9.5px] text-white/40">
                        {a.id === 'shield' ? `${owned}/${MAX_PLAYER_SHIELDS}` : `x${owned}`}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-white/45" title={a.shortDesc}>{a.shortDesc}</div>
                  </div>
                  <button
                    disabled={!canAfford}
                    onClick={() => { if (buyAbility(a.id)) sound.reward(); else sound.deflect(); }}
                    className={`flex min-h-[44px] min-w-[60px] shrink-0 items-center justify-center gap-1 rounded-xl px-3 font-mono text-[11.5px] font-bold transition-colors ${
                      stockMaxed
                        ? 'bg-white/10 text-white/45'
                        : canAfford
                          ? 'bg-amber-300 text-black hover:bg-amber-200 active:scale-95'
                          : 'bg-white/[0.06] text-white/30'
                    }`}
                  >
                    {stockMaxed ? 'Cap' : <><IconCoin size={12} />{a.cost}</>}
                  </button>
                </div>
              );
            })}
          </>
        )}

        {tab === 'milestones' && (
          <div className="space-y-2">
            {milestones.map((m) => (
              <div key={m.key} className={`rounded-xl border p-3 ${m.complete ? 'border-amber-300/35 bg-amber-300/[0.06]' : 'border-white/[0.07] bg-white/[0.03]'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-white">
                      {m.maxed ? <IconCheckCircle className="text-emerald-300" /> : m.complete ? <IconGift className="text-amber-300" /> : null}
                      {m.title}
                    </div>
                    <div className="text-[11px] text-white/50">{m.description}</div>
                  </div>
                  {m.maxed ? (
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/60">Max</span>
                  ) : m.complete ? (
                    <button
                      onClick={() => game.claimActiveMilestone(m.key, m.progress)}
                      className="rounded-full bg-amber-300 px-3 py-1 text-[10.5px] font-bold text-black hover:bg-amber-200"
                    >
                      +{m.reward}
                    </button>
                  ) : (
                    <span className="font-mono text-[10.5px] text-white/45 tabular-nums">{m.progress}/{m.target}</span>
                  )}
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(m.progress / Math.max(1, m.target)) * 100}%`, background: m.complete ? '#fcd34d' : '#38bdf8' }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'awards' && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-white/40 uppercase">
              <IconAward size={12} /> Achievements
            </div>
            {ACHIEVEMENTS.map((a) => {
              const Icon = AWARD_ICONS[a.icon];
              const unlocked = a.unlocked(stats);
              return (
                <div key={a.id} className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${unlocked ? 'border-amber-300/30 bg-amber-300/[0.06]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${unlocked ? 'bg-amber-300/20 text-amber-200' : 'bg-white/[0.05] text-white/25'}`}>
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-[12px] font-semibold ${unlocked ? 'text-white' : 'text-white/50'}`}>{a.name}</div>
                    <div className="text-[10.5px] text-white/40">{a.description}</div>
                  </div>
                  {unlocked && <IconCheckCircle className="text-emerald-300" />}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'cosmetics' && (
          <>
            <div className="text-[9.5px] font-semibold tracking-[0.16em] text-white/40 uppercase">Atmosphere</div>
            <div className="grid grid-cols-5 gap-1.5">
              {THEMES.map((t) => {
                const active = profile.theme === t.id;
                return (
                  <button key={t.id} onClick={() => game.setTheme(t.id)} className="flex flex-col items-center gap-1">
                    <span
                      className="h-9 w-9 rounded-full"
                      style={{
                        background: `radial-gradient(circle at 50% 55%, ${t.shallow} 0%, ${t.deep} 58%, ${t.atmosphere} 75%, transparent 78%)`,
                        boxShadow: active ? `0 0 0 2px ${t.atmosphere}` : 'inset 0 0 0 1px rgba(255,255,255,0.1)',
                      }}
                    />
                    <span className={`text-[9.5px] ${active ? 'text-white' : 'text-white/45'}`}>{t.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 text-[9.5px] font-semibold tracking-[0.16em] text-white/40 uppercase">Tap Ripples</div>
            <div className="grid grid-cols-2 gap-1.5">
              {RIPPLES.map((r) => {
                const unlocked = profile.ripples.includes(r.id);
                const active = profile.ripple === r.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => {
                      if (unlocked) game.setRipple(r.id);
                      else if (econ.tokens >= 90) {
                        economyStore.set({ tokens: econ.tokens - 90 });
                        profileStore.set({ ripples: [...profile.ripples, r.id], ripple: r.id });
                        sound.reward();
                      } else sound.deflect();
                    }}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[11px] ${
                      active ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-white/75 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span>{r.name}</span>
                    {active ? <IconCheck /> : !unlocked ? <span className="font-mono text-[10px] text-amber-200">90</span> : null}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 text-[9.5px] font-semibold tracking-[0.16em] text-white/40 uppercase">Profile Badges</div>
            <div className="flex flex-wrap gap-1.5">
              {BADGES.map((b) => {
                const owned = profile.badges.includes(b.id);
                return (
                  <button
                    key={b.id}
                    onClick={() => {
                      if (owned) return;
                      if (econ.tokens >= 120) {
                        economyStore.set({ tokens: econ.tokens - 120 });
                        profileStore.set({ badges: [...profile.badges, b.id] });
                        sound.reward();
                      } else sound.deflect();
                    }}
                    title={owned ? b.description : 'Unlock for 120 Tokens'}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] ${
                      owned ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-white/45 hover:bg-white/10'
                    }`}
                  >
                    <IconAward size={11} />
                    {b.name}
                    {!owned && <span className="font-mono text-amber-200/80">120</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );

  if (asModal) {
    return (
      <div
        className="animate-fade pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[3px]"
        onClick={close}
      >
        {panel}
      </div>
    );
  }
  return panel;
}

function ShopUpgradeCard({
  icon, title, subtitle, cost, tokens, maxed, onBuy,
}: {
  icon: React.ReactNode; title: string; subtitle: string; cost: number; tokens: number; maxed: boolean; onBuy: () => void;
}) {
  const canAfford = !maxed && tokens >= cost;
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-semibold text-white">{title}</div>
        <div className="text-[10px] text-white/45">{subtitle}</div>
      </div>
      {maxed ? (
        <span className="flex min-h-[44px] items-center rounded-xl bg-white/10 px-3 text-[11px] font-semibold text-white/60">Max</span>
      ) : (
        <button
          disabled={!canAfford}
          onClick={onBuy}
          className={`flex min-h-[44px] min-w-[60px] shrink-0 items-center justify-center gap-1 rounded-xl px-3 font-mono text-[11.5px] font-bold transition-colors ${
            canAfford ? 'bg-sky-500 text-white hover:bg-sky-400 active:scale-95' : 'bg-white/[0.06] text-white/30'
          }`}
        >
          <IconCoin size={12} />{cost}
        </button>
      )}
    </div>
  );
}
