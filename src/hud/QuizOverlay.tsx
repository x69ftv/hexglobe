import { useEffect, useState } from 'react';
import { ABILITY_BY_ID } from '../game/abilities';
import { factionByCountryId } from '../game/factions';
import type { GameController } from '../game/GameController';
import { sessionStore, type QuizRewardItem } from '../game/profile';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconClose } from './icons';
import { PicQuizBeacon, PicTrophy } from './PictureIcons';

function formatReward(r: QuizRewardItem): string {
  if (r.kind === 'ability' && r.ability) return `+1 ${ABILITY_BY_ID.get(r.ability)?.name ?? r.ability}`;
  return `+${r.amount ?? 65} Tokens`;
}

export function QuizOverlay({ game }: { game: GameController }) {
  const solo = useStore(sessionStore, (s) => s.soloQuiz);
  const mega = useStore(sessionStore, (s) => s.megaQuiz);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!solo && !mega) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [solo, mega]);

  return (
    <>
      {/* High-contrast pulsing "NEW QUIZ" HUD button (desktop; mobile renders inside MobileTopBar) */}
      {solo?.phase === 'ready' && (
        <div className="hud-desktop-flex pointer-events-auto absolute top-20 left-1/2 -translate-x-1/2">
          <button
            onClick={() => {
              game.quizzes.flyToActiveQuizProvince();
              game.quizzes.openSoloQuiz();
            }}
            className="animate-rise flex items-center gap-2.5 rounded-full border-2 border-amber-200 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-[13px] font-black tracking-wide text-slate-950 shadow-[0_0_32px_rgba(251,191,36,0.65)] transition-transform hover:scale-105 active:scale-95"
          >
            <PicQuizBeacon size={22} />
            <span className="animate-pulse">NEW QUIZ</span>
            {solo.province && (
              <span className="hidden rounded-full bg-slate-950/20 px-2 py-0.5 text-[11px] font-bold sm:inline">
                {solo.province.name}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Solo Quiz Active / Result Card */}
      {solo && (solo.phase === 'active' || solo.phase === 'result') && (
        <div className="animate-fade pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="glass animate-rise relative w-full max-w-[420px] rounded-3xl p-5">
            <button
              onClick={() => game.quizzes.dismissSoloQuiz()}
              className="absolute top-4 right-4 rounded-full p-1 text-white/45 hover:bg-white/10 hover:text-white"
              aria-label="Dismiss quiz"
            >
              <IconClose />
            </button>

            <div className="flex items-center justify-between pr-8">
              <span className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.16em] text-amber-300 uppercase">
                <PicQuizBeacon size={16} /> NEW QUIZ · {solo.question.category}
              </span>
              {solo.phase === 'active' && (
                <span className="font-mono text-[11px] font-bold text-white tabular-nums">
                  {Math.max(0, Math.ceil((solo.endsAt - now) / 1000))}s
                </span>
              )}
            </div>

            {solo.phase === 'active' && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-amber-400 transition-[width] duration-200"
                  style={{ width: `${Math.max(0, Math.min(100, ((solo.endsAt - now) / 15_000) * 100))}%` }}
                />
              </div>
            )}

            <div className="mt-4 flex items-center gap-3">
              {solo.question.flagCode && <CountryFlag code={solo.question.flagCode} size="lg" />}
              <h3 className="text-[16px] font-semibold leading-snug text-white">{solo.question.prompt}</h3>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2">
              {solo.question.options.map((opt, idx) => {
                const isSelected = solo.selected === idx;
                const isAnswer = solo.question.answer === idx;
                const style =
                  solo.phase === 'result'
                    ? isAnswer
                      ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                      : isSelected
                        ? 'border-rose-400/60 bg-rose-500/25 text-rose-100'
                        : 'border-white/5 bg-white/[0.02] text-white/40'
                    : 'border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.12]';
                return (
                  <button
                    key={idx}
                    disabled={solo.phase !== 'active'}
                    onClick={() => game.quizzes.answerSoloQuiz(idx)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors ${style}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {solo.phase === 'result' && (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-white/[0.05] px-3.5 py-2.5">
                <div className="text-[12.5px]">
                  {solo.correct ? (
                    <span className="font-semibold text-emerald-300">
                      Correct! {solo.reward ? formatReward(solo.reward) : '+1 Reward'}
                    </span>
                  ) : (
                    <span className="text-rose-200">Not quite — better luck next time!</span>
                  )}
                </div>
                <button
                  onClick={() => game.quizzes.dismissSoloQuiz()}
                  className="rounded-lg bg-white/15 px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-white/25"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Server-Wide Mega Quiz: High-contrast pulsing NEW QUIZ banner (desktop; mobile renders inside MobileTopBar) */}
      {mega?.phase === 'countdown' && (
        <div className="hud-desktop-flex pointer-events-auto absolute top-16 left-1/2 -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-full border-2 border-amber-200 bg-gradient-to-r from-sky-600 to-amber-600 px-4 py-2 shadow-[0_0_32px_rgba(251,191,36,0.45)]">
            <PicQuizBeacon size={22} />
            <span className="text-[12.5px] font-black text-white">
              NEW QUIZ in {Math.max(0, Math.ceil(((mega.startsAt ?? now) - now) / 1000))}s
            </span>
            {mega.joined ? (
              <span className="rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                Joined!
              </span>
            ) : (
              <button
                onClick={() => game.quizzes.joinMegaQuiz()}
                className="rounded-full bg-amber-300 px-3 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-200"
              >
                Join (3× Prize)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mega Quiz Active Question */}
      {mega?.phase === 'question' && mega.question && (
        <div className="animate-fade pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
          <div className="glass animate-rise w-full max-w-[440px] rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[10.5px] font-semibold tracking-[0.16em] text-sky-300 uppercase">
                <PicTrophy size={16} />
                Mega Quiz · Q{(mega.qIdx ?? 0) + 1}/{mega.total}
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="text-amber-200">Score: {mega.myScore}</span>
                <span className="font-bold text-white tabular-nums">
                  {Math.max(0, Math.ceil(((mega.endsAt ?? now) - now) / 1000))}s
                </span>
              </div>
            </div>

            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-sky-400 transition-[width] duration-150"
                style={{ width: `${Math.max(0, Math.min(100, (((mega.endsAt ?? now) - now) / 10_000) * 100))}%` }}
              />
            </div>

            <div className="mt-4 flex items-center gap-3">
              {mega.question.flagCode && <CountryFlag code={mega.question.flagCode} size="lg" />}
              <h3 className="text-[16px] font-semibold leading-snug text-white">{mega.question.prompt}</h3>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2">
              {mega.question.options.map((opt, idx) => {
                const picked = mega.selected === idx;
                const locked = mega.selected !== null && mega.selected !== undefined;
                const isRight = mega.lastCorrectIndex === idx;
                const style = locked
                  ? isRight
                    ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
                    : picked
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                      : 'border-white/5 bg-white/[0.02] text-white/40'
                  : 'border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.12]';
                return (
                  <button
                    key={idx}
                    disabled={locked}
                    onClick={() => game.quizzes.answerMegaQuiz(idx)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors ${style}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mega Quiz Results */}
      {mega?.phase === 'results' && (
        <div className="animate-fade pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
          <div className="glass animate-rise relative w-full max-w-[420px] rounded-3xl p-5">
            <button
              onClick={() => game.quizzes.dismissMegaQuiz()}
              className="absolute top-4 right-4 rounded-full p-1 text-white/45 hover:bg-white/10 hover:text-white"
              aria-label="Close results"
            >
              <IconClose />
            </button>

            <div className="flex items-center gap-2 text-amber-300">
              <PicTrophy size={20} />
              <span className="text-[11px] font-bold tracking-[0.18em] uppercase">Mega Quiz Results</span>
            </div>
            <h3 className="mt-1 text-xl font-bold text-white">
              {mega.rewardMultiplier === 3
                ? '1st Place Victory! (3× Reward)'
                : mega.rewardMultiplier === 2
                  ? 'Tied 1st Place! (2× Reward Each)'
                  : `Finished with ${mega.myScore}/${mega.total}`}
            </h3>

            {mega.rewards && mega.rewards.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {mega.rewards.map((r, i) => (
                  <span key={i} className="rounded-full bg-amber-300/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-300/40">
                    {formatReward(r)}
                  </span>
                ))}
              </div>
            )}

            <ol className="mt-4 space-y-1.5">
              {(mega.standings ?? []).map((st, idx) => {
                const f = factionByCountryId(st.countryId);
                return (
                  <li key={st.id} className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-3 py-1.5 text-[12.5px]">
                    <span className="w-4 font-mono text-[11px] text-white/40">{idx + 1}</span>
                    <CountryFlag code={f?.code} size="xs" />
                    <span className="min-w-0 flex-1 truncate font-medium text-white">{st.name}</span>
                    <span className="font-mono font-bold text-amber-200 tabular-nums">{st.score}/5</span>
                  </li>
                );
              })}
            </ol>

            <button
              onClick={() => game.quizzes.dismissMegaQuiz()}
              className="mt-4 w-full rounded-xl bg-sky-500 py-2.5 text-[13px] font-semibold text-white hover:bg-sky-400"
            >
              Back to Globe
            </button>
          </div>
        </div>
      )}
    </>
  );
}
