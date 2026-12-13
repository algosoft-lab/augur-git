/**
 * The About dialog.
 *
 * An in-window modal rather than a separate window: it carries only the
 * product identity the dialog is for — name, version, and the short build
 * commit — plus one jump to the updates page in settings. Identifier, platform,
 * and data locations are deliberately absent; they belong in configuration, not
 * in a window shown to read a version number.
 */

import { useEffect, useRef, useState } from 'react';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';

import { useStore } from '../../app/store';
import * as ipc from '../../bridge/ipc';
import { Icon } from '../../components/Icon';
import { t } from '../../i18n/strings';

const COPIED_FEEDBACK_MS = 1600;

/** The build commit is a global git object id; a prefix is all a reader needs. */
function shortCommit(commit: string | undefined): string {
  return commit ? commit.slice(0, 7) : '';
}

export function AboutDialog() {
  const translate = useStore((state) => state.t);
  const build = useStore((state) => state.build);
  const open = useStore((state) => state.aboutOpen);
  const closeAbout = useStore((state) => state.closeAbout);
  const openSettings = useStore((state) => state.openSettings);
  const setUpdateStatus = useStore((state) => state.setUpdateStatus);
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<Element | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copied, setCopied] = useState(false);

  const commit = shortCommit(build?.commit);

  useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement;
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      const previous = restoreFocus.current;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeAbout();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, closeAbout]);

  useEffect(() => {
    if (open) return;
    setCopied(false);
  }, [open]);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    []
  );

  if (!open) return null;

  const copyCommit = () => {
    if (!commit) return;
    void writeText(commit).then(() => {
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    });
  };

  const openUpdates = () => {
    closeAbout();
    // The link promises a check, so the settings page opens on the result
    // rather than on whatever the last automatic check left behind.
    void ipc
      .checkForUpdates()
      .then(setUpdateStatus)
      .catch(() => undefined);
    openSettings('updates');
  };

  const closeLabel = t(translate, 'about-close');
  const copyLabel = t(translate, copied ? 'about-commit-copied' : 'about-copy-commit');

  return (
    <div
      className="about-overlay"
      data-testid="about-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeAbout();
      }}
    >
      <div
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
        data-testid="about"
        ref={dialogRef}
        tabIndex={-1}
      >
        <button
          type="button"
          className="about-dialog__close"
          aria-label={closeLabel}
          title={closeLabel}
          data-testid="about-close"
          onClick={closeAbout}
        >
          <Icon name="x" size={14} />
        </button>

        <div className="about-dialog__hero">
          <div className="about-dialog__logo-frame">
            <img className="about-dialog__logo" src="/logo.svg" alt="" draggable={false} />
          </div>
          <h2 className="about-dialog__name" id="about-dialog-title" data-testid="about-title">
            {build?.name ?? 'Augur Git'}
          </h2>
          <p className="about-dialog__tagline">{t(translate, 'about-tagline')}</p>
        </div>

        <div className="about-dialog__meta">
          <span className="about-dialog__version" data-testid="about-version">
            {build?.version ?? ''}
          </span>
          {commit ? (
            <>
              <span className="about-dialog__separator" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                className="about-dialog__commit"
                title={copyLabel}
                aria-label={`${commit}, ${copyLabel}`}
                data-testid="about-commit"
                onClick={copyCommit}
              >
                <code>{commit}</code>
                <Icon name={copied ? 'check' : 'copy'} size={11} />
              </button>
              <span className="sr-only" role="status">
                {copied ? copyLabel : ''}
              </span>
            </>
          ) : null}
        </div>

        <div className="about-dialog__footer">
          <button
            type="button"
            className="about-dialog__link"
            data-testid="about-open-updates"
            onClick={openUpdates}
          >
            <Icon name="refresh-cw" size={12} />
            <span>{t(translate, 'check-for-updates')}</span>
            <Icon name="chevron-right" size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
