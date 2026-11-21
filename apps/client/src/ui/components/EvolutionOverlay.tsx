import { EvolutionScene } from '../../game/EvolutionScene';
import { PhaserOverlay } from '../../game/PhaserOverlay';
import { useUi } from '../../stores/ui';

export function EvolutionOverlay() {
  const { evolution, setEvolution } = useUi();
  if (!evolution) return null;
  return (
    <div className="overlay">
      <PhaserOverlay scene={EvolutionScene} data={{ ...evolution, onDone: () => setEvolution(null) }} />
    </div>
  );
}
