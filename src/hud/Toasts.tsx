import { useStore } from '../lib/store';
import { withAlpha } from '../lib/color';
import { sessionStore } from '../game/profile';

export function Toasts() {
  const toasts = useStore(sessionStore, (s) => s.toasts);
  return (
    <div className="absolute top-5 left-1/2 flex w-[min(92vw,340px)] -translate-x-1/2 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass animate-rise rounded-xl px-3.5 py-2.5"
          style={{ boxShadow: t.color ? `0 0 0 1px ${withAlpha(t.color, 0.35)}, 0 12px 30px -10px ${withAlpha(t.color, 0.35)}` : undefined }}
        >
          <div className="text-[12px] font-semibold text-white">{t.title}</div>
          <div className="mt-0.5 text-[11px] text-white/55">Unlock: {t.body} — open Quests to claim</div>
        </div>
      ))}
    </div>
  );
}
