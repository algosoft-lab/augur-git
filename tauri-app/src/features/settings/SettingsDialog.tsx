/**
 * The settings modal.
 *
 * An in-window modal of the main window rather than a separate OS window: the
 * backend opens no second document, and the modal shares the main window's
 * store. The sections cover everything the non-AI build exposes: language,
 * nightly updates, credential storage, the global Git configuration, Git LFS,
 * themes and fonts, the default diff and history behavior, and shortcut
 * overrides. Every change is written through the backend immediately so it
 * survives a crash, and the native menu is rebuilt by the backend when the
 * language changes.
 */

import { openUrl } from '@tauri-apps/plugin-opener';
import { useEffect, useRef, useState } from 'react';

import { CliSettings } from './CliSettings';
import { CredentialsSettings } from './CredentialsSettings';
import { GitConfigSettings } from './GitConfigSettings';
import type { SettingsSection } from './sections';
import { UpdatesSettings } from './UpdatesSettings';

import { Icon } from '../../components/Icon';
import { Checkbox, Select, Slider, TextInput } from '../../components/controls';
import * as ipc from '../../bridge/ipc';
import type {
  DiffLayoutPreference,
  GraphHistoryPreference,
  LanguagePreference
} from '../../bridge/types';
import { useStore } from '../../app/store';
import { findShortcutConflict, hasOpenPopup, SHORTCUT_COMMANDS } from '../../app/keyboard';
import { t, ta } from '../../i18n/strings';
import { fuzzyScore } from '../../utils/fuzzy';
import { THEME_GROUPS } from '../../styles/theme-catalog';
import {
  searchSettings,
  SETTINGS_SEARCH_ENTRIES,
  type SettingsSearchResult
} from './settingsIndex';

type Section = SettingsSection;

const SECTIONS: { id: Section; key: string }[] = [
  { id: 'general', key: 'settings-general' },
  { id: 'updates', key: 'settings-updates' },
  { id: 'git', key: 'settings-git' },
  { id: 'credentials', key: 'settings-credentials' },
  { id: 'lfs', key: 'settings-lfs' },
  { id: 'appearance', key: 'settings-appearance' },
  { id: 'layout', key: 'settings-layout' },
  { id: 'shortcuts', key: 'settings-shortcuts' }
];

const LANGUAGES: { value: LanguagePreference; key: string }[] = [
  { value: 'system', key: 'language-system' },
  { value: 'zh-CN', key: 'language-chinese' },
  { value: 'en-US', key: 'language-english' }
];

const DIFF_LAYOUTS: { value: DiffLayoutPreference; key: string }[] = [
  { value: 'side-by-side', key: 'diff-layout-side-by-side' },
  { value: 'inline', key: 'diff-layout-inline' }
];

const HISTORIES: { value: GraphHistoryPreference; key: string }[] = [
  { value: 'all-branches', key: 'graph-history-all' },
  { value: 'current-branch', key: 'graph-history-current' }
];

function focusThemeSelector(): void {
  document.querySelector<HTMLButtonElement>('[data-testid="settings-theme"]')?.focus();
}

