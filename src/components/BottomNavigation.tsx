import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '../lib/utils';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { NavCreateIcon, NavHomeIcon, NavZandoIcon, NavZikChatIcon, NavZikTokIcon } from './NavIcons';

type NavigationItem = {
  label: string;
  path: string;
  Icon: (props: { active?: boolean; size?: number; className?: string }) => React.ReactElement;
};

const navItems: NavigationItem[] = [
  { label: 'Accueil', path: '/ecosystem', Icon: NavHomeIcon },
  { label: 'ZikTok', path: '/feed', Icon: NavZikTokIcon },
  { label: 'Zando', path: '/market', Icon: NavZandoIcon },
  { label: 'ZikChat', path: '/chat', Icon: NavZikChatIcon }
];

export default function BottomNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useFirebaseAuth();

  const openCreatePage = () => {
    if (!user) {
      navigate('/login', { state: { next: '/create/hub' } });
      return;
    }
    navigate('/create/hub');
  };

  return (
    <nav className="afri-nav absolute inset-x-3 bottom-3 z-40" aria-label="Navigation principale">
      <div className="afri-nav-shell relative grid h-[4.4rem] grid-cols-5 items-center rounded-[1.9rem] px-1">
        {navItems.slice(0, 2).map((item) => (
          <NavigationLink key={item.path} item={item} pathname={location.pathname} />
        ))}

        <div className="relative flex h-full flex-col items-center justify-end pb-[0.6rem]">
          <span className="afri-nav-halo pointer-events-none absolute -top-[1.7rem] left-1/2 h-[4.9rem] w-[4.9rem] -translate-x-1/2 rounded-full" aria-hidden="true" />
          <button type="button" onClick={openCreatePage} className="afri-nav-create absolute -top-[1.25rem] left-1/2 flex h-[3.6rem] w-[3.6rem] -translate-x-1/2 items-center justify-center rounded-[1.3rem] active:scale-95" aria-label="Créer">
            <NavCreateIcon size={26} />
          </button>
          <span className={cn('afri-nav-label afri-nav-create-label', location.pathname.startsWith('/create') && 'is-active')}>Créer</span>
        </div>

        {navItems.slice(2).map((item) => (
          <NavigationLink key={item.path} item={item} pathname={location.pathname} />
        ))}
      </div>
    </nav>
  );
}

function NavigationLink({ item, pathname }: { key?: React.Key; item: NavigationItem; pathname: string }) {
  const isActive = pathname === item.path || (item.path !== '/ecosystem' && pathname.startsWith(`${item.path}/`));
  const { Icon } = item;

  return (
    <Link
      to={item.path}
      aria-label={item.label}
      aria-current={isActive ? 'page' : undefined}
      className="afri-nav-item group flex h-full flex-col items-center justify-center gap-1 active:scale-95"
    >
      <span className="afri-nav-pill flex h-9 w-[3.3rem] items-center justify-center rounded-[1rem]">
        <Icon active={isActive} size={24} />
      </span>
      <span className="afri-nav-label">{item.label}</span>
    </Link>
  );
}
