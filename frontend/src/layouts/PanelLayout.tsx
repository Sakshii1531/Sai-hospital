import { ChevronDown, ChevronRight, LogOut, Menu } from 'lucide-react';
import { Suspense, useCallback, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Avatar, Spinner } from '@/components/ui';
import { BrandMark, useSiteLogo, useSiteName } from '@/features/settings';
import { useAuth, useLogout } from '@/features/auth';
import { cn } from '@/lib/cn';

import { BackButton } from './BackButton';
import { MenuDrawer } from './MenuDrawer';
import { filterNav, findCurrentItem, OPEN_ADMIN_PAGES, type NavItem } from './navigation';
import { SidebarSearch } from './SidebarSearch';

interface PanelLayoutProps {
  variant: 'patient' | 'admin';
  subtitle: string;
  nav: NavItem[];
  sidebarFooter?: ReactNode;
  /** Counts shown beside nav items, by path (e.g. unread support chats). */
  badges?: Record<string, number>;
  /** Extra controls in the header, before the signed-in user. */
  headerActions?: ReactNode;
  /** Under the user's name in the header (default: their account type). */
  userCaption?: string;
}

/** Consecutive nav items sharing a `section` become one group. */
function groupNav(nav: NavItem[]) {
  const groups: Array<{ section?: string; items: NavItem[] }> = [];
  for (const item of nav) {
    const last = groups.at(-1);
    if (last && last.section === item.section) last.items.push(item);
    else groups.push({ section: item.section, items: [item] });
  }
  return groups;
}

/** The nav item for the current URL, for the header breadcrumb. */
const useCurrentItem = (nav: NavItem[]) => findCurrentItem(nav, useLocation().pathname);

/**
 * Signed-in shell shared by both panels.
 * Desktop: sidebar + header. Phone: compact header + bottom tab bar (the "app" view);
 * the admin panel adds a menu button that opens the whole sidebar menu as a drawer.
 */
