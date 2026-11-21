import { useQuery } from '@tanstack/react-query';
import { getSpecies } from '@pokeranch/shared';
import { api } from '../../api/client';
import { PokeSprite, Stars } from './common';
import { PowerTag } from './PowerTag';

export interface WorldProfileData {
  userId: string;
  pseudo: string;
  avatar: string | null;
  title: { text: string } | null;
  mine: boolean;
  ally: boolean;
  guild: { name: string; tag: string } | null;
  cityLevel: number;
  trophies: number;
  killPoints: number;
  shielded: boolean;
  armySlots: number;
  power: number;
  best: { speciesId: number; stars: number; level: number; shiny: boolean }[];
}

const nf = (n: number) => n.toLocaleString('fr-FR');

export const useWorldProfile = (userId: string | null) =>
  useQuery({
    queryKey: ['world-profile', userId],
    queryFn: () => api.get<WorldProfileData>(`/api/world/profile/${userId}`),
    enabled: !!userId,
    staleTime: 30_000,
  });

/** The World profile of a player: city, guild and World power (the strength of their Pokémon, not their level) */
export function WorldProfileBody({ p }: { p: WorldProfileData }) {
  return (
    <div className="wprofile">
      <div className="wprofile-head">
        {p.avatar ? (
          <img className="avatar" src={p.avatar} alt="" />
        ) : (
          <span className="avatar-initial show">{p.pseudo[0]?.toUpperCase()}</span>
        )}
        <div>
          <b>
            {p.pseudo}
            {p.guild && <em className="account-tag"> {p.guild.tag}</em>}
          </b>
          {p.title && <small>{p.title.text}</small>}
        </div>
        {p.mine && <span className="badge">Toi</span>}
        {p.ally && <span className="badge st-Actif">Allié</span>}
      </div>
      <div
        className="wprofile-power"
        title="Somme de la puissance des meilleurs Pokémon que ses armées peuvent contenir. L’espèce et les étoiles comptent bien plus que le niveau."
      >
        <span>Puissance</span>
        <PowerTag value={p.power} />
      </div>
      <div className="wprofile-stats">
        <span>Ville niv. {p.cityLevel}</span>
        <span>{nf(p.trophies)} trophées</span>
        <span>{nf(p.killPoints)} éliminations</span>
        <span>
          {p.armySlots} armée{p.armySlots > 1 ? 's' : ''}
        </span>
        {p.shielded && <span>🛡 protégée</span>}
      </div>
      {p.guild && <small>Guilde : {p.guild.name}</small>}
      <div className="wprofile-best">
        {p.best.map((m, i) => (
          <div key={i} title={`${getSpecies(m.speciesId).name} · niv. ${m.level}`}>
            <PokeSprite id={m.speciesId} shiny={m.shiny} size={44} />
            <Stars n={m.stars} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Floating card shown while the mouse rests on a base of the map */
export function WorldProfileHover({ hover }: { hover: { id: string; x: number; y: number } | null }) {
  const { data } = useWorldProfile(hover?.id ?? null);
  if (!hover || !data) return null;
  const left = Math.min(hover.x + 18, window.innerWidth - 290);
  const top = Math.max(8, Math.min(hover.y - 40, window.innerHeight - 250));
  return (
    <div className="wprofile-pop" style={{ left, top }} role="tooltip">
      <WorldProfileBody p={data} />
    </div>
  );
}
