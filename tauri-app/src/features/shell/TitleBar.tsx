/**
 * The title bar: the in-window menu, tabs, drag region, app name, and controls.
 *
 * The main window draws its own macOS traffic lights inside the tab row.
 */

import { Icon } from '../../components/Icon';
import * as ipc from '../../bridge/ipc';
import { Menu, type MenuItemSpec } from '../../components/controls';
import { activeRepo, useStore } from '../../app/store';
import { dispatchMenuAction } from '../../app/menu';
import { t } from '../../i18n/strings';
import { TabBar } from './TabBar';
import { IS_MACOS, WindowControls } from './WindowControls';
import { handleTitleBarMouseDown } from './titleBarDrag';
import type { WindowMode } from '../../bridge/types';
import { createBranchMenuItems } from '../repository/Toolbar';

export function TitleBar({
  onOpenRepository,
  onOpenWslRepository,
  onCloneRepository,
  onNewTab,
  sidecar = false,
  windowMode,
  onToggleMode
}: {
  onOpenRepository: () => void;
  onOpenWslRepository: () => void;
  onCloneRepository: () => void;
  onNewTab: () => void;
  sidecar?: boolean;
  windowMode: WindowMode;
  onToggleMode: () => void;
}) {
  const translate = useStore((state) => state.t);
  const build = useStore((state) => state.build);
  const recent = useStore((state) => state.config.recent_repos);
  const charDiff = useStore((state) => state.config.view.diff_char_diff);
  const openTab = useStore((state) => state.openTab);
  const openAbout = useStore((state) => state.openAbout);
  const openSettings = useStore((state) => state.openSettings);
  const tabs = useStore((state) => state.tabs);
  const activeTabKey = useStore((state) => state.activeTabKey);
  const selectTab = useStore((state) => state.selectTab);
  const repos = useStore((state) => state.repos);
  const repo = useStore((state) => activeRepo(state));
  const activeTab = tabs.find((tab) => tab.key === activeTabKey) ?? null;

  const tabLabel = (tab: (typeof tabs)[number]) => {
    const path = (tab.repoId === null ? undefined : repos[tab.repoId]?.path) ?? tab.path;
    return path.split(/[\\/]/).filter(Boolean).slice(-1)[0] ?? t(translate, 'tab-new');
  };

  const tabItems: MenuItemSpec[] = tabs.map((tab, index) => {
    const tabRepo = tab.repoId === null ? null : (repos[tab.repoId] ?? null);
    const path = tabRepo?.path ?? tab.path;
    const description = path
      ? tab.location.kind === 'wsl'
        ? `${tab.location.distro ?? 'WSL'} · ${path}`
        : path
      : t(translate, 'tab-new');

    return {
      id: `tab-${index}`,
      label: tabLabel(tab),
      description,
      icon: tabRepo ? (
        <span className={`tab__dot tab__dot--${tabRepo.status}`} />
      ) : (
        <Icon name="file" size={12} />
      ),
      checked: tab.key === activeTabKey,
      onSelect: () => void selectTab(tab.key)
    };
  });

  const activeTabLabel = activeTab ? tabLabel(activeTab) : t(translate, 'status-no-repo-selected');

  const hasRemote = Boolean(repo && repo.refs.remotes.length > 0);
  const networkAvailable = hasRemote && !repo?.busy;

  const recentItems: MenuItemSpec[] = recent.length
    ? recent.map((repo, index) => ({
        id: `recent-${index}`,
        label: repo.location.kind === 'wsl' ? `${repo.location.distro} · ${repo.path}` : repo.path,
        icon: <Icon name="git-branch" />,
        onSelect: () => {
          void openTab(repo.path, repo.location);
        }
      }))
    : [{ id: 'recent-empty', label: t(translate, 'menu-no-recent-repositories'), disabled: true }];

  const fileItems: MenuItemSpec[] = [
    {
      id: 'open-repository',
      label: t(translate, 'menu-open-repository'),
      icon: <Icon name="file" />,
      onSelect: onOpenRepository
    },
    {
      id: 'clone-repository',
      label: t(translate, 'welcome-clone'),
      icon: <Icon name="download" />,
      onSelect: onCloneRepository
    },
    ...(typeof navigator !== 'undefined' && /Win/i.test(navigator.platform)
      ? [
          {
            id: 'open-wsl-repository',
            label: t(translate, 'menu-open-wsl-repository'),
            icon: <Icon name="file" />,
            onSelect: onOpenWslRepository
          } satisfies MenuItemSpec
        ]
      : []),
    {
      id: 'new-tab',
      label: t(translate, 'menu-new-tab'),
      icon: <Icon name="plus" />,
      onSelect: onNewTab
    },
    {
      id: 'recent-repositories',
      label: t(translate, 'menu-recent-repositories'),
      icon: <Icon name="git-branch" />,
      separatorBefore: true,
      children: recentItems
    }
  ];

  const branchItems = createBranchMenuItems(
    repo,
    (key) => t(translate, key),
    (action) => dispatchMenuAction(`menu.branch.${action}`)
  );

  const editItems: MenuItemSpec[] = [
    {
      id: 'fetch',
      label: t(translate, 'toolbar-fetch'),
      icon: <Icon name="download" />,
      disabled: !networkAvailable,
      onSelect: () => dispatchMenuAction('menu.repo.fetch')
    },
    {
      id: 'pull',
      label: t(translate, 'toolbar-pull'),
      icon: <Icon name="download" />,
      disabled: !networkAvailable || Boolean(repo?.hasConflicts),
      onSelect: () => dispatchMenuAction('menu.repo.pull')
    },
    {
      id: 'push',
      label: t(translate, 'toolbar-push'),
      icon: <Icon name="upload" />,
      disabled: !networkAvailable,
      onSelect: () => dispatchMenuAction('menu.repo.push')
    },
    {
      id: 'refresh',
      label: t(translate, 'toolbar-refresh'),
      icon: <Icon name="refresh-cw" />,
      disabled: !repo,
      onSelect: () => dispatchMenuAction('menu.repo.refresh')
    },
    {
      id: 'branch',
      label: t(translate, 'menu-branch'),
      icon: <Icon name="git-branch" />,
      disabled: !repo || repo.busy || repo.status !== 'ready' || repo.statusStale,
      separatorBefore: true,
      children: branchItems
    },
    {
      id: 'settings',
      label: t(translate, 'menu-settings'),
      icon: <Icon name="settings" />,
      separatorBefore: true,
      onSelect: openSettings
    }
  ];

  const viewItems: MenuItemSpec[] = [
    {
      id: 'mode-toggle',
      label: t(
        translate,
        windowMode === 'desktop' ? 'sidecar-switch-mode' : 'sidecar-switch-desktop'
      ),
      icon: <Icon name="panel-right" />,
      onSelect: onToggleMode
    },
    {
      id: 'reload-interface',
      label: t(translate, 'menu-reload-interface'),
      icon: <Icon name="refresh-cw" />,
      separatorBefore: true,
      onSelect: () => dispatchMenuAction('menu.view.reload-interface')
    },
    {
      id: 'diff-font-increase',
      label: t(translate, 'shortcut-diff-font-increase'),
      icon: <Icon name="plus" />,
      separatorBefore: true,
      onSelect: () => dispatchMenuAction('menu.view.diff-font-increase')
    },
    {
      id: 'diff-font-decrease',
      label: t(translate, 'shortcut-diff-font-decrease'),
      icon: <Icon name="minus" />,
      onSelect: () => dispatchMenuAction('menu.view.diff-font-decrease')
    },
    {
      id: 'diff-font-reset',
      label: t(translate, 'shortcut-diff-font-reset'),
      icon: <Icon name="undo" />,
      onSelect: () => dispatchMenuAction('menu.view.diff-font-reset')
    },
    {
      id: 'char-diff-toggle',
      label: t(translate, 'diff-char-diff'),
      icon: <Icon name="type" />,
      checked: charDiff,
      onSelect: () => dispatchMenuAction('menu.view.char-diff-toggle')
    },
    {
      id: 'appearance',
      label: t(translate, 'menu-appearance'),
      icon: <Icon name="settings" />,
      separatorBefore: true,
      onSelect: () => dispatchMenuAction('menu.view.appearance')
    }
  ];

  const helpItems: MenuItemSpec[] = [
    {
      id: 'about',
      label: t(translate, 'menu-about'),
      icon: <Icon name="file" />,
      onSelect: openAbout
    },
    {
      id: 'reset-ui-cache',
      label: t(translate, 'menu-reset-ui-cache'),
      icon: <Icon name="trash-2" />,
      separatorBefore: true,
      onSelect: () => dispatchMenuAction('menu.view.reset-ui-cache')
    }
  ];

  const menuItems: MenuItemSpec[] = [
    { id: 'file', label: t(translate, 'menu-file'), children: fileItems },
    { id: 'edit', label: t(translate, 'menu-edit'), children: editItems },
    { id: 'view', label: t(translate, 'menu-view'), children: viewItems },
    { id: 'help', label: t(translate, 'menu-help'), children: helpItems },
    {
      id: 'quit',
      label: t(translate, 'menu-quit'),
      danger: true,
      separatorBefore: true,
      onSelect: async () => {
        await ipc.flushState();
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().close();
      }
    }
  ];

  return (
    <div
      className={`title-bar${IS_MACOS ? ' title-bar--macos' : ''}${sidecar ? ' title-bar--sidecar' : ''}`}
      data-testid="title-bar"
      onMouseDown={handleTitleBarMouseDown}
    >
      {!IS_MACOS ? (
        <Menu items={menuItems} testId="menu-file">
          <button
            type="button"
            className="tool-button tool-button--compact title-bar__menu-trigger"
            title={t(translate, 'menu-open')}
            aria-label={t(translate, 'menu-open')}
          >
            <Icon name="menu" size={15} />
          </button>
        </Menu>
      ) : null}
      {build?.name && !sidecar ? (
        <button
          type="button"
          className="title-bar__brand"
          title={t(translate, 'menu-about')}
          aria-label={t(translate, 'menu-about')}
          data-testid="title-about"
          onClick={openAbout}
        >
          <span>{build.name}</span>
          <Icon name="git-branch" size={14} />
        </button>
      ) : null}
      {sidecar ? (
        tabs.length > 0 ? (
          <Menu
            items={tabItems}
            menuClassName="sidecar-repository-menu"
            triggerLabel={t(translate, 'sidecar-select-repository')}
            testId="sidecar-repository-menu"
          >
            <span
              className="title-bar__repo-picker"
              title={activeTab?.path ?? t(translate, 'status-no-repo-selected')}
              data-testid="sidecar-repository-select"
              data-active-tab-key={activeTabKey ?? ''}
            >
              {repo ? (
                <span className={`tab__dot tab__dot--${repo.status}`} />
              ) : (
                <Icon name="file" size={13} />
              )}
              <span className="title-bar__repo-picker-label">{activeTabLabel}</span>
              <Icon name="chevron-down" size={12} className="title-bar__repo-picker-caret" />
            </span>
          </Menu>
        ) : (
          <span className="title-bar__repo-picker title-bar__repo-picker--empty">
            <Icon name="file" size={13} />
            <span className="title-bar__repo-picker-label">
              {t(translate, 'status-no-repo-selected')}
            </span>
          </span>
        )
      ) : (
        <TabBar onNewTab={onNewTab} />
      )}
      <div className="title-bar__drag" {...(IS_MACOS ? { 'data-tauri-drag-region': true } : {})} />
      <button
        type="button"
        className="title-bar__settings"
        title={t(translate, 'menu-settings')}
        aria-label={t(translate, 'menu-settings')}
        data-testid="title-settings"
        onClick={() => openSettings()}
      >
        <Icon name="settings" size={14} />
      </button>
      <button
        type="button"
        className="title-bar__settings"
        title={t(
          translate,
          windowMode === 'sidecar' ? 'sidecar-switch-desktop' : 'sidecar-switch-mode'
        )}
        aria-label={t(
          translate,
          windowMode === 'sidecar' ? 'sidecar-switch-desktop' : 'sidecar-switch-mode'
        )}
        data-testid="title-sidecar-toggle"
        onClick={onToggleMode}
      >
        <Icon name="panel-right" size={14} />
      </button>
      {!IS_MACOS ? <WindowControls flushBeforeClose /> : null}
    </div>
  );
}
