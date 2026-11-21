import { create } from 'zustand';

export interface ConfirmRequest {
  message: string;
  title?: string;
  /** Label of the confirm button (default « Confirmer ») */
  confirmLabel?: string;
  /** A destructive action: the confirm button is red */
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

interface ConfirmState {
  request: ConfirmRequest | null;
}

export const useConfirm = create<ConfirmState>(() => ({ request: null }));

/**
 * The game's own confirmation window (replaces the browser's confirm()): resolves to true when the player confirms.
 * A request opened while another is showing cancels the first.
 */
export function confirmDialog(
  message: string,
  opts: Omit<ConfirmRequest, 'message' | 'resolve'> = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirm.getState().request?.resolve(false);
    useConfirm.setState({ request: { message, ...opts, resolve } });
  });
}
