export const KURDISTAN_ID: 'KUR';
export const KURDISTAN_CODE: 'kur';
export const KURDISTAN_PARTS: readonly ['bakur', 'bashur', 'rojava', 'rojhelat'];
export const CONTROL_THRESHOLD: number;
export const LOSS_THRESHOLD: number;
export const COLLAPSE_COOLDOWN_MS: number;

export type FormableRequirement =
  | string
  | { codes: string[]; label: string }
  | { code: string; regionFilter: 'north' | 'south' | 'ne' | 'east'; label: string }
  | { kurdistanPart: 'bakur' | 'bashur' | 'rojava' | 'rojhelat'; label: string };

export type FormableCollapseRule =
  | { type: 'countries'; count: number }
  | { type: 'provinces'; ratio: number };

export interface FormableDef {
  id: string;
  code?: string;
  name: string;
  category: string;
  color: string;
  secondaryColor: string;
  accentColor: string;
  emblemMotif: string;
  allowedStartCountries: string[];
  requirements: FormableRequirement[];
  collapse: FormableCollapseRule;
}

export interface FormableReqTileSet {
  key: string;
  label: string;
  tileIdxs: Int32Array;
  provIdxs: Int32Array;
}

export interface FormableTileSet {
  formableId: string;
  requirements: FormableReqTileSet[];
  coreProvIdxs: Int32Array;
  coreProvTiles: Int32Array[];
}

export interface FormableRequirementStatus {
  key: string;
  label: string;
  ratio: number;
  controlled: boolean;
  totalTiles: number;
  ownedTiles: number;
}

export interface FormableEvaluation {
  controlledCount: number;
  totalRequirements: number;
  controlledKeys: string[];
  ownedCoreProvinces: number;
  totalCoreProvinces: number;
  coreProvincePct: number;
  eligible: boolean;
  shouldCollapse: boolean;
  progressLabel: string;
  progressRatio: number;
  requirementStatuses: FormableRequirementStatus[];
}

export const FORMABLES: FormableDef[];
export const FORMABLE_BY_ID: Map<string, FormableDef>;
export const FORMABLE_CATEGORIES: string[];

export function isAllowedStart(formable: FormableDef, countryIdOrCode: string | null | undefined): boolean;
export function buildFormableTileSets(land: {
  countries: Array<{ code?: string; id?: string; name: string }>;
  provinces: Array<{ countryIdx: number; part?: string; lat?: number; lng?: number }>;
  countryIndices: Uint16Array | number[];
  provinceIndices: Uint16Array | number[];
  tileCount?: number;
  cells?: string[];
}): Map<string, FormableTileSet>;
export function evaluateFormableProgress(
  formable: FormableDef,
  tileSet: FormableTileSet | undefined,
  countryId: number,
  owners: Uint16Array | number[],
  prevControlled?: Iterable<string>,
): FormableEvaluation;
