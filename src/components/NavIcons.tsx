// Icônes de la barre de navigation principale AfriZia.
// Même grille (24 × 24), même trait (1.9, bouts arrondis) ; l'état actif ajoute un remplissage doux (duotone).

type NavIconProps = { active?: boolean; size?: number; className?: string };

const base = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true
});

const softFill = (_active?: boolean) => ({});

export function NavHomeIcon({ active, size = 24, className }: NavIconProps) {
  return (
    <svg {...base(size, className)}>
      <path {...softFill(active)} d="M3.8 10.3 12 3.8l8.2 6.5v8.6a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" />
      <path d="M10.1 20.6v-4.3h3.8v4.3" />
    </svg>
  );
}

export function NavZikTokIcon({ active, size = 24, className }: NavIconProps) {
  return (
    <svg {...base(size, className)}>
      <circle {...softFill(active)} cx="12" cy="12" r="8.6" />
      <path d="M10.3 8.9v6.2l5-3.1z" />
    </svg>
  );
}

export function NavZandoIcon({ active, size = 24, className }: NavIconProps) {
  return (
    <svg {...base(size, className)}>
      <path {...softFill(active)} d="M5.3 8h13.4l-.9 11.3a1.8 1.8 0 0 1-1.8 1.6H8a1.8 1.8 0 0 1-1.8-1.6z" />
      <path d="M9 10.6V6.9a3 3 0 0 1 6 0v3.7" />
    </svg>
  );
}

export function NavZikChatIcon({ active, size = 24, className }: NavIconProps) {
  return (
    <svg {...base(size, className)}>
      <path {...softFill(active)} d="M5.4 4.8h13.2a2 2 0 0 1 2 2v8.4a2 2 0 0 1-2 2h-8.3l-3.9 3.1v-3.1h-1a2 2 0 0 1-2-2V6.8a2 2 0 0 1 2-2z" />
      <circle cx="8.7" cy="11" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="12" cy="11" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="15.3" cy="11" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function NavCreateIcon({ size = 22, className }: NavIconProps) {
  return (
    <svg {...base(size, className)} strokeWidth={2.5}>
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}
