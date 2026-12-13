/**
 * A destination page of the settings modal.
 *
 * The set is shared by the modal, the search index, and whatever asks for the
 * modal to open on a particular page, so a new page is added once.
 */
export type SettingsSection =
  'general' | 'updates' | 'git' | 'credentials' | 'lfs' | 'appearance' | 'layout' | 'shortcuts';