export function SettingsDialog() {
  const translate = useStore((state) => state.t);
  const open = useStore((state) => state.settingsOpen);
  const section = useStore((state) => state.settingsSection);
  const request = useStore((state) => state.settingsRequest);
  const closeSettings = useStore((state) => state.closeSettings);
  const setSection = useStore((state) => state.setSettingsSection);
  const [fonts, setFonts] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearchResult, setActiveSearchResult] = useState(0);
  const [navigationTarget, setNavigationTarget] = useState<{
    section: Section;
    targetTestId: string;
  } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<Element | null>(null);
  const focusThemeAfterNavigation = useRef(false);
  const searchResults = searchSettings(SETTINGS_SEARCH_ENTRIES, translate, searchQuery);

  const selectSearchResult = (result: SettingsSearchResult) => {
    setNavigationTarget({ section: result.section, targetTestId: result.targetTestId });
    setSection(result.section);
  };

  // A request for the appearance page (the gear, the menu, the palette) puts
  // the caret on the theme selector. The counter makes a request for the page
  // already showing count as well; browsing to the page from the nav does not.
  useEffect(() => {
    if (open && section === 'appearance') {
      focusThemeAfterNavigation.current = true;
    }
    // The page is deliberately not a dependency: a nav click changes the page
    // without asking for it, and must not move the caret.
  }, [open, request]);

  useEffect(() => {
    if (open && section === 'appearance' && focusThemeAfterNavigation.current) {
      focusThemeAfterNavigation.current = false;
      focusThemeSelector();
    }
  }, [open, section]);

  // A closed modal is unmounted from view, not discarded: without this, a
  // search or a jump target from the last visit would still be armed.
  useEffect(() => {
    if (!open) {
      return;
    }
    setSearchQuery('');
    setActiveSearchResult(0);
    setNavigationTarget(null);
  }, [open]);

  useEffect(() => {
    if (!navigationTarget || section !== navigationTarget.section) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const sectionRoot = document.querySelector<HTMLElement>(
        `[data-testid="settings-${navigationTarget.section}"]`
      );
      const target =
        document.querySelector<HTMLElement>(`[data-testid="${navigationTarget.targetTestId}"]`) ??
        sectionRoot?.querySelector<HTMLElement>('.settings__heading');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.remove('is-flash');
        void target.offsetWidth;
        target.classList.add('is-flash');
        window.setTimeout(() => target.classList.remove('is-flash'), 1500);
      }
      setNavigationTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [navigationTarget, section]);

  useEffect(() => {
    if (!open) {
      return;
    }
    restoreFocus.current = document.activeElement;
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      const previous = restoreFocus.current;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // An open dropdown keeps Escape for itself, and a field that binds
        // Escape stops the event before it reaches this listener, so the
        // search field still clears instead of dismissing the modal. A form
        // opened from a section (the credential editor) is its own modal, and
        // dismissing it is not this handler's business.
        if (hasOpenPopup() || dialogRef.current?.querySelector('[role="dialog"]')) {
          return;
        }
        event.preventDefault();
        closeSettings();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) {
        return;
      }
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, closeSettings]);

  useEffect(() => {
    if (!open) {
      return;
    }
    void ipc
      .listFontFamilies()
      .then(setFonts)
      .catch(() => setFonts([]));
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="settings-overlay"
      data-testid="settings-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeSettings();
      }}
    >
      <div
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        data-testid="settings-dialog"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="settings-dialog__header">
          <span className="settings__title" id="settings-dialog-title" data-testid="settings-title">
            {t(translate, 'settings-title')}
          </span>
          <button
            type="button"
            className="settings-dialog__close"
            aria-label={t(translate, 'settings-close')}
            title={t(translate, 'settings-close')}
            data-testid="settings-close"
            onClick={closeSettings}
          >
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="settings">
          <nav className="settings__nav">
            {SECTIONS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`settings__nav-item${section === entry.id ? ' is-active' : ''}`}
                data-testid={`settings-nav-${entry.id}`}
                onClick={() => setSection(entry.id)}
              >
                {t(translate, entry.key)}
              </button>
            ))}
          </nav>
          <div className="settings__content" data-testid={`settings-${section}`}>
            <SettingsSearch
              query={searchQuery}
              results={searchResults}
              activeResult={activeSearchResult}
              onQueryChange={(query) => {
                setSearchQuery(query);
                setActiveSearchResult(0);
              }}
              onActiveResultChange={setActiveSearchResult}
              onSelect={selectSearchResult}
            />
            {section === 'general' ? <GeneralSection /> : null}
            {section === 'updates' ? <UpdatesSettings /> : null}
            {section === 'git' ? <GitConfigSettings /> : null}
            {section === 'credentials' ? <CredentialsSettings /> : null}
            {section === 'lfs' ? <LfsSettingsSection /> : null}
            {section === 'appearance' ? <AppearanceSection fonts={fonts} /> : null}
            {section === 'layout' ? <LayoutSection /> : null}
            {section === 'shortcuts' ? <ShortcutsSection /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function LfsSettingsSection() {
  const translate = useStore((state) => state.t);
  const automatic = useStore((state) => state.config.lfs_auto_download);
  const onOpen = useStore((state) => state.config.lfs_download_on_open);
  const setPreferences = useStore((state) => state.setLfsDownloadPreferences);
  const [environment, setEnvironment] = useState<Awaited<ReturnType<typeof ipc.lfsEnvironment>> | null>(null);
  const [checking, setChecking] = useState(false);

  const checkEnvironment = () => {
    setChecking(true);
    void ipc.lfsEnvironment().then(setEnvironment).catch((error: unknown) => {
      setEnvironment({ installed: false, version: null, path: null, detail: String(error) });
    }).finally(() => setChecking(false));
  };

  useEffect(checkEnvironment, []);

  return (
    <>
      <div className="settings__heading">{t(translate, 'settings-lfs')}</div>
      <p className="settings__description">{t(translate, 'lfs-settings-description')}</p>
      <div className="settings__field settings__search-target" data-testid="settings-field-lfs-environment">
        <span className="settings__label">{t(translate, 'lfs-environment-title')}</span>
        <div className="settings__hint">
          {environment === null
            ? t(translate, 'lfs-environment-checking')
            : environment.installed
              ? `${environment.version ?? ''}${environment.path ? ` · ${environment.path}` : ''}`
              : t(translate, 'lfs-environment-missing')}
        </div>
        {environment?.detail ? <div className="settings__hint">{environment.detail}</div> : null}
        <div className="settings__row">
          <button type="button" className="tool-button" disabled={checking} onClick={checkEnvironment}>
            {t(translate, 'lfs-environment-recheck')}
          </button>
          {!environment?.installed ? (
            <button
              type="button"
              className="tool-button"
              onClick={() => void openUrl('https://git-lfs.com').catch(() => undefined)}
            >
              {t(translate, 'lfs-install-guide')}
            </button>
          ) : null}
        </div>
      </div>
      <div className="settings__field settings__search-target" data-testid="settings-field-lfs-auto">
        <span className="settings__label">{t(translate, 'lfs-auto-download-title')}</span>
        <Checkbox
          checked={automatic}
          label={t(translate, 'lfs-auto-download-description')}
          testId="settings-lfs-auto-download"
          onChange={(value) => void setPreferences(value, onOpen)}
        />
      </div>
      <div className="settings__field settings__search-target" data-testid="settings-field-lfs-open">
        <span className="settings__label">{t(translate, 'lfs-download-open-title')}</span>
        <Checkbox
          checked={onOpen}
          label={t(translate, 'lfs-download-open-description')}
          testId="settings-lfs-download-on-open"
          onChange={(value) => void setPreferences(automatic, value)}
        />
      </div>
    </>
  );
}

function SettingsSearch({
  query,
  results,
  activeResult,
  onQueryChange,
  onActiveResultChange,
  onSelect
}: {
  query: string;
  results: SettingsSearchResult[];
  activeResult: number;
  onQueryChange: (query: string) => void;
  onActiveResultChange: (index: number) => void;
  onSelect: (result: SettingsSearchResult) => void;
}) {
  const translate = useStore((state) => state.t);

  const moveActiveResult = (direction: 'up' | 'down') => {
    if (results.length === 0) {
      return;
    }
    onActiveResultChange(
      (activeResult + (direction === 'down' ? 1 : -1) + results.length) % results.length
    );
  };

  const selectActiveResult = () => {
    const result = results[activeResult] ?? results[0];
    if (result) {
      onSelect(result);
    }
  };

  return (
    <div className="settings__search">
      <div className="settings__search-label">
        <TextInput
          id="settings-search"
          value={query}
          placeholder={t(translate, 'settings-search-placeholder')}
          ariaLabel={t(translate, 'settings-search-placeholder')}
          testId="settings-search"
          cleanable
          onChange={onQueryChange}
          onArrow={moveActiveResult}
          onSubmit={selectActiveResult}
          onEscape={() => onQueryChange('')}
        />
      </div>
      {query.trim() ? (
        <div className="settings__search-results" role="listbox">
          {results.length > 0 ? (
            results.map((result, index) => (
              <button
                key={result.targetTestId}
                id={`settings-search-result-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeResult}
                data-testid={`settings-search-result-${result.targetTestId}`}
                className={`settings__search-result${index === activeResult ? ' is-active' : ''}`}
                onMouseEnter={() => onActiveResultChange(index)}
                onClick={() => onSelect(result)}
              >
                <span>{result.label}</span>
                <span className="settings__search-section">{result.sectionLabel}</span>
              </button>
            ))
          ) : (
            <div className="settings__search-empty" aria-live="polite">
              {t(translate, 'settings-search-no-results')}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function GeneralSection() {
  const translate = useStore((state) => state.t);
  const language = useStore((state) => state.config.language);
  const autoRefresh = useStore((state) => state.config.view.auto_refresh);
  const setLanguage = useStore((state) => state.setLanguage);
  const setView = useStore((state) => state.setView);

  return (
    <>
      <div className="settings__heading">{t(translate, 'settings-general')}</div>
      <p className="settings__description">{t(translate, 'settings-description')}</p>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-language"
      >
        <span className="settings__label">{t(translate, 'language-title')}</span>
        <Select
          value={language}
          testId="settings-language"
          options={LANGUAGES.map((entry) => ({
            value: entry.value,
            label: t(translate, entry.key)
          }))}
          onChange={(value) => void setLanguage(value)}
        />
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-auto-refresh"
      >
        <span className="settings__label">{t(translate, 'auto-refresh-title')}</span>
        <Select
          value={autoRefresh}
          testId="settings-auto-refresh"
          options={[
            { value: true, label: t(translate, 'setting-enabled') },
            { value: false, label: t(translate, 'setting-disabled') }
          ]}
          onChange={(value) => void setView({ auto_refresh: value })}
        />
      </div>
      <CliSettings />
      <StoreLocation />
    </>
  );
}

function StoreLocation() {
  const translate = useStore((state) => state.t);
  const paths = useStore((state) => state.storePaths);
  if (paths.length === 0) {
    return null;
  }
  return (
    <div
      className="settings__field settings__search-target"
      data-testid="settings-field-store-location"
    >
      <span className="settings__label">{t(translate, 'settings-store-location')}</span>
      {paths.map((path) => (
        <div key={path} className="settings__hint mono">
          {path}
        </div>
      ))}
    </div>
  );
}

function AppearanceSection({ fonts }: { fonts: string[] }) {
  const translate = useStore((state) => state.t);
  const theme = useStore((state) => state.config.theme);
  const typography = useStore((state) => state.config.typography);
  const setTheme = useStore((state) => state.setTheme);
  const setTypography = useStore((state) => state.setTypography);

  const fontOptions = [
    { value: '', label: t(translate, 'font-system-default') },
    ...[typography.ui_font_family, typography.mono_font_family]
      .filter(
        (family): family is string =>
          family !== null && family.length > 0 && !fonts.includes(family)
      )
      .map((family) => ({ value: family, label: family })),
    ...fonts.map((family) => ({ value: family, label: family }))
  ];

  return (
    <>
      <div className="settings__heading">{t(translate, 'settings-appearance')}</div>
      <div className="settings__field settings__search-target" data-testid="settings-field-theme">
        <span className="settings__label">{t(translate, 'theme-title')}</span>
        <Select
          value={theme}
          testId="settings-theme"
          searchable
          searchPlaceholder={t(translate, 'theme-search-placeholder')}
          options={THEME_GROUPS.flatMap((group) =>
            group.themes.map((entry) => ({
              value: entry.value,
              label: entry.labelKey ? t(translate, entry.labelKey) : entry.name,
              group: group.name
            }))
          )}
          onChange={(value) => void setTheme(value)}
        />
      </div>
      <div className="settings__field settings__search-target" data-testid="settings-field-ui-font">
        <span className="settings__label">{t(translate, 'ui-font-title')}</span>
        <Select
          searchable
          allowCustomValue
          searchPlaceholder={t(translate, 'font-search-placeholder')}
          value={typography.ui_font_family ?? ''}
          testId="settings-ui-font"
          options={fontOptions}
          onChange={(value) => void setTypography({ ui_font_family: value || null })}
        />
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-mono-font"
      >
        <span className="settings__label">{t(translate, 'mono-font-title')}</span>
        <Select
          searchable
          allowCustomValue
          searchPlaceholder={t(translate, 'font-search-placeholder')}
          value={typography.mono_font_family ?? ''}
          testId="settings-mono-font"
          options={fontOptions}
          onChange={(value) => void setTypography({ mono_font_family: value || null })}
        />
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-ui-font-size"
      >
        <span className="settings__label">{t(translate, 'ui-font-size-title')}</span>
        <div className="settings__row">
          <Slider
            value={typography.ui_font_size}
            min={12}
            max={20}
            testId="settings-ui-font-size"
            onChange={(value) => void setTypography({ ui_font_size: value })}
          />
          <span className="settings__value">{typography.ui_font_size} px</span>
        </div>
        <div className="settings__hint">{t(translate, 'ui-font-size-description')}</div>
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-diff-font-size"
      >
        <span className="settings__label">{t(translate, 'diff-font-size-title')}</span>
        <div className="settings__row">
          <Slider
            value={typography.diff_font_size}
            min={12}
            max={20}
            testId="settings-diff-font-size"
            onChange={(value) => void setTypography({ diff_font_size: value })}
          />
          <span className="settings__value">{typography.diff_font_size} px</span>
        </div>
        <div className="settings__hint">{t(translate, 'diff-font-size-description')}</div>
      </div>
    </>
  );
}

function LayoutSection() {
  const translate = useStore((state) => state.t);
  const diffLayout = useStore((state) => state.config.view.diff_layout);
  const charDiff = useStore((state) => state.config.view.diff_char_diff);
  const history = useStore((state) => state.config.view.graph_history);
  const commitAction = useStore((state) => state.config.view.commit_action);
  const pullAction = useStore((state) => state.config.view.pull_action);
  const setDiffLayout = useStore((state) => state.setDiffLayout);
  const setView = useStore((state) => state.setView);

  return (
    <>
      <div className="settings__heading">{t(translate, 'settings-layout')}</div>
      <p className="settings__description">{t(translate, 'layout-persistence-description')}</p>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-diff-layout"
      >
        <span className="settings__label">{t(translate, 'diff-layout-title')}</span>
        <Select
          value={diffLayout}
          testId="settings-diff-layout"
          options={DIFF_LAYOUTS.map((entry) => ({
            value: entry.value,
            label: t(translate, entry.key)
          }))}
          onChange={(value) => void setDiffLayout(value)}
        />
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-char-diff"
      >
        <span className="settings__label">{t(translate, 'char-diff-title')}</span>
        <Select
          value={charDiff}
          testId="settings-char-diff"
          options={[
            { value: true, label: t(translate, 'setting-enabled') },
            { value: false, label: t(translate, 'setting-disabled') }
          ]}
          onChange={(value) => void setView({ diff_char_diff: value })}
        />
        <div className="settings__hint">{t(translate, 'char-diff-description')}</div>
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-graph-history"
      >
        <span className="settings__label">{t(translate, 'graph-history-title')}</span>
        <Select
          value={history}
          testId="settings-graph-history"
          options={HISTORIES.map((entry) => ({
            value: entry.value,
            label: t(translate, entry.key)
          }))}
          onChange={(value) => void setView({ graph_history: value })}
        />
        <div className="settings__hint">{t(translate, 'graph-history-description')}</div>
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-commit-action"
      >
        <span className="settings__label">{t(translate, 'commit-title')}</span>
        <Select
          value={commitAction}
          testId="settings-commit-action"
          options={[
            { value: 'commit' as const, label: t(translate, 'commit-action-commit') },
            { value: 'amend' as const, label: t(translate, 'commit-action-amend') }
          ]}
          onChange={(value) => void setView({ commit_action: value })}
        />
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-pull-action"
      >
        <span className="settings__label">{t(translate, 'pull-action-title')}</span>
        <Select
          value={pullAction}
          testId="settings-pull-action"
          options={[
            { value: 'merge' as const, label: t(translate, 'pull-action-merge') },
            { value: 'rebase' as const, label: t(translate, 'pull-action-rebase') }
          ]}
          onChange={(value) => void setView({ pull_action: value })}
        />
        <div className="settings__hint">{t(translate, 'pull-action-description')}</div>
      </div>
    </>
  );
}

function ShortcutsSection() {
  const translate = useStore((state) => state.t);
  const shortcuts = useStore((state) => state.shortcuts);
  const setShortcut = useStore((state) => state.setShortcut);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');

  const defaultKeys = (command: string) => {
    const resolved = shortcuts.defaults.find((entry) => entry.command === command);
    return resolved?.keys.join(', ') ?? '';
  };

  const currentKeys = (command: string) =>
    shortcuts.resolved.find((entry) => entry.command === command)?.keys.join(', ') ?? '';

  const commit = async (command: string) => {
    const value = draft[command];
    if (value === undefined) {
      return;
    }
    try {
      const keys = await ipc.validateShortcut(value);
      const proposed = shortcuts.resolved.some((entry) => entry.command === command)
        ? shortcuts.resolved.map((entry) =>
            entry.command === command ? { ...entry, keys } : entry
          )
        : [...shortcuts.resolved, { command, keys }];
      if (findShortcutConflict(proposed)) {
        setErrors((current) => ({ ...current, [command]: t(translate, 'shortcut-conflict') }));
        return;
      }
      setErrors((current) => ({ ...current, [command]: '' }));
      await setShortcut(command, keys);
      setDraft((current) => {
        const next = { ...current };
        delete next[command];
        return next;
      });
    } catch (failure) {
      const failureInfo = ipc.describeError(failure);
      const messageKey =
        failureInfo.key === 'err-shortcut-conflict'
          ? 'shortcut-conflict'
          : 'shortcut-invalid-combo';
      setErrors((current) => ({ ...current, [command]: t(translate, messageKey) }));
    }
  };

  const visibleCommands = SHORTCUT_COMMANDS.map((entry, index) => ({
    ...entry,
    index,
    score: query.trim() ? fuzzyScore(query, t(translate, entry.label)) : 0
  }))
    .filter((entry) => entry.score !== null)
    .sort((left, right) => right.score! - left.score! || left.index - right.index);

  return (
    <div
      className="settings__shortcut-section settings__search-target"
      data-testid="settings-shortcuts-section"
    >
      <div className="settings__heading">{t(translate, 'settings-shortcuts')}</div>
      <p className="settings__description">{t(translate, 'shortcut-edit-description')}</p>
      <div className="settings__shortcut-filter">
        <TextInput
          id="shortcut-filter"
          value={query}
          placeholder={t(translate, 'shortcut-filter-placeholder')}
          ariaLabel={t(translate, 'shortcut-filter-placeholder')}
          testId="shortcut-filter"
          cleanable
          onChange={setQuery}
          onEscape={() => setQuery('')}
        />
      </div>
      {visibleCommands.map(({ command, label }) => {
        const value = draft[command] ?? currentKeys(command);
        return (
          <div key={command} className="settings__shortcut-row">
            <span className="settings__label" style={{ width: 120 }}>
              {t(translate, label)}
            </span>
            <TextInput
              value={value}
              monospace
              testId={`shortcut-${command}`}
              onChange={(next) => setDraft((current) => ({ ...current, [command]: next }))}
              onSubmit={() => void commit(command)}
            />
            <button
              type="button"
              className="tool-button tool-button--compact"
              data-testid={`shortcut-reset-${command}`}
              onClick={() => {
                setDraft((current) => {
                  const next = { ...current };
                  delete next[command];
                  return next;
                });
                setErrors((current) => ({ ...current, [command]: '' }));
                void setShortcut(command, null);
              }}
            >
              {t(translate, 'shortcut-reset')}
            </button>
            {/* The shipped binding, so an override is a choice rather than a
                guess at what it replaced. */}
            <span className="settings__hint" data-testid={`shortcut-default-${command}`}>
              {ta(translate, 'shortcut-default-hint', { keys: defaultKeys(command) })}
            </span>
          </div>
        );
      })}
      {Object.entries(errors)
        .filter(([, message]) => message)
        .map(([command, message]) => (
          <div key={command} className="status-conflict" data-testid="shortcut-error">
            {message}
          </div>
        ))}
      {query.trim() && visibleCommands.length === 0 ? (
        <div className="settings__search-empty" aria-live="polite">
          {t(translate, 'settings-search-no-results')}
        </div>
      ) : null}
    </div>
  );
}
