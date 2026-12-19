//! Text and regex search over the clone, with result, file-size and time limits.

use std::path::Path;
use std::time::{Duration, Instant};

use regex::RegexBuilder;
use serde_json::{json, Value};

use crate::repo;

pub const MAX_RESULTS: usize = 200;
const MAX_SEARCH_FILE_BYTES: u64 = 2 * 1024 * 1024;
const TIME_BUDGET: Duration = Duration::from_secs(4);
const MAX_MATCH_CHARS: usize = 300;

pub struct Opts<'a> {
    pub pattern: &'a str,
    pub regex: bool,
    pub case_sensitive: bool,
    pub path: Option<&'a str>,
    pub glob: Option<&'a str>,
    pub include_generated: bool,
    pub max_results: usize,
}

/// Generated or vendored files: a .js next to its .ts, the core bundle, minified files.
pub fn generated(rel: &str, root: &Path) -> bool {
    if rel.ends_with(".min.js") || rel.starts_with("LMexpress/engine/bundle/") || rel.starts_with("LMexpress/vendor/") {
        return true;
    }
    if let Some(stem) = rel.strip_suffix(".js") {
        return root.join(format!("{stem}.ts")).exists();
    }
    false
}

pub fn search(root: &Path, o: &Opts) -> Result<Value, String> {
    if o.pattern.is_empty() {
        return Err("empty pattern".into());
    }
    let pat = if o.regex { o.pattern.to_string() } else { regex::escape(o.pattern) };
    let re = RegexBuilder::new(&pat)
        .case_insensitive(!o.case_sensitive)
        .size_limit(1 << 20)
        .dfa_size_limit(1 << 21)
        .build()
        .map_err(|e| format!("bad pattern: {e}"))?;
    let start_dir = match o.path.map(str::trim).filter(|p| !p.is_empty() && *p != "." && *p != "/") {
        Some(p) => repo::safe_path(root, p).map_err(|e| format!("{p}: {e}"))?,
        None => root.to_path_buf(),
    };
    let mut builder = ignore::WalkBuilder::new(&start_dir);
    builder
        .hidden(false)
        .follow_links(false)
        .filter_entry(|e| e.file_name() != ".git" && e.file_name() != "node_modules");
    if let Some(g) = o.glob.map(str::trim).filter(|g| !g.is_empty()) {
        let mut ob = ignore::overrides::OverrideBuilder::new(&start_dir);
        ob.add(g).map_err(|e| format!("bad glob: {e}"))?;
        builder.overrides(ob.build().map_err(|e| format!("bad glob: {e}"))?);
    }
    let max = o.max_results.clamp(1, MAX_RESULTS);
    let started = Instant::now();
    let mut results: Vec<Value> = Vec::new();
    let mut files_scanned = 0usize;
    let mut complete = true;
    let mut paths: Vec<_> = builder
        .build()
        .flatten()
        .filter(|e| e.file_type().is_some_and(|t| t.is_file()))
        .map(|e| e.into_path())
        .collect();
    paths.sort();
    'outer: for path in paths {
        let rel = repo::rel_of(root, &path);
        if !o.include_generated && generated(&rel, root) {
            continue;
        }
        if std::fs::metadata(&path).map(|m| m.len() > MAX_SEARCH_FILE_BYTES).unwrap_or(true) {
            continue;
        }
        let Ok(text) = repo::read_text(&path) else { continue };
        files_scanned += 1;
        for (i, line) in text.lines().enumerate() {
            if re.is_match(line) {
                let t = line.trim();
                let shown: String = if t.chars().count() > MAX_MATCH_CHARS {
                    let m = re.find(t).map(|m| m.start()).unwrap_or(0);
                    let mut from = m.saturating_sub(100);
                    while !t.is_char_boundary(from) {
                        from -= 1;
                    }
                    t[from..].chars().take(MAX_MATCH_CHARS).collect::<String>() + " ..."
                } else {
                    t.to_string()
                };
                results.push(json!({ "file": rel, "line": i + 1, "text": shown }));
                if results.len() >= max {
                    complete = false;
                    break 'outer;
                }
            }
        }
        if started.elapsed() > TIME_BUDGET {
            complete = false;
            break;
        }
    }
    Ok(json!({
        "pattern": o.pattern,
        "results": results.len(),
        "complete": complete,
        "files_scanned": files_scanned,
        "note": if complete { "all matches" } else { "stopped at the result or time limit; narrow with path or glob" },
        "matches": results,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn limits_results_and_confines_paths() {
        let dir = std::env::temp_dir().join(format!("lm-mcp-search-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("repo/a")).unwrap();
        fs::create_dir_all(dir.join("repo/.git")).unwrap();
        let body: String = (0..500).map(|i| format!("needle {i}\n")).collect();
        fs::write(dir.join("repo/a/x.ts"), &body).unwrap();
        fs::write(dir.join("repo/a/x.js"), &body).unwrap();
        fs::write(dir.join("repo/.git/needle"), "needle\n").unwrap();
        let root = dir.join("repo").canonicalize().unwrap();
        let o = Opts { pattern: "needle", regex: false, case_sensitive: true, path: None, glob: None, include_generated: false, max_results: 10_000 };
        let r = search(&root, &o).unwrap();
        assert_eq!(r["results"], MAX_RESULTS);
        assert_eq!(r["complete"], false);
        /* the generated .js and .git are skipped */
        assert!(r["matches"].as_array().unwrap().iter().all(|m| m["file"] == "a/x.ts"));
        let o = Opts { pattern: "needle 49\\d", regex: true, max_results: 50, ..o };
        let r = search(&root, &o).unwrap();
        assert_eq!(r["results"], 10);
        assert_eq!(r["complete"], true);
        let o = Opts { path: Some("../"), ..o };
        assert!(search(&root, &o).is_err());
        let o = Opts { path: Some(".git"), ..o };
        assert!(search(&root, &o).is_err());
        let o = Opts { pattern: "(", regex: true, path: None, ..o };
        assert!(search(&root, &o).is_err());
    }
}
