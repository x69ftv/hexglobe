/**
 * Shared badge registry for Hexglobe.
 * Persisted in SQLite `accounts` (`badges` JSON array + `active_badge` string).
 */

export const TESTER_WINDOW_OPEN = true;

export const FOUNDER_USERNAMES = ['x69ftv', 'founder', 'admin', 'karwan'];

export const BADGE_DEFS = [
  {
    id: 'TESTER',
    name: 'Tester',
    description: 'Early player registered during the Tester window.',
    accent: '#2dd4bf',
  },
  {
    id: 'FOUNDER',
    name: 'Founder',
    description: 'Hexglobe creator & founder.',
    accent: '#f43f5e',
  },
  {
    id: 'EMPEROR',
    name: 'Emperor',
    description: 'Formed a historical empire or union.',
    accent: '#f59e0b',
  },
  {
    id: 'MEDIAN',
    name: 'Median',
    description: 'Formed the Median Empire as Kurdistan.',
    accent: '#fbbf24',
  },
  {
    id: 'CONQUEROR',
    name: 'Conqueror',
    description: 'Captured 50+ provinces total.',
    accent: '#f97316',
  },
  {
    id: 'SCHOLAR',
    name: 'Quiz Master',
    description: 'Answered 10+ map quizzes correctly.',
    accent: '#38bdf8',
  },
  {
    id: 'DEFENDER',
    name: 'Defender',
    description: 'Blocked 25+ enemy attacks with shields.',
    accent: '#94a3b8',
  },
  {
    id: 'VETERAN',
    name: 'Veteran',
    description: 'Reached Level 10+.',
    accent: '#eab308',
  },
];

export const BADGE_IDS = BADGE_DEFS.map((b) => b.id);
export const BADGE_BY_ID = new Map(BADGE_DEFS.map((b) => [b.id, b]));
