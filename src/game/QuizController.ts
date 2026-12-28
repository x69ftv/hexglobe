import { sound } from '../audio/soundEngine';
import { GLOBE_RADIUS } from '../globe/geo';
import { ABILITY_IDS } from './abilities';
import { authStore } from './auth';
import { addAbility, addTokens } from './economy';
import { countryIdOf } from './factions';
import { profileStore, sessionStore, type MegaStanding, type QuizProvinceTarget, type QuizQuestion, type QuizRewardItem } from './profile';
import type { LandData } from './types';
import type { MegaEventMsg, WebSocketGameStateAdapter } from './WebSocketGameStateAdapter';

interface FullQuestion extends QuizQuestion {
  answer: number;
}

function randomReward(): QuizRewardItem {
  if (Math.random() < 0.78) {
    const ability = ABILITY_IDS[(Math.random() * ABILITY_IDS.length) | 0];
    return { kind: 'ability', ability };
  }
  return { kind: 'tokens', amount: 65 };
}

function applyRewards(rewards: QuizRewardItem[]): void {
  for (const r of rewards) {
    if (r.kind === 'ability' && r.ability) addAbility(r.ability, 1);
    else if (r.kind === 'tokens' && r.amount) addTokens(r.amount);
  }
}

let flySeqLocal = 1000;

export class QuizController {
  private bank: FullQuestion[] = [];
  private soloTimer: ReturnType<typeof setTimeout> | undefined;
  private spMegaTimer: ReturnType<typeof setTimeout> | undefined;
  private spMegaActive: {
    eventId: string;
    questions: FullQuestion[];
    province: QuizProvinceTarget | null;
    qIdx: number;
    myScore: number;
    answered: boolean;
    ai: { id: string; name: string; countryId: number; score: number; skill: number }[];
    questionMs: number;
    timer?: ReturnType<typeof setTimeout>;
  } | null = null;
  private megaUnsub: (() => void) | null = null;

  constructor(
    private readonly remoteAdapter: WebSocketGameStateAdapter,
    private readonly land: LandData,
  ) {
    void this.loadBank();
    this.megaUnsub = remoteAdapter.subscribeMega((msg) => this.handleServerMega(msg));
    this.scheduleNextSoloQuiz();
    this.scheduleNextSpMega();
  }

