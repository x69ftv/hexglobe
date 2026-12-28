import { MAX_TILE_SHIELDS } from '../game/abilities';
import { factionById } from '../game/factions';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconGem, IconShield } from './icons';

export function HoverReadout({ game }: { game: GameController }) {
  const tile = useStore(sessionStore, (s) => s.hoverTile);
  const zoomDist = useStore(sessionStore, (s) => s.zoomDist);
  if (tile < 0) return null;
  const owner = factionById(game.adapter.ownerOf(tile));
  const country = game.land.countries[game.land.countryIndices[tile]];
  const province = game.land.provinces[game.land.provinceIndices[tile]];
  const shields = game.adapter.shieldOfTile(tile);
  const landValue = game.adapter.landValueOfTile(tile);
  const showProvince = province && province.name !== country?.name && zoomDist < 3.6;

  return (
    <div className="glass animate-fade flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] text-white/65">
      <CountryFlag code={owner?.code ?? country?.code} size="xs" />
      <span className="font-semibold text-white/90">{country?.name ?? 'Land'}</span>
      {showProvince && (
        <>
          <span className="text-white/25">·</span>
          <span className="text-sky-200/85">{province.name}</span>
        </>
      )}
      <span className="text-white/25">·</span>
      <span className={owner ? 'text-white/80' : 'text-white/45'}>
        {owner ? owner.name : 'Unclaimed'}
      </span>
      <span className="text-white/25">·</span>
      <span className="flex items-center gap-1 font-mono text-amber-200/90 tabular-nums" title="Land Value multiplier">
        <IconGem size={11} className="text-amber-300" />
        {landValue.toFixed(1)}x
      </span>
      {shields > 0 && (
        <>
          <span className="text-white/25">·</span>
          <span className="flex items-center gap-1 font-mono text-sky-200 tabular-nums" title="Shield layers and clicks required to capture">
            <IconShield size={11} className="text-sky-300" />
            {shields}/{MAX_TILE_SHIELDS} ({shields + 1} clicks)
          </span>
        </>
      )}
    </div>
  );
}
