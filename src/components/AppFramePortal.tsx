import { ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const APP_FRAME_ID = 'afrizia-app-frame';

/**
 * Affiche une fenêtre (panneau, feuille) dans le cadre fixe de l'écran plutôt que dans la page qui défile :
 * le panneau reste visible quelle que soit la position de défilement.
 */
export default function AppFramePortal({ children }: { children: ReactNode }) {
  const target = typeof document !== 'undefined' ? document.getElementById(APP_FRAME_ID) : null;
  return target ? createPortal(children, target) : <>{children}</>;
}