  private async loadBank(): Promise<void> {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/quiz-questions.json`);
      if (res.ok) this.bank = (await res.json()) as FullQuestion[];
    } catch { /* ignore */ }
  }

  private pickQuizProvince(flagCode?: string | null): QuizProvinceTarget | null {
    const provs = this.land.provinces;
    if (!provs.length) return null;
    if (flagCode) {
      const ci = this.land.countries.findIndex((c) => c.code === flagCode.toLowerCase());
      if (ci >= 0) {
        const matches = provs.filter((p) => p.countryIdx === ci);
        if (matches.length) {
          const p = matches[(Math.random() * matches.length) | 0];
          return { id: p.id, name: p.name, lat: p.lat ?? this.land.countries[ci].lat, lng: p.lng ?? this.land.countries[ci].lng };
        }
      }
    }
    const p = provs[(Math.random() * provs.length) | 0];
    return { id: p.id, name: p.name, lat: p.lat ?? 32, lng: p.lng ?? 20 };
  }

  flyToActiveQuizProvince(): void {
    const s = sessionStore.get();
    const target = s.megaQuiz?.province ?? s.soloQuiz?.province;
    if (!target) return;
    sessionStore.set({
      flyTarget: { lat: target.lat, lng: target.lng, distance: GLOBE_RADIUS * 1.48, seq: flySeqLocal++ },
    });
    sound.tick();
  }

  // ---------------------------------------------------------------------------
  // Random Solo Quiz
  // ---------------------------------------------------------------------------

  private scheduleNextSoloQuiz(): void {
    clearTimeout(this.soloTimer);
    const delay = (2.5 + Math.random() * 2.0) * 60_000;
    this.soloTimer = setTimeout(() => {
      const s = sessionStore.get();
      if (s.mode !== 'menu' && !s.soloQuiz && !s.megaQuiz) this.triggerSoloQuiz();
      else this.scheduleNextSoloQuiz();
    }, delay);
  }

  private pushQuizEvent(text: string): void {
    sessionStore.set((s) => {
      const entry = { id: Date.now() + Math.floor(Math.random() * 999), kind: 'quiz' as const, text, at: Date.now() };
      const readingEvents = s.chatOpen && s.chatTab === 'events';
      return {
        warFeed: [entry, ...s.warFeed].slice(0, 60),
        eventFeed: [...s.eventFeed, entry].slice(-120),
        eventsUnread: readingEvents ? 0 : s.eventsUnread + 1,
      };
    });
  }

  triggerSoloQuiz(): void {
    if (!this.bank.length) return;
    const q = this.bank[(Math.random() * this.bank.length) | 0];
    const province = this.pickQuizProvince(q.flagCode);
    sound.quizPing();
    this.pushQuizEvent(`NEW QUIZ spawned in ${province?.name ?? 'the world'}!`);
    sessionStore.set({
      soloQuiz: {
        phase: 'ready',
        question: q,
        province,
        endsAt: 0,
        selected: null,
        correct: null,
        reward: null,
      },
    });
  }

  openSoloQuiz(): void {
    const cur = sessionStore.get().soloQuiz;
    if (!cur || cur.phase !== 'ready') return;
    if (cur.province) {
      sessionStore.set({
        flyTarget: { lat: cur.province.lat, lng: cur.province.lng, distance: GLOBE_RADIUS * 1.5, seq: flySeqLocal++ },
      });
    }
    sound.tick();
    const endsAt = Date.now() + 15_000;
    sessionStore.set({ soloQuiz: { ...cur, phase: 'active', endsAt } });
    setTimeout(() => {
      const now = sessionStore.get().soloQuiz;
      if (now && now.phase === 'active' && now.question.id === cur.question.id) {
        this.answerSoloQuiz(-1);
      }
    }, 15_100);
  }

  answerSoloQuiz(choice: number): void {
    const cur = sessionStore.get().soloQuiz;
    if (!cur || cur.phase !== 'active') return;
    const full = cur.question as FullQuestion;
    const correct = choice === full.answer;
    const reward = correct ? randomReward() : null;
    if (reward) {
      applyRewards([reward]);
      profileStore.set((p) => ({ quizzesWon: p.quizzesWon + 1 }));
      sound.chime();
    } else {
      sound.deflect();
    }
    sessionStore.set({
      soloQuiz: { ...cur, phase: 'result', selected: choice, correct, reward },
    });
  }

  dismissSoloQuiz(): void {
    sessionStore.set({ soloQuiz: null });
    this.scheduleNextSoloQuiz();
  }

  // ---------------------------------------------------------------------------
  // Mega Quiz
  // ---------------------------------------------------------------------------

  private scheduleNextSpMega(): void {
    clearTimeout(this.spMegaTimer);
    const delay = (12 + Math.random() * 3) * 60_000;
    this.spMegaTimer = setTimeout(() => {
      const s = sessionStore.get();
      if (s.mode === 'singleplayer' && !s.megaQuiz) this.triggerMegaQuiz();
      else this.scheduleNextSpMega();
    }, delay);
  }

  triggerMegaQuiz(countdownMs = 15_000, questionMs = 10_000): void {
    const mode = sessionStore.get().mode;
    if (mode === 'multiplayer') {
      this.remoteAdapter.sendRaw({ t: 'trigger_mega_quiz', countdownMs, questionMs });
      return;
    }
    if (!this.bank.length || this.spMegaActive) return;
    const pool = this.bank.slice().sort(() => Math.random() - 0.5).slice(0, 5);
    const province = this.pickQuizProvince();
    const eventId = `sp-mega-${Date.now()}`;
    const startsAt = Date.now() + countdownMs;
    this.spMegaActive = {
      eventId,
      questions: pool,
      province,
      qIdx: -1,
      myScore: 0,
      answered: false,
      questionMs,
      ai: [
        { id: 'ai1', name: 'Aurelia', countryId: 75, score: 0, skill: 0.62 },
        { id: 'ai2', name: 'Kaito', countryId: 112, score: 0, skill: 0.72 },
        { id: 'ai3', name: 'Nadia', countryId: 54, score: 0, skill: 0.54 },
        { id: 'ai4', name: 'Mateo', countryId: 32, score: 0, skill: 0.58 },
      ],
    };
    sound.quizPing();
    this.pushQuizEvent(`NEW MEGA QUIZ in ${province?.name ?? 'the world'}!`);
    sessionStore.set({
      megaQuiz: {
        phase: 'countdown',
        eventId,
        joined: false,
        province,
        startsAt,
        total: 5,
        myScore: 0,
      },
    });
    this.spMegaActive.timer = setTimeout(() => this.advanceSpMega(), countdownMs);
  }

  joinMegaQuiz(): void {
    const cur = sessionStore.get().megaQuiz;
    if (!cur || cur.phase !== 'countdown') return;
    if (cur.province) {
      sessionStore.set({
        flyTarget: { lat: cur.province.lat, lng: cur.province.lng, distance: GLOBE_RADIUS * 1.5, seq: flySeqLocal++ },
      });
    }
    sound.tick();
    const fid = profileStore.get().factionId;
    if (sessionStore.get().mode === 'multiplayer') {
      this.remoteAdapter.sendRaw({
        t: 'mega_join',
        eventId: cur.eventId,
        playerName: authStore.get().username,
        countryId: countryIdOf(fid),
      });
    }
    sessionStore.set({ megaQuiz: { ...cur, joined: true } });
  }

  answerMegaQuiz(choice: number): void {
    const cur = sessionStore.get().megaQuiz;
    if (!cur || cur.phase !== 'question' || (cur.selected !== null && cur.selected !== undefined)) return;
    sound.tick();

    if (sessionStore.get().mode === 'multiplayer') {
      this.remoteAdapter.sendRaw({ t: 'mega_answer', eventId: cur.eventId, qIdx: cur.qIdx, choice });
      sessionStore.set({ megaQuiz: { ...cur, selected: choice } });
      return;
    }

    const sp = this.spMegaActive;
    if (!sp || sp.answered) return;
    sp.answered = true;
    const q = sp.questions[sp.qIdx];
    const correct = choice === q.answer;
    if (correct) sp.myScore++;
    sessionStore.set({
      megaQuiz: { ...cur, selected: choice, lastCorrect: correct, lastCorrectIndex: q.answer, myScore: sp.myScore },
    });
  }

  dismissMegaQuiz(): void {
    if (this.spMegaActive?.timer) clearTimeout(this.spMegaActive.timer);
    this.spMegaActive = null;
    sessionStore.set({ megaQuiz: null });
    this.scheduleNextSpMega();
  }

  private advanceSpMega(): void {
    const sp = this.spMegaActive;
    if (!sp) return;
    const cur = sessionStore.get().megaQuiz;
    if (!cur || !cur.joined) { this.dismissMegaQuiz(); return; }
    sp.qIdx++;
    if (sp.qIdx >= sp.questions.length) { this.finishSpMega(); return; }
    sp.answered = false;
    for (const bot of sp.ai) if (Math.random() < bot.skill) bot.score++;
    const q = sp.questions[sp.qIdx];
    sessionStore.set({
      megaQuiz: {
        ...cur,
        phase: 'question',
        qIdx: sp.qIdx,
        question: q,
        endsAt: Date.now() + sp.questionMs,
        selected: null,
        lastCorrect: null,
        lastCorrectIndex: undefined,
      },
    });
    sp.timer = setTimeout(() => this.advanceSpMega(), sp.questionMs);
  }

  private finishSpMega(): void {
    const sp = this.spMegaActive;
    if (!sp) return;
    const myCid = countryIdOf(profileStore.get().factionId);
    const standings: MegaStanding[] = [
      { id: 'you', name: authStore.get().username, countryId: myCid, score: sp.myScore },
      ...sp.ai.map((b) => ({ id: b.id, name: b.name, countryId: b.countryId, score: b.score })),
    ].sort((a, b) => b.score - a.score);

    const maxScore = standings[0]?.score ?? 0;
    const winners = maxScore > 0 ? standings.filter((s) => s.score === maxScore) : [];
    const isWinner = maxScore > 0 && sp.myScore === maxScore;
    const rewardMultiplier = isWinner ? (winners.length === 1 ? 3 : 2) : 0;
    const rewards: QuizRewardItem[] = [];
    for (let i = 0; i < rewardMultiplier; i++) rewards.push(randomReward());
    if (rewards.length) {
      applyRewards(rewards);
      profileStore.set((p) => ({ quizzesWon: p.quizzesWon + 1 }));
      sound.chime();
    }

    const cur = sessionStore.get().megaQuiz;
    if (cur) {
      sessionStore.set({
        megaQuiz: {
          ...cur, phase: 'results', standings, winnerCount: winners.length,
          isTie: winners.length >= 2, rewardMultiplier, rewards, myScore: sp.myScore,
        },
      });
    }
    this.spMegaActive = null;
  }

  private handleServerMega(msg: MegaEventMsg): void {
    const cur = sessionStore.get().megaQuiz;
    if (msg.t === 'mega_countdown') {
      sound.quizPing();
      const prov = (msg.province as QuizProvinceTarget) ?? this.pickQuizProvince();
      this.pushQuizEvent(`NEW MEGA QUIZ in ${prov?.name ?? 'the world'}!`);
      sessionStore.set({
        megaQuiz: {
          phase: 'countdown',
          eventId: msg.eventId as string,
          joined: false,
          province: prov,
          startsAt: msg.startsAt as number,
          total: (msg.total as number) ?? 5,
          myScore: 0,
        },
      });
    } else if (msg.t === 'mega_question') {
      sessionStore.set({
        megaQuiz: {
          phase: 'question',
          eventId: msg.eventId as string,
          joined: true,
          province: (msg.province as QuizProvinceTarget) ?? cur?.province ?? null,
          qIdx: msg.qIdx as number,
          total: msg.total as number,
          question: {
            id: `mq-${msg.qIdx}`,
            category: msg.category as string,
            prompt: msg.prompt as string,
            flagCode: (msg.flagCode as string) ?? null,
            options: msg.options as string[],
          },
          endsAt: msg.endsAt as number,
          selected: null,
          lastCorrect: null,
          lastCorrectIndex: undefined,
          myScore: cur?.myScore ?? 0,
        },
      });
    } else if (msg.t === 'mega_answer_ack' && cur) {
      sessionStore.set({
        megaQuiz: {
          ...cur,
          lastCorrect: msg.correct as boolean,
          lastCorrectIndex: msg.correctIndex as number,
          myScore: msg.score as number,
        },
      });
    } else if (msg.t === 'mega_results') {
      const rewards = (msg.rewards as QuizRewardItem[]) ?? [];
      if (rewards.length) {
        applyRewards(rewards);
        profileStore.set((p) => ({ quizzesWon: p.quizzesWon + 1 }));
        sound.chime();
      }
      sessionStore.set({
        megaQuiz: {
          phase: 'results',
          eventId: msg.eventId as string,
          joined: true,
          total: 5,
          myScore: (msg.myScore as number) ?? 0,
          standings: (msg.standings as MegaStanding[]) ?? [],
          winnerCount: (msg.winnerCount as number) ?? 0,
          isTie: (msg.isTie as boolean) ?? false,
          rewardMultiplier: (msg.rewardMultiplier as number) ?? 0,
          rewards,
        },
      });
    }
  }

  dispose(): void {
    clearTimeout(this.soloTimer);
    clearTimeout(this.spMegaTimer);
    if (this.spMegaActive?.timer) clearTimeout(this.spMegaActive.timer);
    this.megaUnsub?.();
  }
}
