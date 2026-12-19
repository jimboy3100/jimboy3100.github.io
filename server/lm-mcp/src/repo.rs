//! The server's clone of the public repository: confined paths, capped reads and git queries.

use std::fmt;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;

/// Largest file the server opens at all.
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
/// Most text one `read` returns.
pub const MAX_READ_BYTES: usize = 48 * 1024;
/// Most lines one `read` returns.
pub const MAX_READ_LINES: usize = 400;
/// A longer line (minified code) is cut to this many characters.
pub const MAX_LINE_CHARS: usize = 2000;

#[derive(Debug, PartialEq, Eq)]
pub enum PathError {
    Empty,
    Absolute,
    Parent,
    GitDir,
    NotFound,
    Outside,
    NotFile,
    TooLarge(u64),
    Binary,
}

impl fmt::Display for PathError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PathError::Empty => write!(f, "empty path"),
            PathError::Absolute => write!(f, "use a path relative to the repository root"),
            PathError::Parent => write!(f, "'..' is not allowed in paths"),
            PathError::GitDir => write!(f, "the .git directory is not served"),
            PathError::NotFound => write!(f, "no such file in the repository"),
            PathError::Outside => write!(f, "path leads outside the repository"),
            PathError::NotFile => write!(f, "not a regular file"),
            PathError::TooLarge(n) => write!(f, "file is {n} bytes, over the {MAX_FILE_BYTES} byte limit"),
            PathError::Binary => write!(f, "binary file"),
        }
    }
}

/// Checks a client path without touching the disk: relative, no `..`, no `.git`, no pathspec magic.
pub fn lexical_path(rel: &str) -> Result<PathBuf, PathError> {
    let rel = rel.trim().replace('\\', "/");
    let rel = rel.trim_start_matches("./");
    if rel.is_empty() {
        return Err(PathError::Empty);
    }
    if rel.starts_with('/') || rel.starts_with(':') || rel.contains(":/") {
        return Err(PathError::Absolute);
    }
    let p = Path::new(rel);
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::Normal(s) => {
                if s == ".git" {
                    return Err(PathError::GitDir);
                }
                out.push(s);
            }
            Component::CurDir => {}
            Component::ParentDir => return Err(PathError::Parent),
            Component::RootDir | Component::Prefix(_) => return Err(PathError::Absolute),
        }
    }
    if out.as_os_str().is_empty() {
        return Err(PathError::Empty);
    }
    Ok(out)
}

/// Resolves a client path inside `root` (already canonical). Symlinks are followed by
/// canonicalisation and the result must still lie inside the repository and outside `.git`.
pub fn safe_path(root: &Path, rel: &str) -> Result<PathBuf, PathError> {
    let lex = lexical_path(rel)?;
    let canon = root.join(&lex).canonicalize().map_err(|_| PathError::NotFound)?;
    let inner = canon.strip_prefix(root).map_err(|_| PathError::Outside)?;
    if inner.components().any(|c| c.as_os_str() == ".git") {
        return Err(PathError::GitDir);
    }
    Ok(canon)
}

/// Repository-relative display form of a path under `root`.
pub fn rel_of(root: &Path, p: &Path) -> String {
    p.strip_prefix(root).unwrap_or(p).to_string_lossy().replace('\\', "/")
}

