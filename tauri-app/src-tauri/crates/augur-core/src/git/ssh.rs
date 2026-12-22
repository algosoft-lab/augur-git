//! Non-interactive SSH host-key handling for application Git commands.
//!
//! Git subprocesses launched by the desktop application have no controlling
//! terminal. When OpenSSH sees an unknown host for the first time it asks for
//! confirmation, and without a terminal that question fails the operation with
//! "Host key verification failed". `accept-new` records an unseen host key
//! automatically while still refusing a changed key for a host already in
//! `known_hosts`.

use std::ffi::OsStr;

/// OpenSSH option appended to the application's SSH command.
pub(super) const ACCEPT_NEW_HOST_KEY: &str = "-o StrictHostKeyChecking=accept-new";

/// Build the `GIT_SSH_COMMAND` value used for application Git processes.
///
/// An inherited `GIT_SSH_COMMAND` keeps its own arguments and receives the
/// option after them; OpenSSH uses the first value it sees for an option, so
/// an explicit host-key policy there still takes precedence. `GIT_SSH` is a
/// bare program path rather than a shell command, so it is quoted before the
/// option is added. Non-OpenSSH variants are left untouched because the
/// OpenSSH option would break them.
pub(super) fn git_ssh_command(
    inherited_command: Option<&OsStr>,
    inherited_program: Option<&OsStr>,
    variant: Option<&OsStr>,
) -> Option<String> {
    if !uses_openssh(inherited_command, inherited_program, variant) {
        return None;
    }
    if let Some(command) = non_empty(inherited_command) {
        return Some(format!("{command} {ACCEPT_NEW_HOST_KEY}"));
    }
    if let Some(program) = non_empty(inherited_program) {
        return Some(format!(
            "{} {ACCEPT_NEW_HOST_KEY}",
            super::location::shell_quote(&program)
        ));
    }
    Some(format!("ssh {ACCEPT_NEW_HOST_KEY}"))
}

fn uses_openssh(
    inherited_command: Option<&OsStr>,
    inherited_program: Option<&OsStr>,
    variant: Option<&OsStr>,
) -> bool {
    if let Some(variant) = non_empty(variant) {
        if !variant.eq_ignore_ascii_case("ssh") && !variant.eq_ignore_ascii_case("auto") {
            return false;
        }
    }
    let program = if let Some(command) = non_empty(inherited_command) {
        first_word(&command).to_string()
    } else if let Some(program) = non_empty(inherited_program) {
        program
    } else {
        return true;
    };
    let name = program
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(&program)
        .to_ascii_lowercase();
    !name.contains("plink") && !name.contains("tortoise") && !name.contains("putty")
}

fn first_word(command: &str) -> &str {
    let trimmed = command.trim_start();
    for quote in ['\'', '"'] {
        if let Some(rest) = trimmed.strip_prefix(quote) {
            return rest.split(quote).next().unwrap_or(rest);
        }
    }
    trimmed.split_whitespace().next().unwrap_or(trimmed)
}

fn non_empty(value: Option<&OsStr>) -> Option<String> {
    let value = value?.to_string_lossy();
    let trimmed = value.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_ssh_command_accepts_new_host_keys() {
        assert_eq!(
            git_ssh_command(None, None, None).as_deref(),
            Some("ssh -o StrictHostKeyChecking=accept-new")
        );
    }

    #[test]
    fn inherited_ssh_command_keeps_its_arguments() {
        let command = OsStr::new("ssh -i '/keys/work key'");
        assert_eq!(
            git_ssh_command(Some(command), None, None).as_deref(),
            Some("ssh -i '/keys/work key' -o StrictHostKeyChecking=accept-new")
        );
    }

    #[test]
    fn empty_ssh_variables_fall_back_to_the_default_command() {
        let empty = OsStr::new("  ");
        assert_eq!(
            git_ssh_command(Some(empty), Some(empty), None).as_deref(),
            Some("ssh -o StrictHostKeyChecking=accept-new")
        );
    }

    #[test]
    fn inherited_git_ssh_program_is_quoted() {
        let program = OsStr::new(r"C:\Program Files\Git\usr\bin\ssh.exe");
        assert_eq!(
            git_ssh_command(None, Some(program), None).as_deref(),
            Some(r"'C:\Program Files\Git\usr\bin\ssh.exe' -o StrictHostKeyChecking=accept-new")
        );
    }

    #[test]
    fn non_openssh_variants_are_not_rewritten() {
        let command = OsStr::new("plink -i key.ppk");
        assert_eq!(git_ssh_command(Some(command), None, None), None);
        assert_eq!(
            git_ssh_command(None, None, Some(OsStr::new("simple"))),
            None
        );
        assert_eq!(
            git_ssh_command(None, None, Some(OsStr::new("tortoiseplink"))),
            None
        );
    }
}
