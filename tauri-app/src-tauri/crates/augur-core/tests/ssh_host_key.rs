//! Verifies that Git commands launched by the application accept unseen SSH
//! host keys without a terminal prompt.

use std::path::PathBuf;
use std::process::Command;

use augur_core::git::GitRepo;

fn git_available() -> bool {
    Command::new("git")
        .arg("--version")
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

#[test]
fn git_remote_commands_accept_unseen_ssh_host_keys() {
    if !git_available() {
        return;
    }
    let directory: PathBuf = std::env::temp_dir().join(format!(
        "augur-ssh-host-key-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default()
    ));
    std::fs::create_dir_all(&directory).unwrap();
    let repo = GitRepo::local(directory.to_string_lossy().into_owned());
    let mut command = repo.command();
    command
        .args([
            "-C",
            &directory.to_string_lossy(),
            "ls-remote",
            "ssh://git@127.0.0.1:1/repo.git",
        ])
        .env("GIT_TRACE", "1")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(std::process::Stdio::null());
    let output = command.output();
    let _ = std::fs::remove_dir_all(&directory);
    let output = output.expect("git should start");
    let trace = String::from_utf8_lossy(&output.stderr);
    assert!(
        trace.contains("StrictHostKeyChecking=accept-new"),
        "SSH host-key acceptance was not passed to Git:\n{trace}"
    );
}
