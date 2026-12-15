/** The start page shown when no repository is open. */

import { Icon, type IconName } from '../../components/Icon';
import { Menu, ToolButton, type MenuItemSpec } from '../../components/controls';
import { useStore } from '../../app/store';
import { t } from '../../i18n/strings';

/** A global action offered by the start page More menu. */
interface WelcomeMoreItem {
  id: string;
  labelKey: string;
  hintKey: string;
  icon: IconName;
  onSelect: () => void;
  separatorBefore?: boolean;
}

export function Welcome({
  onOpenRepository,
  onOpenWslRepository,
  onCloneRepository
}: {
  onOpenRepository: () => void;
  onOpenWslRepository: () => void;
  onCloneRepository: () => void;
}) {
  const translate = useStore((state) => state.t);
  const recent = useStore((state) => state.config.recent_repos);
  const openTab = useStore((state) => state.openTab);
  const build = useStore((state) => state.build);
  const openSettings = useStore((state) => state.openSettings);
  const openAbout = useStore((state) => state.openAbout);
  const togglePalette = useStore((state) => state.togglePalette);
  const isWindows = typeof navigator !== 'undefined' && /Win/i.test(navigator.platform);

  // Repository-scoped items in the toolbar More menu (branches, stash, compare,
  // remotes, reset, force push) need an open repository; the start page offers
  // the global tools that are useful before one is opened.
  const moreEntries: WelcomeMoreItem[] = [
    {
      id: 'credentials',
      labelKey: 'welcome-more-credentials',
      hintKey: 'welcome-more-credentials-hint',
      icon: 'key',
      onSelect: () => openSettings('credentials')
    },
    {
      id: 'git-config',
      labelKey: 'welcome-more-git',
      hintKey: 'welcome-more-git-hint',
      icon: 'settings',
      onSelect: () => openSettings('git')
    },
    {
      id: 'git-lfs',
      labelKey: 'welcome-more-lfs',
      hintKey: 'welcome-more-lfs-hint',
      icon: 'download',
      onSelect: () => openSettings('lfs')
    },
    {
      id: 'palette',
      labelKey: 'welcome-more-palette',
      hintKey: 'welcome-more-palette-hint',
      icon: 'search',
      onSelect: togglePalette,
      separatorBefore: true
    },
    {
      id: 'appearance',
      labelKey: 'welcome-more-appearance',
      hintKey: 'welcome-more-appearance-hint',
      icon: 'type',
      onSelect: () => openSettings('appearance')
    },
    {
      id: 'shortcuts',
      labelKey: 'welcome-more-shortcuts',
      hintKey: 'welcome-more-shortcuts-hint',
      icon: 'settings',
      onSelect: () => openSettings('shortcuts')
    },
    {
      id: 'updates',
      labelKey: 'welcome-more-updates',
      hintKey: 'welcome-more-updates-hint',
      icon: 'refresh-cw',
      onSelect: () => openSettings('updates'),
      separatorBefore: true
    },
    {
      id: 'about',
      labelKey: 'menu-about',
      hintKey: 'welcome-more-about-hint',
      icon: 'file',
      onSelect: openAbout,
      separatorBefore: true
    }
  ];

  const moreItems: MenuItemSpec[] = moreEntries.map((entry) => ({
    id: entry.id,
    label: t(translate, entry.labelKey),
    description: t(translate, entry.hintKey),
    icon: <Icon name={entry.icon} />,
    separatorBefore: entry.separatorBefore,
    onSelect: entry.onSelect
  }));

  return (
    <div className="welcome" data-testid="welcome" data-page="welcome">
      <div className="welcome__card">
        <div className="welcome__brand">
          <img src="/logo.svg" alt="" />
          <div>
            <div className="welcome__title">{build?.name ?? 'Augur Git'}</div>
            <div className="welcome__tagline">{t(translate, 'app-tagline')}</div>
          </div>
        </div>
        <div className="welcome__actions">
          <button
            type="button"
            className="tool-button tool-button--primary"
            data-testid="welcome-open"
            onClick={onOpenRepository}
          >
            {t(translate, 'welcome-open')}
          </button>
          <button
            type="button"
            className="tool-button"
            data-testid="welcome-clone"
            onClick={onCloneRepository}
          >
            {t(translate, 'welcome-clone')}
          </button>
          {isWindows ? (
            <button
              type="button"
              className="tool-button"
              data-testid="welcome-open-wsl"
              onClick={onOpenWslRepository}
            >
              {t(translate, 'welcome-open-wsl')}
            </button>
          ) : null}
          <Menu
            items={moreItems}
            align="end"
            menuClassName="welcome-more-menu"
            triggerLabel={t(translate, 'menu-more')}
            testId="welcome-more-menu"
          >
            <ToolButton
              label={t(translate, 'menu-more')}
              tooltip={t(translate, 'menu-more')}
              icon={<Icon name="menu" />}
              testId="welcome-more"
            />
          </Menu>
        </div>
        <div className="welcome__hint">
          <Icon name="download" size={12} /> {t(translate, 'welcome-drop-hint')}
        </div>
        {recent.length ? (
          <section className="welcome__recent" aria-labelledby="welcome-recent-title">
            <div className="welcome__recent-title" id="welcome-recent-title">
              {t(translate, 'recent-repos')}
            </div>
            <div className="welcome__recent-list">
              {recent.map((repo) => (
                <button
                  key={`${repo.location.kind}:${repo.path}`}
                  type="button"
                  className="welcome__recent-item"
                  data-testid={`recent-${repo.path}`}
                  title={repo.path}
                  onClick={() => {
                    void openTab(repo.path, repo.location);
                  }}
                >
                  <Icon name="git-branch" size={12} />
                  <span className="welcome__recent-path">
                    {repo.location.kind === 'wsl'
                      ? `${repo.location.distro} · ${repo.path}`
                      : repo.path}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
