import { useEffect } from 'react';
import { useConfirm } from '../../stores/confirm';

/** Shows the pending confirmation (see confirmDialog) */
export function ConfirmHost() {
  const request = useConfirm((s) => s.request);
  const answer = (ok: boolean) => {
    if (!request) return;
    useConfirm.setState({ request: null });
    request.resolve(ok);
  };
  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') answer(false);
      else if (e.key === 'Enter') answer(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);
  if (!request) return null;
  return (
    <div className="modal-backdrop confirm-backdrop" onClick={() => answer(false)}>
      <div
        className="modal confirm-box"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{request.title ?? 'Confirmer'}</h2>
        <p>{request.message}</p>
        <div className="confirm-actions">
          <button
            className={`btn ${request.danger ? 'btn-red' : 'btn-gold'}`}
            autoFocus
            onClick={() => answer(true)}
          >
            {request.confirmLabel ?? 'Confirmer'}
          </button>
          <button className="btn btn-ghost" onClick={() => answer(false)}>
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
}
