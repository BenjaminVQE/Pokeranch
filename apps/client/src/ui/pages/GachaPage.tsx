import { useQueryClient } from '@tanstack/react-query';
import { OpeningSkipSelect } from '../components/OpeningSkipSelect';
import {
  BALL_TYPES,
  BALLS,
  GACHA,
  ballsPrice,
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_ORDER,
  type BallType,
} from '@pokeranch/shared';
import { useEffect, useState } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useBallPrices, usePatchPlayer, usePlayer } from '../../api/hooks';
import type { OpenResult, PlayerState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { useUi } from '../../stores/ui';
import { ItemIcon } from '../components/common';

const BALL_BLURB: Record<BallType, string> = {
  poke: 'La Ball classique. Surtout des Pokémon communs.',
  great: 'Meilleures chances de Pokémon rares.',
  ultra: 'Rare garanti, chance d’Épique et de Légendaire !',
  master: 'Épique garanti. La Ball ultime.',
};

function rates(ball: BallType) {
  const w = BALLS[ball].weights;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  return RARITY_ORDER.filter((r) => w[r] > 0).map((r) => ({ r, pct: (w[r] / total) * 100 }));
}

function useCountdown(iso: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function GachaPage() {
  const { data: player } = usePlayer();
  const prices = useBallPrices();
  const patch = usePatchPlayer();
  const qc = useQueryClient();
  const { setOpening, toast } = useUi();
  const [busy, setBusy] = useState(false);
  // Quantity chosen on each Ball card, for both opening and buying
  const [qty, setQty] = useState<Partial<Record<BallType, number>>>({});
  const setQ = (b: BallType, v: number) =>
    setQty((q) => ({
      ...q,
      [b]: Number.isFinite(v)
        ? Math.max(1, Math.min(Math.max(GACHA.maxPerOpen, GACHA.maxPerBuy), Math.round(v)))
        : 1,
    }));
  const countdown = useCountdown(player?.nextDailyAt ?? null);

  if (!player) return <div className="loading">Chargement…</div>;

  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (busy) return;
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };

  const open = (ball: BallType, count: number) =>
    run(async () => {
      const r = await api.post<OpenResult>('/api/gacha/open', {
        ball,
        count,
        idempotencyKey: newIdempotencyKey(),
      });
      patch({
        balls: r.balls,
        pity: { ...player.pity, counter: r.pityCounter },
        totalOpened: player.totalOpened + count,
      });
      setOpening({ ball, pulls: r.pulls });
      void qc.invalidateQueries({ queryKey: ['pve'] });
      void qc.invalidateQueries({ queryKey: ['collection'] });
      void qc.invalidateQueries({ queryKey: ['pokedex'] });
    });

  const buy = (ball: BallType, quantity: number) =>
    run(async () => {
      const r = await api.post<{ pokedollars: number; balls: PlayerState['balls'] }>('/api/shop/buy', {
        ball,
        quantity,
        idempotencyKey: newIdempotencyKey(),
      });
      patch({ pokedollars: r.pokedollars, balls: r.balls });
      sfx.coin(quantity >= GACHA.bulkDiscountFrom ? 5 : 0);
      toast(`+${quantity} ${BALLS[ball].label}`, 'success');
    });

  const daily = () =>
    run(async () => {
      const r = await api.post<{
        pokedollars: number;
        balls: PlayerState['balls'];
        reward: Record<string, never>;
        nextDailyAt: string;
      }>('/api/player/daily', {
        idempotencyKey: newIdempotencyKey(),
      });
      patch({
        pokedollars: r.pokedollars,
        balls: r.balls,
        nextDailyAt: r.nextDailyAt,
      });
      [0, 2, 4, 7].forEach((s, i) => setTimeout(() => sfx.coin(s), i * 120));
      toast(`Récompense quotidienne récupérée !`, 'success');
      void qc.invalidateQueries({ queryKey: ['pve'] });
      void qc.invalidateQueries({ queryKey: ['player'] });
    });

  const pityLeft = player.pity.threshold - player.pity.counter;

  return (
    <div className="page gacha-page">
      <OpeningSkipSelect />
      <section className={`daily-card ${countdown ? '' : 'ready'}`}>
        <ItemIcon slug="amulet-coin" size={48} />
        <div>
          <h3>Cadeau du Professeur</h3>
          <p>{countdown ? `Prochain cadeau dans ${countdown}` : 'Ton cadeau quotidien t’attend !'}</p>
          <small className="daily-gift">
            {player.dailyReward.pokedollars.toLocaleString('fr-FR')} ₽
            {BALL_TYPES.filter((b) => player.dailyReward.balls[b] > 0).map(
              (b) => ` · +${player.dailyReward.balls[b]} ${BALLS[b].label}`,
            )}
          </small>
        </div>
        <button className="btn btn-gold" disabled={!!countdown || busy} onClick={daily}>
          Récupérer
        </button>
      </section>

      <section className="pity">
        <div className="pity-label">
          Épique garanti dans <b>{pityLeft}</b> ouverture{pityLeft > 1 ? 's' : ''}
        </div>
        <div className="pity-bar">
          <div style={{ width: `${(player.pity.counter / player.pity.threshold) * 100}%` }} />
        </div>
      </section>

      <div className="ball-grid">
        {BALL_TYPES.map((b) => {
          const cfg = BALLS[b];
          const owned = player.balls[b];
          const n = Math.max(1, qty[b] ?? 1);
          const unit = prices[b];
          const price = unit ? ballsPrice(unit, n) : 0;
          return (
            <article key={b} className={`ball-card ball-${b}`}>
              <div className="ball-visual">
                <ItemIcon slug={cfg.itemSlug} size={96} />
              </div>
              <h3>{cfg.label}</h3>
              <p className="blurb">{BALL_BLURB[b]}</p>
              <div className="owned">
                × <b>{owned}</b>
              </div>
              <div className="rates">
                {rates(b).map(({ r, pct }) => (
                  <span key={r} style={{ color: RARITY_COLOR[r] }} title={RARITY_LABEL[r]}>
                    {RARITY_LABEL[r]} {pct < 1 ? pct.toFixed(1) : Math.round(pct)}%
                  </span>
                ))}
              </div>
              <div className="qty">
                <button type="button" aria-label="Moins" onClick={() => setQ(b, n - 1)}>
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={Math.max(GACHA.maxPerOpen, GACHA.maxPerBuy)}
                  value={qty[b] ?? 1}
                  aria-label="Quantité"
                  onChange={(e) => setQ(b, Number(e.target.value))}
                />
                <button type="button" aria-label="Plus" onClick={() => setQ(b, n + 1)}>
                  +
                </button>
              </div>
              <div className="qty-chips">
                {[1, 5, 10, 25, 50, 100].map((v) => (
                  <button key={v} type="button" className={n === v ? 'on' : ''} onClick={() => setQ(b, v)}>
                    {v}
                  </button>
                ))}
                <button
                  type="button"
                  className="qty-max"
                  onClick={() => setQ(b, Math.min(GACHA.maxPerOpen, Math.max(1, owned)))}
                >
                  Max
                </button>
              </div>
              <div className="actions">
                <button
                  className="btn btn-red"
                  disabled={busy || owned < n || n > GACHA.maxPerOpen}
                  onClick={() => open(b, n)}
                >
                  <span className="btn-top">Ouvrir</span>
                  <span className="btn-sub">×{n}</span>
                </button>
                {unit !== null && (
                  <button
                    className="btn btn-blue"
                    disabled={busy || player.pokedollars < price || n > GACHA.maxPerBuy}
                    onClick={() => buy(b, n)}
                  >
                    <span className="btn-top">Acheter ×{n}</span>
                    <span className="btn-sub">{price.toLocaleString('fr-FR')} ₽</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {player.shinyCharm && (
        <p className="hint">
          <span className="charm-hint">
            <ItemIcon slug="shiny-charm" size={22} /> Charme Chroma actif : chances de Chromatique ×
            {GACHA.shinyCharmMultiplier} !
          </span>
        </p>
      )}
    </div>
  );
}
