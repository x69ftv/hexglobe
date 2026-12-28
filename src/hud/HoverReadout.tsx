import { useStore } from '../lib/store';
import { factionById } from '../game/factions';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { Hex } from './icons';

export function HoverReadout({ game }: { game: GameController }) {
  const tile = useStore(sessionStore, (s) => s.hoverTile);
  if (tile < 0) return null;
  const owner = factionById(game.adapter.ownerOf(tile));
  const region = game.land.regionNames[game.land.regions[tile]] ?? '';
  return (
    <div className="animate-fade flex items-center gap-2 text-[11px] text-white/55">
      {owner ? <Hex color={owner.color} size={10} /> : <span className="h-2.5 w-2.5 rounded-sm border border-white/25" />}
      <span className="text-white/75">{owner ? owner.name : 'Unclaimed'}</span>
      <span className="text-white/25">·</span>
      <span>{region}</span>
      <span className="text-white/25">·</span>
      <span className="font-mono text-white/35">{game.land.cells[tile]}</span>
    </div>
  );
}
