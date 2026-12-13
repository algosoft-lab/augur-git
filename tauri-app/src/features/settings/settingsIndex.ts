import type { SettingsSection } from '../../bridge/types';
import type { Translator } from '../../i18n';
import { fuzzyScore } from '../../utils/fuzzy';

export interface SettingsSearchEntry {
  section: SettingsSection;
  labelKey: string;
  targetTestId: string;
  hintKey?: string;
}

export interface SettingsSearchResult extends SettingsSearchEntry {
  label: string;
  sectionLabel: string;
  score: number;
}

export const SETTINGS_SEARCH_ENTRIES: SettingsSearchEntry[] = [
  { section: 'general', labelKey: 'language-title', targetTestId: 'settings-field-language' },
  {
    section: 'general',
    labelKey: 'auto-refresh-title',
    targetTestId: 'settings-field-auto-refresh'
  },
  {
    section: 'general',
    labelKey: 'cli-title',
    hintKey: 'cli-description',
    targetTestId: 'settings-cli'
  },
  {
    section: 'general',
    labelKey: 'settings-store-location',
    targetTestId: 'settings-field-store-location'
  },
  {
    section: 'updates',
    labelKey: 'auto-check-updates',
    targetTestId: 'settings-field-auto-check-updates'
  },
  {
    section: 'updates',
    labelKey: 'update-status-title',
    targetTestId: 'settings-field-update-status'
  },
  {
    section: 'git',
    labelKey: 'git-user-name-title',
    hintKey: 'git-user-name-hint',
    targetTestId: 'settings-field-git-user-name'
  },
  {
    section: 'git',
    labelKey: 'git-user-email-title',
    hintKey: 'git-user-email-hint',
    targetTestId: 'settings-field-git-user-email'
  },
  {
    section: 'git',
    labelKey: 'git-default-branch-title',
    targetTestId: 'settings-field-git-default-branch'
  },
  {
    section: 'git',
    labelKey: 'git-autocrlf-title',
    targetTestId: 'settings-field-git-autocrlf'
  },
  {
    section: 'git',
    labelKey: 'git-editor-title',
    hintKey: 'git-editor-hint',
    targetTestId: 'settings-field-git-editor'
  },
  {
    section: 'credentials',
    labelKey: 'credentials-backends-title',
    hintKey: 'credentials-description',
    targetTestId: 'settings-field-credentials-backends'
  },
  {
    section: 'credentials',
    labelKey: 'credentials-auto-fill-title',
    hintKey: 'credentials-auto-fill-description',
    targetTestId: 'settings-field-credentials-auto-fill'
  },
  {
    section: 'credentials',
    labelKey: 'credentials-default-storage-title',
    targetTestId: 'settings-field-credentials-default-storage'
  },
  {
    section: 'credentials',
    labelKey: 'credentials-allow-plaintext-title',
    targetTestId: 'settings-field-credentials-plaintext'
  },
  {
    section: 'credentials',
    labelKey: 'credentials-helper-title',
    hintKey: 'credentials-helper-description',
    targetTestId: 'settings-field-credentials-helper'
  },
  {
    section: 'credentials',
    labelKey: 'credentials-list-title',
    targetTestId: 'settings-field-credentials-list'
  },
  {
    section: 'lfs',
    labelKey: 'lfs-environment-title',
    targetTestId: 'settings-field-lfs-environment'
  },
  {
    section: 'lfs',
    labelKey: 'lfs-auto-download-title',
    hintKey: 'lfs-auto-download-description',
    targetTestId: 'settings-field-lfs-auto'
  },
  {
    section: 'lfs',
    labelKey: 'lfs-download-open-title',
    hintKey: 'lfs-download-open-description',
    targetTestId: 'settings-field-lfs-open'
  },
  { section: 'appearance', labelKey: 'theme-title', targetTestId: 'settings-field-theme' },
  { section: 'appearance', labelKey: 'ui-font-title', targetTestId: 'settings-field-ui-font' },
  {
    section: 'appearance',
    labelKey: 'mono-font-title',
    targetTestId: 'settings-field-mono-font'
  },
  {
    section: 'appearance',
    labelKey: 'ui-font-size-title',
    hintKey: 'ui-font-size-description',
    targetTestId: 'settings-field-ui-font-size'
  },
  {
    section: 'appearance',
    labelKey: 'diff-font-size-title',
    hintKey: 'diff-font-size-description',
    targetTestId: 'settings-field-diff-font-size'
  },
  { section: 'layout', labelKey: 'diff-layout-title', targetTestId: 'settings-field-diff-layout' },
  {
    section: 'layout',
    labelKey: 'char-diff-title',
    hintKey: 'char-diff-description',
    targetTestId: 'settings-field-char-diff'
  },
  {
    section: 'layout',
    labelKey: 'graph-history-title',
    targetTestId: 'settings-field-graph-history'
  },
  { section: 'layout', labelKey: 'commit-title', targetTestId: 'settings-field-commit-action' },
  { section: 'layout', labelKey: 'pull-action-title', targetTestId: 'settings-field-pull-action' },
  {
    section: 'shortcuts',
    labelKey: 'settings-shortcuts',
    targetTestId: 'settings-shortcuts-section'
  }
];

const SECTION_LABEL_KEYS: Record<SettingsSection, string> = {
  general: 'settings-general',
  updates: 'settings-updates',
  git: 'settings-git',
  credentials: 'settings-credentials',
  lfs: 'settings-lfs',
  appearance: 'settings-appearance',
  layout: 'settings-layout',
  shortcuts: 'settings-shortcuts'
};

export function searchSettings(
  entries: SettingsSearchEntry[],
  translate: Translator,
  query: string
): SettingsSearchResult[] {
  if (!query.trim()) {
    return [];
  }

  return entries
    .flatMap((entry, index) => {
      const label = translate(entry.labelKey);
      const sectionLabel = translate(SECTION_LABEL_KEYS[entry.section]);
      const score = Math.max(
        fuzzyScore(query, label) ?? -Infinity,
        fuzzyScore(query, entry.hintKey ? translate(entry.hintKey) : '') ?? -Infinity,
        fuzzyScore(query, sectionLabel) ?? -Infinity
      );
      return Number.isFinite(score) ? [{ ...entry, label, sectionLabel, score, index }] : [];
    })
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ index: _index, ...result }) => result);
}
