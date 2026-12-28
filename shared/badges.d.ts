export type AccountBadgeId =
  | 'TESTER'
  | 'FOUNDER'
  | 'EMPEROR'
  | 'MEDIAN'
  | 'CONQUEROR'
  | 'SCHOLAR'
  | 'DEFENDER'
  | 'VETERAN';

export interface AccountBadgeDef {
  id: AccountBadgeId;
  name: string;
  description: string;
  accent: string;
}

export const TESTER_WINDOW_OPEN: boolean;
export const FOUNDER_USERNAMES: string[];
export const BADGE_DEFS: AccountBadgeDef[];
export const BADGE_IDS: AccountBadgeId[];
export const BADGE_BY_ID: Map<string, AccountBadgeDef>;
