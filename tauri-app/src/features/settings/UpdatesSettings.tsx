/**
 * The Updates section of the settings window.
 *
 * Checking, downloading, and installing live here rather than in the About
 * dialog, which only links to this page. The main-window notice routes the
 * same way, so there is one place that owns the update lifecycle.
 */

import { openUrl } from '@tauri-apps/plugin-opener';

import * as ipc from '../../bridge/ipc';
import { Checkbox } from '../../components/controls';
import { useStore } from '../../app/store';
import { t } from '../../i18n/strings';
import { HomebrewUpgradeHint } from '../updates/HomebrewUpgradeHint';
import { updateStatusText } from '../updates/updateStatusText';

const releaseUrl = 'https://github.com/algosoft-lab/augur-git/releases';

export function UpdatesSettings() {
  const translate = useStore((state) => state.t);
  const autoCheck = useStore((state) => state.config.auto_check_updates);
  const updateStatus = useStore((state) => state.updateStatus);
  const setUpdateStatus = useStore((state) => state.setUpdateStatus);
  const checking = updateStatus?.state === 'checking';
  const downloading = updateStatus?.state === 'downloading';

  return (
    <>
      <div className="settings__heading">{t(translate, 'settings-updates')}</div>
      <p className="settings__description">{t(translate, 'settings-updates-description')}</p>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-auto-check-updates"
      >
        <Checkbox
          checked={autoCheck}
          testId="auto-check-updates"
          label={t(translate, 'auto-check-updates')}
          onChange={(value) => void ipc.setAutoCheckUpdates(value).catch(() => undefined)}
        />
      </div>
      <div
        className="settings__field settings__search-target"
        data-testid="settings-field-update-status"
      >
        <span className="settings__label">{t(translate, 'update-status-title')}</span>
        <div className="settings__hint" role="status" data-testid="update-status">
          {updateStatusText(updateStatus, translate)}
          {updateStatus?.progress != null ? ` ${Math.round(updateStatus.progress)}%` : ''}
        </div>
        {updateStatus?.installChannel === 'homebrew-cask' ? <HomebrewUpgradeHint /> : null}
        <div className="settings__row">
          <button
            type="button"
            className="primary-button"
            data-testid="check-for-updates"
            disabled={checking || downloading}
            onClick={() =>
              void ipc
                .checkForUpdates()
                .then(setUpdateStatus)
                .catch(() => undefined)
            }
          >
            {t(translate, 'check-for-updates')}
          </button>
          {updateStatus?.state === 'available' && updateStatus.canInstall ? (
            <button
              type="button"
              className="primary-button"
              data-testid="download-update"
              onClick={() =>
                void ipc
                  .downloadUpdate()
                  .then(setUpdateStatus)
                  .catch(() => undefined)
              }
            >
              {t(translate, 'download-update')}
            </button>
          ) : null}
          {updateStatus?.state === 'downloaded' && updateStatus.canInstall ? (
            <button
              type="button"
              className="primary-button"
              data-testid="install-update"
              onClick={() => void ipc.installUpdate().catch(() => undefined)}
            >
              {t(translate, 'install-update')}
            </button>
          ) : null}
          <button
            type="button"
            className="tool-button"
            data-testid="open-release-page"
            onClick={() => void openUrl(releaseUrl).catch(() => undefined)}
          >
            {t(translate, 'open-release-page')}
          </button>
        </div>
      </div>
    </>
  );
}
