/**
 * One readable line for the updater's current state.
 *
 * Both the settings section and the main-window notice describe the same
 * status, so the wording lives here instead of being repeated by each surface.
 */

import type { UpdateStatus } from '../../bridge/types';
import type { Translator } from '../../i18n';
import { t, ta } from '../../i18n/strings';

export function updateStatusText(status: UpdateStatus | null, translate: Translator): string {
  if (!status) return t(translate, 'update-status-idle');
  if (status.error) return status.error;
  switch (status.state) {
    case 'checking':
      return t(translate, 'update-status-checking');
    case 'up-to-date':
      return t(translate, 'update-status-up-to-date');
    case 'available':
      return ta(translate, 'update-status-available', {
        version: status.latestVersion ?? ''
      });
    case 'downloading':
      return t(translate, 'update-status-downloading');
    case 'downloaded':
      return t(translate, 'update-status-downloaded');
    case 'error':
      return status.error ?? t(translate, 'update-status-error');
    default:
      return t(translate, 'update-status-idle');
  }
}
