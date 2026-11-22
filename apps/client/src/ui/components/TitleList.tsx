import { TIER_LABEL, type AchievementTier } from '@pokeranch/shared';
import type { AchievementsResponse } from '../../api/types';
import { Accordion } from './Accordion';
import { TitleBanner } from './TitleBanner';

const TIERS: AchievementTier[] = ['legendary', 'gold', 'silver', 'bronze'];

/**
 * Clean list of the titles the player owns, grouped by rarity. A click equips one
 * (the locked ones are shown in the achievements list below).
 */
export function TitleList({
  data,
  onEquip,
}: {
  data: AchievementsResponse;
  onEquip: (id: string | null) => void;
}) {
  const titled = data.achievements.filter((a) => a.title && a.unlockedAt);
  return (
    <div className="title-list">
      <div className="title-list-head">
        <p className="hint">Le titre équipé s’affiche sur ton profil, dans le chat et les classements.</p>
        <button
          className={`title-none ${data.equipped.title === null ? 'active' : ''}`}
          onClick={() => onEquip(null)}
        >
          {data.equipped.title === null ? '✔ ' : ''}Aucun titre
        </button>
      </div>
      {!titled.length && (
        <p className="muted">Tu n’as encore aucun titre. Débloque des succès pour en obtenir !</p>
      )}

      {TIERS.map((tier) => {
        const items = titled.filter((a) => a.tier === tier);
        if (!items.length) return null;
        return (
          <Accordion
            key={tier}
            id={`titles.${tier}`}
            className={`title-section tier-${tier}`}
            title={TIER_LABEL[tier]}
            count={items.length}
            defaultOpen={tier === 'legendary' || items.some((a) => a.id === data.equipped.title)}
          >
            <div className="title-grid">
              {items.map((a) => {
                const equipped = data.equipped.title === a.id;
                return (
                  <button
                    key={a.id}
                    className={`title-cell ${equipped ? 'active' : ''} `}
                    onClick={() => onEquip(a.id)}
                    title={equipped ? 'Titre équipé' : 'Équiper ce titre'}
                  >
                    <span className="tc-stage">
                      <TitleBanner
                        size="sm"
                        title={{
                          text: a.title!,
                          tier: a.tier,
                          ornament: a.ornament ?? null,
                          elite: a.elite,
                          ball: a.ball ?? null,
                        }}
                      />
                    </span>
                    <span className="tc-meta">
                      <b>{a.name}</b>
                      <small>{equipped ? '✔ Équipé' : 'Cliquer pour équiper'}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </Accordion>
        );
      })}
    </div>
  );
}