/// A text file's content, refusing large and binary files.
pub fn read_text(path: &Path) -> Result<String, PathError> {
    let meta = fs::metadata(path).map_err(|_| PathError::NotFound)?;
    if !meta.is_file() {
        return Err(PathError::NotFile);
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(PathError::TooLarge(meta.len()));
    }
    let bytes = fs::read(path).map_err(|_| PathError::NotFound)?;
    if bytes[..bytes.len().min(8192)].contains(&0) {
        return Err(PathError::Binary);
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

pub struct Slice {
    pub text: String,
    pub first: usize,
    pub last: usize,
    pub total: usize,
    pub truncated: bool,
}

/// Lines `start..=end` (1-based) of `text`, numbered, within the line and byte caps.
pub fn slice_lines(text: &str, start: usize, end: Option<usize>) -> Slice {
    let total = text.lines().count();
    let first = start.max(1);
    let want_last = end.unwrap_or(usize::MAX).min(total);
    let mut out = String::new();
    let mut last = first.saturating_sub(1);
    let mut truncated = false;
    for (i, line) in text.lines().enumerate().skip(first - 1) {
        let n = i + 1;
        if n > want_last {
            break;
        }
        if n - first >= MAX_READ_LINES {
            truncated = true;
            break;
        }
        let line = cut_line(line);
        if out.len() + line.len() + 8 > MAX_READ_BYTES {
            truncated = true;
            break;
        }
        out.push_str(&format!("{n}: {line}\n"));
        last = n;
    }
    Slice { text: out, first, last, total, truncated }
}

/// A line cut to `MAX_LINE_CHARS` characters.
pub fn cut_line(line: &str) -> std::borrow::Cow<'_, str> {
    if line.len() <= MAX_LINE_CHARS {
        return line.into();
    }
    let mut end = MAX_LINE_CHARS;
    while !line.is_char_boundary(end) {
        end -= 1;
    }
    format!("{} [line cut at {MAX_LINE_CHARS} characters]", &line[..end]).into()
}

/// Runs git in the clone and returns stdout.
pub fn git(root: &Path, args: &[&str]) -> Result<String, String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_HTTP_LOW_SPEED_LIMIT", "1000")
        .env("GIT_HTTP_LOW_SPEED_TIME", "60")
        .output()
        .map_err(|e| format!("git: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_repo(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lm-mcp-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("repo/src")).unwrap();
        fs::create_dir_all(dir.join("repo/.git")).unwrap();
        fs::write(dir.join("repo/src/a.ts"), "function a() {}\n").unwrap();
        fs::write(dir.join("repo/.git/config"), "[core]\n").unwrap();
        fs::write(dir.join("secret.txt"), "outside\n").unwrap();
        dir
    }

    #[test]
    fn accepts_a_normal_path() {
        let dir = temp_repo("ok");
        let root = dir.join("repo").canonicalize().unwrap();
        let p = safe_path(&root, "src/a.ts").unwrap();
        assert!(p.ends_with("src/a.ts"));
        assert!(safe_path(&root, "./src/a.ts").is_ok());
        assert!(safe_path(&root, "src\\a.ts").is_ok());
    }

    #[test]
    fn rejects_parent_and_absolute_paths() {
        let dir = temp_repo("escape");
        let root = dir.join("repo").canonicalize().unwrap();
        assert_eq!(safe_path(&root, "../secret.txt"), Err(PathError::Parent));
        assert_eq!(safe_path(&root, "src/../../secret.txt"), Err(PathError::Parent));
        assert_eq!(safe_path(&root, "/etc/passwd"), Err(PathError::Absolute));
        assert_eq!(safe_path(&root, ":(top)src"), Err(PathError::Absolute));
        assert_eq!(safe_path(&root, "C:/Windows"), Err(PathError::Absolute));
        assert_eq!(safe_path(&root, ""), Err(PathError::Empty));
        assert_eq!(safe_path(&root, "."), Err(PathError::Empty));
    }

    #[test]
    fn rejects_the_git_directory() {
        let dir = temp_repo("gitdir");
        let root = dir.join("repo").canonicalize().unwrap();
        assert_eq!(safe_path(&root, ".git/config"), Err(PathError::GitDir));
        assert_eq!(safe_path(&root, "src/../.git/config"), Err(PathError::Parent));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinks_that_leave_the_repository() {
        let dir = temp_repo("symlink");
        let root = dir.join("repo").canonicalize().unwrap();
        std::os::unix::fs::symlink(dir.join("secret.txt"), dir.join("repo/src/link.txt")).unwrap();
        std::os::unix::fs::symlink(dir.join("repo/.git"), dir.join("repo/src/gitlink")).unwrap();
        std::os::unix::fs::symlink("/etc", dir.join("repo/etc")).unwrap();
        assert_eq!(safe_path(&root, "src/link.txt"), Err(PathError::Outside));
        assert_eq!(safe_path(&root, "src/gitlink/config"), Err(PathError::GitDir));
        assert_eq!(safe_path(&root, "etc/passwd"), Err(PathError::Outside));
        /* a link that stays inside is fine */
        std::os::unix::fs::symlink(dir.join("repo/src/a.ts"), dir.join("repo/b.ts")).unwrap();
        assert!(safe_path(&root, "b.ts").is_ok());
    }

    #[test]
    fn refuses_large_and_binary_files() {
        let dir = temp_repo("caps");
        let big = dir.join("repo/big.txt");
        fs::write(&big, vec![b'a'; (MAX_FILE_BYTES + 1) as usize]).unwrap();
        assert_eq!(read_text(&big), Err(PathError::TooLarge(MAX_FILE_BYTES + 1)));
        let bin = dir.join("repo/bin.dat");
        fs::write(&bin, [1u8, 0, 2, 3]).unwrap();
        assert_eq!(read_text(&bin), Err(PathError::Binary));
        assert_eq!(read_text(&dir.join("repo/src")), Err(PathError::NotFile));
    }

    #[test]
    fn caps_lines_and_bytes() {
        let text: String = (1..=1000).map(|i| format!("line {i}\n")).collect();
        let s = slice_lines(&text, 1, None);
        assert_eq!(s.last, MAX_READ_LINES);
        assert!(s.truncated);
        assert_eq!(s.total, 1000);
        let s = slice_lines(&text, 990, None);
        assert_eq!((s.first, s.last, s.truncated), (990, 1000, false));
        let s = slice_lines(&text, 10, Some(12));
        assert_eq!(s.text, "10: line 10\n11: line 11\n12: line 12\n");
        let wide: String = (0..200).map(|_| format!("{}\n", "x".repeat(1500))).collect();
        let s = slice_lines(&wide, 1, None);
        assert!(s.truncated);
        assert!(s.text.len() <= MAX_READ_BYTES);
        let long = "y".repeat(MAX_LINE_CHARS * 3);
        assert!(cut_line(&long).len() < MAX_LINE_CHARS + 64);
    }
}
