import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import './workshop.css';

const catalog = [
  {
    id: 'terrain',
    space: 'workshop',
    name: 'Terrain STL',
    short: 'Terrain',
    path: 'M2 19 10 5l4 7 3-5 5 12H2Zm5-9 3 2 2-3m2 3 2 4',
  },
  {
    id: 'laser',
    space: 'workshop',
    name: 'Laser map SVG',
    short: 'Laser',
    path: 'M8 3h8v4l-2 4h-4L8 7Zm0 4h8m-4 4v5m-8 4h16m-8-3v1m-5-4 2 2m8-2-2 2',
  },
  {
    id: 'vegetation',
    space: 'labs',
    name: 'Vegetation Studio',
    short: 'Plants',
    path: 'M12 21v-6c0-7 3-11 10-12 0 7-3 11-10 11m0 4C5 18 2 15 2 9c6 0 10 3 10 9m0-4 5-6m-5 10-5-5',
  },
  {
    id: 'designer',
    space: 'labs',
    name: 'Map Designer',
    short: 'Design',
    path: 'm3 5 6-2 6 2 6-2v10m-18-8v15l6-2 4 1M9 3v15m6-13v5m-2 10 1-4 6-6 3 3-6 6-4 1Z',
  },
  {
    id: 'wood',
    space: 'workshop',
    name: 'Wooden Map 3D Studio',
    short: 'Wood 3D',
    path: 'm2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  },
] as const;

export type Tool = (typeof catalog)[number]['id'];
type Space = 'workshop' | 'labs';
type ToolInfo = Omit<(typeof catalog)[number], 'space'> & { space: Space };
const entries: readonly ToolInfo[] = catalog;
const spaces = {
  workshop: entries.filter((tool) => tool.space === 'workshop'),
  labs: entries.filter((tool) => tool.space === 'labs'),
};
const preference = 'mapscontour-theme';
type Theme = 'light' | 'dark';

function preferredTheme(): Theme {
  try {
    const saved = localStorage.getItem(preference);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* Storage is optional. */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function useWorkshopTheme() {
  const [theme, setTheme] = useState<Theme>(preferredTheme);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', theme === 'dark' ? '#192523' : '#fcfcf8');
  }, [theme]);
  useLayoutEffect(() => {
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = (event: StorageEvent | MediaQueryListEvent) => {
      if ('key' in event && event.key !== null && event.key !== preference) return;
      setTheme(preferredTheme());
    };
    scheme.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    return () => {
      scheme.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(preference, next);
    } catch {
      /* Keep the session preference. */
    }
  }
  return { theme, toggle };
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

type Props = { active: Tool; select: (id: Tool) => void } & ReturnType<typeof useWorkshopTheme>;

export function WorkshopToolbar({ active, select, theme, toggle }: Props) {
  const space = entries.find((tool) => tool.id === active)!.space;
  const inLabs = space === 'labs';
  const tools = spaces[space];
  const previous = useRef<Partial<Record<Space, Tool>>>({});
  useLayoutEffect(() => {
    previous.current[space] = active;
  }, [active, space]);
  const otherSpace = inLabs ? 'workshop' : 'labs';
  const destination = previous.current[otherSpace] ?? spaces[otherSpace][0]?.id;
  function switchSpace() {
    if (!destination) return;
    select(destination);
  }
  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    const i = tools.findIndex((t) => t.id === active);
    const next: Record<string, number> = {
      ArrowLeft: (i + tools.length - 1) % tools.length,
      ArrowRight: (i + 1) % tools.length,
      Home: 0,
      End: tools.length - 1,
    };
    const index = next[e.key];
    if (index === undefined) return;
    e.preventDefault();
    e.currentTarget.querySelectorAll('button')[index].focus();
    if (tools[index].id !== active) select(tools[index].id);
  }
  const action = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <header className="workshop-bar" data-space={space}>
      <a className="workshop-brand" href="/" aria-label="MapsContour home">
        <Icon path="M3 8c5 0 5-5 10-5s5 5 8 5M3 12c5 0 5-5 10-5s5 5 8 5M3 16c5 0 5-5 10-5s5 5 8 5M3 20c5 0 5-5 10-5s5 5 8 5" />
        <span>MapsContour</span>
      </a>
      <div className="tool-space">
        {inLabs && (
          <div className="labs-badge">
            Labs <span>In development</span>
          </div>
        )}
        <div role="tablist" aria-label={inLabs ? 'Labs tools' : 'Workshop tools'} onKeyDown={navigate}>
          {tools.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-label={t.name}
              title={t.name}
              aria-selected={t.id === active}
              tabIndex={t.id === active ? 0 : -1}
              onClick={() => {
                if (t.id !== active) select(t.id);
              }}
            >
              <Icon path={t.path} />
              <span>{t.name}</span>
              <span className="short-name">{t.short}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="workshop-options">
        {destination && (
          <button
            type="button"
            className="space-switch"
            onClick={switchSpace}
            aria-label={inLabs ? 'Back to workshop' : 'Labs'}
            title={inLabs ? 'Back to workshop' : 'Explore tools in development'}
          >
            <Icon
              path={
                inLabs
                  ? 'M20 12H4m7-7-7 7 7 7'
                  : 'M9 3h6m-5 0v7L4 19a1.4 1.4 0 0 0 1.2 2h13.6A1.4 1.4 0 0 0 20 19l-6-9V3M8 14h8'
              }
            />
            {inLabs ? 'Workshop' : 'Labs'}
          </button>
        )}
        <button type="button" aria-label={action} title={action} onClick={toggle}>
          <Icon
            path={
              theme === 'dark'
                ? 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'
                : 'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z'
            }
          />
        </button>
      </div>
    </header>
  );
}
