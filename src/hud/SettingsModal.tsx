import { useState } from 'react';
import { sound } from '../audio/soundEngine';
import { THEMES } from '../game/cosmetics';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import {
  applyGraphicsPreset,
  settingsStore,
  type FlagUnificationMode,
  type GraphicsPreset,
} from '../game/settings';
import { useStore } from '../lib/store';
import { IconClose } from './icons';

type Tab = 'performance' | 'visuals' | 'audio';

export function SettingsModal({ game }: { game: GameController }) {
  const [tab, setTab] = useState<Tab>('performance');
  const s = useStore(settingsStore, (st) => st);
  const theme = useStore(profileStore, (p) => p.theme);

  const close = () => {
    sound.tick();
    sessionStore.set({ settingsOpen: false });
  };

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]" onClick={close}>
      <div className="glass animate-rise relative w-full max-w-[500px] rounded-3xl p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
        <button onClick={close} className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close settings">
          <IconClose />
        </button>

        <h2 className="text-xl font-semibold tracking-tight text-white">Settings</h2>
        <p className="mt-0.5 text-[12px] text-white/45">Applied live and saved automatically.</p>

        <div className="mt-4 flex gap-1 rounded-xl bg-white/[0.04] p-1">
          {([
            ['performance', 'Performance'],
            ['visuals', 'Visuals'],
            ['audio', 'Audio'],
          ] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                sound.tick();
                setTab(id);
              }}
              className={`flex-1 rounded-lg py-1.5 text-[12.5px] font-medium transition-colors ${
                tab === id ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white/85'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-4 text-[13px]">
          {tab === 'performance' && (
            <>
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-white/60">Graphics Preset</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((p) => (
                    <button
                      key={p}
                      onClick={() => {
                        sound.tick();
                        applyGraphicsPreset(p);
                      }}
                      className={`rounded-lg border py-1.5 text-[12px] font-semibold capitalize transition-colors ${
                        s.graphicsPreset === p
                          ? 'border-sky-400/50 bg-sky-500/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-medium text-white/60">Render Resolution (Max DPR)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([1, 1.5, 2] as (1 | 1.5 | 2)[]).map((dpr) => (
                    <button
                      key={dpr}
                      onClick={() => {
                        sound.tick();
                        settingsStore.set({ maxDpr: dpr });
                      }}
                      className={`rounded-lg border py-1.5 font-mono text-[12px] transition-colors ${
                        s.maxDpr === dpr
                          ? 'border-sky-400/50 bg-sky-500/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
                      }`}
                    >
                      {dpr.toFixed(1)}×
                    </button>
                  ))}
                </div>
              </div>

              <ToggleRow
                label="Tap Ripples & Pop Animations"
                checked={s.animationsEnabled}
                onChange={(v) => settingsStore.set({ animationsEnabled: v })}
              />
              <ToggleRow
                label="Battery Saver / Reduced Motion"
                checked={s.reducedMotion}
                onChange={(v) => settingsStore.set({ reducedMotion: v })}
              />
              <ToggleRow
                label="Show FPS Counter"
                checked={s.showFps}
                onChange={(v) => settingsStore.set({ showFps: v })}
              />
            </>
          )}

          {tab === 'visuals' && (
            <>
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-white/60">Atmosphere Theme</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {THEMES.map((t) => {
                    const active = theme === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => game.setTheme(t.id)}
                        className="flex flex-col items-center gap-1"
                      >
                        <span
                          className="h-9 w-9 rounded-full transition-transform hover:scale-105"
                          style={{
                            background: `radial-gradient(circle at 50% 55%, ${t.shallow} 0%, ${t.deep} 58%, ${t.atmosphere} 75%, transparent 78%)`,
                            boxShadow: active ? `0 0 0 2px ${t.atmosphere}, 0 0 14px ${t.atmosphere}66` : 'inset 0 0 0 1px rgba(255,255,255,0.1)',
                          }}
                        />
                        <span className={`text-[10px] ${active ? 'text-white' : 'text-white/45'}`}>{t.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-medium text-white/60">Flag Unification Mode</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    ['auto', 'Auto on Zoom'],
                    ['unified', 'Always Unified'],
                    ['per-tile', 'Always Per-Tile'],
                  ] as [FlagUnificationMode, string][]).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => {
                        sound.tick();
                        settingsStore.set({ flagUnificationMode: id });
                      }}
                      className={`rounded-lg border py-1.5 text-[11.5px] font-medium transition-colors ${
                        s.flagUnificationMode === id
                          ? 'border-sky-400/50 bg-sky-500/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <SliderRow
                label="Tile Elevation Depth (Low-Profile)"
                value={s.elevationDepth}
                min={0.4}
                max={1.4}
                step={0.05}
                format={(v) => `${v.toFixed(2)}x`}
                onChange={(v) => settingsStore.set({ elevationDepth: v })}
              />
              <SliderRow
                label="Tile Gap Opacity"
                value={s.gapOpacity}
                min={0}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => settingsStore.set({ gapOpacity: v })}
              />
              <ToggleRow
                label="Show Global Chat / Event Feed"
                checked={s.showChat}
                onChange={(v) => settingsStore.set({ showChat: v })}
              />
              <SliderRow
                label="HUD Scale"
                value={s.hudScale}
                min={0.85}
                max={1.15}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => settingsStore.set({ hudScale: v })}
              />
              <SliderRow
                label="HUD Opacity"
                value={s.hudOpacity}
                min={0.45}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => settingsStore.set({ hudOpacity: v })}
              />
            </>
          )}

          {tab === 'audio' && (
            <>
              <SliderRow
                label="Master Volume"
                value={s.masterVolume}
                min={0}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => {
                  settingsStore.set({ masterVolume: v });
                  sound.setVolume(v);
                }}
              />
              <ToggleRow
                label="Tap SFX"
                checked={s.tapSfx}
                onChange={(v) => settingsStore.set({ tapSfx: v })}
              />
              <ToggleRow
                label="Quest Completion Chime"
                checked={s.questChime}
                onChange={(v) => settingsStore.set({ questChime: v })}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => {
        sound.tick();
        onChange(!checked);
      }}
      className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5 text-left hover:bg-white/[0.06]"
    >
      <span className="text-[12.5px] text-white/85">{label}</span>
      <span
        className={`relative h-5 w-9 rounded-full transition-colors ${checked ? 'bg-sky-500' : 'bg-white/15'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
        <span className="text-white/75">{label}</span>
        <span className="font-mono text-white/50 tabular-nums">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="hex-slider w-full"
      />
    </div>
  );
}
