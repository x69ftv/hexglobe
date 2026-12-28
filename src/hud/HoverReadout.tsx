import { MAX_TILE_SHIELDS } from '../game/abilities';
import { getDisplayCountry } from '../game/factions';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { GLOBE_RADIUS } from '../globe/geo';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { PicGem, PicShield } from './PictureIcons';

export function HoverReadout({ game }: { game: GameController }) {
  const tile = useStore(sessionStore, (s) => s.hoverTile);
  const zoomDist = useStore(sessionStore, (s) => s.zoomDist);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  if (tile < 0) return null;

  const ownerCid = game.adapter.countryIdOfTile(tile);
  const ownerDisp = ownerCid > 0 ? getDisplayCountry(ownerCid, activeFormations) : null;
  const country = game.land.countries[game.land.countryIndices[tile]];
  const province = game.land.provinces[game.land.provinceIndices[tile]];
  const shields = game.adapter.shieldOfTile(tile);
  const landValue = game.adapter.landValueOfTile(tile);
  const showProvince = province && province.name !== country?.name && zoomDist < GLOBE_RADIUS * 1.85;

  return (
    <div className="glass animate-fade flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] text-white/65">
      <CountryFlag code={ownerDisp?.code ?? country?.code} formableId={ownerDisp?.formableId} size="xs" />
      <span className="font-semibold text-white/90">{country?.name ?? 'Land'}</span>
      {showProvince && (
        <>
          <span className="text-white/25">·</span>
          <span className="text-sky-200/85">{province.name}</span>
        </>
      )}
      <span className="text-white/25">·</span>
      <span className={ownerDisp ? 'text-white/85' : 'text-white/45'}>
        {ownerDisp ? ownerDisp.name : 'Unclaimed'}
      </span>
      <span className="text-white/25">·</span>
      <span className="flex items-center gap-1 font-mono text-amber-200/90 tabular-nums" title="Land Value multiplier">
        <PicGem size={13} />
        {landValue.toFixed(1)}x
      </span>
      {shields > 0 && (
        <>
          <span className="text-white/25">·</span>
          <span className="flex items-center gap-1 font-mono text-sky-200 tabular-nums" title="Shield level & hits required to capture">
            <PicShield size={16} count={shields} />
            {shields}/{MAX_TILE_SHIELDS}
          </span>
        </>
      )}
    </div>
  );
}
