import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { terrainAt } from '@pokeranch/shared';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useUi } from '../../stores/ui';

interface Placement {
  hasCity: boolean;
  realm: number;
  size: number;
  spacing: number;
  plots: { x: number; y: number }[];
  cities: { x: number; y: number }[];
  realms: { id: number; name: string; tagline: string; color: string; players: number }[];
}

const TERRAIN_COLOR = {
  water: '#2b5d9b',
  sand: '#d9c98b',
  grass: '#5aa05a',
  forest: '#2f6b3d',
  rock: '#7b7f87',
} as const;
const PX = 4; // screen pixels per tile

/** First step of the World: the player picks where their city stands, among the plots that are still free */
export function CityPlacement() {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [realm, setRealm] = useState(0);
  const [pick, setPick] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({
    queryKey: ['world-placement', realm],
    queryFn: () => api.get<Placement>(`/api/world/placement?realm=${realm}`),
    refetchOnMount: 'always',
  });
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = data?.size ?? 160;
  // The terrain is drawn once per kingdom
  const base = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = size * PX;
    const g = c.getContext('2d')!;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        g.fillStyle = TERRAIN_COLOR[terrainAt(x, y, realm)];
        g.fillRect(x * PX, y * PX, PX, PX);
      }
    return c;
  }, [size, realm]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !data || data.hasCity) return;
    const g = el.getContext('2d')!;
    g.clearRect(0, 0, el.width, el.height);
    g.drawImage(base, 0, 0);
    // Cities already there, with the room they take
    for (const c of data.cities) {
      g.fillStyle = 'rgba(15,23,42,.28)';
      g.beginPath();
      g.arc((c.x + 0.5) * PX, (c.y + 0.5) * PX, data.spacing * PX, 0, Math.PI * 2);
      g.fill();
    }
    for (const c of data.cities) {
      g.fillStyle = '#ef4444';
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc((c.x + 0.5) * PX, (c.y + 0.5) * PX, 5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // Free plots
    for (const p of data.plots) {
      g.fillStyle = '#facc15';
      g.strokeStyle = '#1e293b';
      g.lineWidth = 2;
      g.beginPath();
      g.arc((p.x + 0.5) * PX, (p.y + 0.5) * PX, 7, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    if (pick) {
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc((pick.x + 0.5) * PX, (pick.y + 0.5) * PX, 9, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#22c55e';
      g.beginPath();
      g.arc((pick.x + 0.5) * PX, (pick.y + 0.5) * PX, 5, 0, Math.PI * 2);
      g.fill();
    }
  }, [data, base, pick]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!data || data.hasCity) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * size;
    const y = ((e.clientY - r.top) / r.height) * size;
    // The free plot nearest to the click (within a few tiles)
    let best: { x: number; y: number } | null = null;
    let bd = 6;
    for (const p of data.plots) {
      const d = Math.hypot(p.x + 0.5 - x, p.y + 0.5 - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) setPick(best);
    else toast('Emplacement non disponible : trop près d’une autre ville ou d’un site.', 'info');
  };

  const found = async () => {
    if (!pick || busy) return;
    setBusy(true);
    try {
      await api.post('/api/world/city', { realm, ...pick, idempotencyKey: newIdempotencyKey() });
      await qc.invalidateQueries();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Erreur', 'error');
      setPick(null);
      await qc.invalidateQueries({ queryKey: ['world-placement'] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="city-placement">
      <h2>Fonde ta ville</h2>
      <p>
        Choisis un royaume, puis clique sur un point jaune : c’est un emplacement libre. Une ville doit rester
        à{data ? ` ${data.spacing}` : ''} cases au moins des autres (les zones sombres) et des sites de la
        carte.
      </p>
      <div className="cp-realms">
        {data?.realms.map((r) => (
          <button
            key={r.id}
            className={`cp-realm ${r.id === realm ? 'on' : ''}`}
            style={{ borderColor: r.color }}
            onClick={() => {
              setRealm(r.id);
              setPick(null);
            }}
          >
            <b>{r.name}</b>
            <small>
              {r.players} ville{r.players > 1 ? 's' : ''} · {r.tagline}
            </small>
          </button>
        ))}
      </div>
      <canvas
        ref={canvas}
        className="cp-map"
        width={size * PX}
        height={size * PX}
        onClick={onClick}
        aria-label="Carte du royaume"
      />
      <div className="cp-actions">
        <span>
          {pick ? `Emplacement choisi : ${pick.x} · ${pick.y}` : 'Aucun emplacement choisi'}
          {data
            ? ` · ${data.plots.length} emplacement${data.plots.length > 1 ? 's' : ''} libre${data.plots.length > 1 ? 's' : ''} dans ce royaume`
            : ''}
          {data && !data.plots.length ? ' — il est plein, essaie-en un autre.' : ''}
        </span>
        <button className="btn btn-red" disabled={!pick || busy} onClick={() => void found()}>
          {busy ? '…' : 'Fonder ma ville ici'}
        </button>
      </div>
    </section>
  );
}