export function PanelLayout({
  variant,
  subtitle,
  nav,
  sidebarFooter,
  badges,
  headerActions,
  userCaption,
}: PanelLayoutProps) {
  const { user } = useAuth();
  const logout = useLogout();
  const rootPath = nav[0]?.to;
  const isAdmin = variant === 'admin';
  // Pages outside the sidebar (opened from the header) still get their breadcrumb.
  const current = useCurrentItem(isAdmin ? [...nav, ...OPEN_ADMIN_PAGES] : nav);
  const { pathname } = useLocation();
  const isRoot = pathname === rootPath;
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setSearch('');
  }, []);
  const shown = filterNav(nav, search);
  const activeSection = current?.section;
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() =>
    activeSection ? { [activeSection]: true } : {},
  );
  const [openItems, setOpenItems] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of nav) {
      if (item.children?.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`))) {
        initial[item.to] = true;
      }
    }
    return initial;
  });
  const [prevActiveSection, setPrevActiveSection] = useState(activeSection);
  if (activeSection !== prevActiveSection) {
    setPrevActiveSection(activeSection);
    if (activeSection && !openSections[activeSection]) {
      setOpenSections((prev) => ({ ...prev, [activeSection]: true }));
    }
  }
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setMenuOpen(false);
    for (const item of nav) {
      if (
        item.children?.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`)) &&
        !openItems[item.to]
      ) {
        setOpenItems((prev) => ({ ...prev, [item.to]: true }));
      }
    }
  }
  const toggleSection = (section: string) =>
    setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }));
  const toggleItem = (to: string, open: boolean) => setOpenItems((prev) => ({ ...prev, [to]: !open }));
  const searching = search.trim().length > 0;
  const openFirst = () => {
    if (!shown[0]) return;
    navigate(shown[0].to);
    closeMenu();
  };

  // Shown in the desktop sidebar and, on smaller screens, in the drawer (with larger tap targets).
  const menu = (
    <>
      {isAdmin && (
        <div className="shrink-0 px-3 pt-3">
          <SidebarSearch value={search} onChange={setSearch} onSubmit={openFirst} />
        </div>
      )}
      <nav
        aria-label="Main"
        className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 lg:space-y-5 py-4"
      >
        {shown.length === 0 && (
          <p className="px-2 text-[13px] text-slate-500">No menu item matches “{search.trim()}”.</p>
        )}
        {groupNav(shown).map((group, i) => {
          const collapsible = isAdmin && Boolean(group.section);
          const isOpen = !collapsible || searching || Boolean(group.section && openSections[group.section]);
          const sectionBadges = group.items.reduce((sum, item) => sum + (badges?.[item.to] ?? 0), 0);
          return (
            <div key={group.section ?? i}>
              {group.section &&
                (collapsible ? (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleSection(group.section!)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-2.5 text-left text-[13px] lg:py-1.5 lg:text-[12px] font-semibold tracking-wide transition-colors',
                      group.section === activeSection
                        ? 'text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                    )}
                  >
                    <span className="truncate">{group.section}</span>
                    {!isOpen && sectionBadges > 0 && (
                      <span className="ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white">
                        {sectionBadges > 99 ? '99+' : sectionBadges}
                      </span>
                    )}
                    <ChevronDown
                      className={cn(
                        'size-3.5 shrink-0 text-slate-400 transition-transform',
                        !(!isOpen && sectionBadges > 0) && 'ml-auto',
                        !isOpen && '-rotate-90',
                      )}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <p className="mb-1 px-2 text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                    {group.section}
                  </p>
                ))}
              {isOpen && (
                <ul className={cn('space-y-px', collapsible && 'mt-1 ml-2 border-l border-slate-200 pl-2')}>
                  {group.items.map((item) => {
                    const hasChildren = Boolean(item.children && item.children.length > 0);
                    const childActive = Boolean(
                      item.children?.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`)),
                    );
                    // Open while on one of its pages, until closed (subsections may load after the menu).
                    const childOpen = searching || (openItems[item.to] ?? childActive);
                    return (
                      <li key={item.to}>
                        {hasChildren ? (
                          <button
                            type="button"
                            aria-expanded={childOpen}
                            onClick={() => toggleItem(item.to, childOpen)}
                            className={cn(
                              'relative flex h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm lg:h-8 lg:text-[13px] transition-colors',
                              childActive
                                ? 'font-medium text-slate-900'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                            )}
                          >
                            <item.icon
                              className={cn('size-4', childActive ? 'text-brand-600' : 'text-slate-400')}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                            <ChevronDown
                              className={cn(
                                'ml-auto size-3.5 shrink-0 text-slate-400 transition-transform',
                                !childOpen && '-rotate-90',
                              )}
                              aria-hidden="true"
                            />
                          </button>
                        ) : (
                          <NavLink
                            to={item.to}
                            end={item.to === rootPath}
                            onClick={closeMenu}
                            className={({ isActive }) =>
                              cn(
                                'relative flex h-11 items-center gap-2.5 rounded-md px-2 text-sm lg:h-8 lg:text-[13px] transition-colors',
                                isActive
                                  ? 'bg-slate-100 font-medium text-slate-900 before:absolute before:inset-y-1.5 before:-left-3 before:w-0.5 before:rounded-r before:bg-brand-600'
                                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                              )
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <item.icon
                                  className={cn('size-4', isActive ? 'text-brand-600' : 'text-slate-400')}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{item.label}</span>
                                {(badges?.[item.to] ?? 0) > 0 && (
                                  <span
                                    className="ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-semibold text-white"
                                    aria-label={`${badges![item.to]} waiting`}
                                  >
                                    {badges![item.to]! > 99 ? '99+' : badges![item.to]}
                                  </span>
                                )}
                                {item.comingSoon && (
                                  <span className="ml-auto text-[11px] text-slate-400">Soon</span>
                                )}
                              </>
                            )}
                          </NavLink>
                        )}
                        {hasChildren && childOpen && (
                          <ul className="mt-0.5 ml-4 space-y-px border-l border-slate-200 pl-2">
                            {item.children!.map((child) => (
                              <li key={child.to}>
                                <NavLink
                                  to={child.to}
                                  end={child.to === item.to}
                                  onClick={closeMenu}
                                  className={({ isActive }) =>
                                    cn(
                                      'relative flex h-10 items-center gap-2 rounded-md px-2 text-[13px] lg:h-7 lg:text-[12.5px] transition-colors',
                                      isActive
                                        ? 'bg-slate-100 font-medium text-slate-900 before:absolute before:inset-y-1.5 before:-left-2.5 before:w-0.5 before:rounded-r before:bg-brand-600'
                                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                                    )
                                  }
                                >
                                  {({ isActive }) => (
                                    <>
                                      <child.icon
                                        className={cn(
                                          'size-3.5',
                                          isActive ? 'text-brand-600' : 'text-slate-400',
                                        )}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate">{child.label}</span>
                                      {child.countLabel && badges?.[child.to] !== undefined && (
                                        <span
                                          className={cn(
                                            'ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
                                            badges[child.to]! > 0
                                              ? 'bg-brand-50 text-brand-700'
                                              : 'bg-slate-100 text-slate-500',
                                          )}
                                          aria-label={`${badges[child.to]} ${child.countLabel}`}
                                        >
                                          {badges[child.to]! > 99 ? '99+' : badges[child.to]}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </NavLink>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
      {sidebarFooter && <div className="border-t border-slate-200 p-3">{sidebarFooter}</div>}
    </>
  );

  return (
    <div className="admin-shell min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-14 shrink-0 items-center border-b border-slate-200 px-4">
          <Brand subtitle={subtitle} />
        </div>
        {menu}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-1 lg:hidden">
            {isAdmin && (
              <button
                type="button"
                aria-label="Open menu"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
                className="-ml-2 inline-flex size-10 shrink-0 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 active:bg-slate-200"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>
            )}
            {!isRoot && <BackButton fallback={rootPath ?? '/'} />}
            <Brand subtitle={subtitle} compact={isAdmin} markOnly={isAdmin && !isRoot} />
          </div>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-[13px] lg:flex">
            {!isRoot && <BackButton fallback={rootPath ?? '/'} className="mr-1 size-8" />}
            <span className="text-slate-500">{subtitle}</span>
            {current && (
              <>
                <ChevronRight className="size-3.5 text-slate-300" aria-hidden="true" />
                <span className="truncate font-medium text-slate-900">{current.crumb ?? current.label}</span>
              </>
            )}
          </nav>
          {user && (
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              {headerActions}
              <div className="hidden text-right leading-tight sm:block">
                <p className="text-[13px] font-medium text-slate-900">{user.name}</p>
                <p className="text-xs text-slate-500 capitalize">{userCaption ?? user.role}</p>
              </div>
              <Avatar name={user.name} size="sm" />
              <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
              <button
                type="button"
                title="Sign out"
                aria-label="Sign out"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
                className="inline-flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
              >
                {logout.isPending ? (
                  <Spinner className="size-4" />
                ) : (
                  <LogOut className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </header>

        <main
          className={cn(
            'mx-auto w-full flex-1 px-4 py-5 lg:px-6 lg:py-6',
            isAdmin ? 'max-w-[1440px]' : 'max-w-6xl',
          )}
        >
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {isAdmin && (
        <MenuDrawer open={menuOpen} onClose={closeMenu} header={<Brand subtitle={subtitle} />}>
          {menu}
        </MenuDrawer>
      )}

      <nav
        aria-label="Main (mobile)"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {nav
          .filter((item) => item.mobileLabel)
          .slice(0, 4)
          .map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === rootPath}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium',
                  isActive ? 'text-brand-600' : 'text-slate-500',
                )
              }
            >
              <item.icon className="size-5" aria-hidden="true" />
              {item.mobileLabel}
            </NavLink>
          ))}
      </nav>
    </div>
  );
}

/**
 * For phones, where the header is tight: `compact` drops the subtitle, `markOnly` the name too
 * (beside the menu and back buttons).
 */
function Brand({
  subtitle,
  compact = false,
  markOnly = false,
}: {
  subtitle: string;
  compact?: boolean;
  markOnly?: boolean;
}) {
  const siteName = useSiteName();
  const logo = useSiteLogo();
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark
        className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-[13px] font-semibold text-white"
        logoClassName="h-10 max-w-48 min-w-0 shrink"
      />
      <div className={cn('leading-tight', markOnly && 'hidden sm:block')}>
        {!logo && <p className="text-sm font-semibold text-slate-900">{siteName}</p>}
        <p className={cn('text-[11px] text-slate-500', compact && 'hidden sm:block')}>{subtitle}</p>
      </div>
    </div>
  );
}
