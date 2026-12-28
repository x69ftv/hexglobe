import { useStore } from '../lib/store';
import { withAlpha } from '../lib/color';
import { sessionStore } from '../game/profile';
import { IconFlag } from './icons';
import { PicAccount, PicCrown, PicShatteredCrown, PicShield } from './PictureIcons';

export function Toasts() {
  const toasts = useStore(sessionStore, (s) => s.toasts);
  return (
    <div className="pointer-events-none absolute top-14 left-1/2 z-20 flex w-[min(92vw,360px)] -translate-x-1/2 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass animate-rise flex items-start gap-2.5 rounded-xl px-3.5 py-2.5"
          style={{ boxShadow: t.color ? `0 0 0 1px ${withAlpha(t.color, 0.35)}, 0 12px 30px -10px ${withAlpha(t.color, 0.35)}` : undefined }}
        >
          {t.kind === 'province' ? (
            <IconFlag className="mt-0.5 text-amber-300" />
          ) : t.kind === 'shield' ? (
            <PicShield size={18} className="mt-0.5" />
          ) : t.kind === 'formation' ? (
            <PicCrown size={18} className="mt-0.5" />
          ) : t.kind === 'collapse' ? (
            <PicShatteredCrown size={18} className="mt-0.5" />
          ) : t.kind === 'auth' ? (
            <PicAccount size={18} className="mt-0.5" />
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-white">{t.title}</div>
            <div className="mt-0.5 text-[11px] text-white/60">{t.body}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
