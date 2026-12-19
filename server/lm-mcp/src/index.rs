//! A compact symbol index of the clone, rebuilt when the clone's HEAD changes.
//!
//! The graphify graph is not committed (graphify-out is ignored), so the server scans the
//! TypeScript, JavaScript and Rust sources itself: definitions with their line ranges, and the
//! call edges between them by name. Only numbers and interned names are kept; file text is
//! dropped after each file is scanned.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use regex::Regex;

use crate::repo;

/// Larger sources (generated or vendored) are not indexed; they stay searchable.
const MAX_INDEX_BYTES: u64 = 2_500_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Function,
    Method,
    Class,
    Variable,
    Type,
    TopLevel,
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Function => "function",
            Kind::Method => "method",
            Kind::Class => "class",
            Kind::Variable => "variable",
            Kind::Type => "type",
            Kind::TopLevel => "top level",
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Sym {
    pub name: u32,
    pub file: u32,
    pub line: u32,
    pub end: u32,
    pub kind: Kind,
}

#[derive(Clone, Copy, Debug)]
pub struct Edge {
    pub caller: u32,
    pub callee: u32,
    pub line: u32,
}

#[derive(Default)]
pub struct Snapshot {
    pub head: String,
    pub built_unix: u64,
    pub files: Vec<Box<str>>,
    pub names: Vec<Box<str>>,
    name_ids: HashMap<Box<str>, u32>,
    /// sorted by (file, line)
    pub syms: Vec<Sym>,
    /// indexes into `syms`, sorted by name id
    by_name: Vec<u32>,
    /// sorted by callee name id
    by_callee: Vec<Edge>,
    /// sorted by caller symbol
    by_caller: Vec<Edge>,
    /// English UI texts by key (developers/i18n/src)
    pub en: HashMap<Box<str>, Box<str>>,
    pub settings_file: Option<String>,
    pub hotkeys_file: Option<String>,
}

impl Snapshot {
    pub fn name(&self, id: u32) -> &str {
        &self.names[id as usize]
    }
    pub fn file(&self, id: u32) -> &str {
        &self.files[id as usize]
    }
    pub fn name_id(&self, name: &str) -> Option<u32> {
        self.name_ids.get(name).copied()
    }
    pub fn file_id(&self, rel: &str) -> Option<u32> {
        self.files.iter().position(|f| &**f == rel).map(|i| i as u32)
    }

    /// Definitions with exactly this name (not the per-file top-level entries).
    pub fn defs(&self, name: &str) -> Vec<Sym> {
        let Some(id) = self.name_id(name) else { return vec![] };
        let start = self.by_name.partition_point(|&i| self.syms[i as usize].name < id);
        self.by_name[start..]
            .iter()
            .map(|&i| self.syms[i as usize])
            .take_while(|s| s.name == id)
            .filter(|s| s.kind != Kind::TopLevel)
            .collect()
    }

    /// Names close to `q` (case-insensitive substring), for "did you mean".
    pub fn similar(&self, q: &str, limit: usize) -> Vec<String> {
        let q = q.to_lowercase();
        let mut out: Vec<&str> = self
            .names
            .iter()
            .filter(|n| !n.starts_with('(') && n.to_lowercase().contains(&q))
            .map(|n| &**n)
            .collect();
        out.sort_by_key(|n| (n.len(), n.to_string()));
        out.into_iter().take(limit).map(String::from).collect()
    }

    /// Symbols of one file in line order.
    pub fn outline(&self, file: u32) -> &[Sym] {
        let a = self.syms.partition_point(|s| s.file < file);
        let b = self.syms.partition_point(|s| s.file <= file);
        &self.syms[a..b]
    }

    /// Call sites of `name`: (calling symbol, line of the call).
    pub fn callers(&self, name: &str) -> Vec<(Sym, u32)> {
        let Some(id) = self.name_id(name) else { return vec![] };
        let start = self.by_callee.partition_point(|e| e.callee < id);
        self.by_callee[start..]
            .iter()
            .take_while(|e| e.callee == id)
            .map(|e| (self.syms[e.caller as usize], e.line))
            .collect()
    }

    /// Names called from inside one symbol, with the line of the first call.
    pub fn callees_of(&self, sym_index: u32) -> Vec<(u32, u32)> {
        let start = self.by_caller.partition_point(|e| e.caller < sym_index);
        self.by_caller[start..]
            .iter()
            .take_while(|e| e.caller == sym_index)
            .map(|e| (e.callee, e.line))
            .collect()
    }

    /// Index into `syms` of a definition.
    pub fn sym_index(&self, s: &Sym) -> Option<u32> {
        let a = self.syms.partition_point(|x| (x.file, x.line) < (s.file, s.line));
        self.syms[a..]
            .iter()
            .take_while(|x| x.file == s.file && x.line == s.line)
            .position(|x| x.name == s.name)
            .map(|p| (a + p) as u32)
    }

    pub fn edge_count(&self) -> usize {
        self.by_callee.len()
    }
}

/* ---------- source masking: strings, comments and regex literals become spaces ---------- */

#[derive(Default)]
struct Masker {
    block_comment: bool,
    template: bool,
    rust: bool,
}

impl Masker {
    /// The line with string contents, comments and regex literals blanked (same byte length;
    /// quotes stay so `'a'` stays an expression).
    fn mask(&mut self, line: &str) -> String {
        let b = line.as_bytes();
        let mut out = b.to_vec();
        let mut i = 0;
        let mut prev_sig: u8 = b'\n';
        while i < b.len() {
            if self.block_comment {
                if b[i] == b'*' && b.get(i + 1) == Some(&b'/') {
                    out[i] = b' ';
                    out[i + 1] = b' ';
                    i += 2;
                    self.block_comment = false;
                } else {
                    out[i] = b' ';
                    i += 1;
                }
                continue;
            }
            if self.template {
                if b[i] == b'\\' {
                    out[i] = b' ';
                    if i + 1 < b.len() {
                        out[i + 1] = b' ';
                    }
                    i += 2;
                } else if b[i] == b'`' {
                    self.template = false;
                    i += 1;
                    prev_sig = b'`';
                } else {
                    out[i] = b' ';
                    i += 1;
                }
                continue;
            }
            let c = b[i];
            match c {
                b'/' if b.get(i + 1) == Some(&b'/') => {
                    for o in out.iter_mut().skip(i) {
                        *o = b' ';
                    }
                    break;
                }
                b'/' if b.get(i + 1) == Some(&b'*') => {
                    out[i] = b' ';
                    out[i + 1] = b' ';
                    i += 2;
                    self.block_comment = true;
                }
                b'/' if !self.rust && b"(,=:[!&|?{};+-*%<>~^\n".contains(&prev_sig) => {
                    /* a regex literal: blank it up to the closing slash outside a class */
                    let mut j = i + 1;
                    let mut class = false;
                    while j < b.len() {
                        match b[j] {
                            b'\\' => j += 1,
                            b'[' => class = true,
                            b']' => class = false,
                            b'/' if !class => break,
                            _ => {}
                        }
                        j += 1;
                    }
                    let stop = j.min(b.len());
                    for o in out.iter_mut().take(stop).skip(i + 1) {
                        *o = b' ';
                    }
                    i = stop + 1;
                    prev_sig = b'/';
                }
                b'`' if !self.rust => {
                    self.template = true;
                    i += 1;
                }
                b'\'' if self.rust => {
                    /* a char literal ('x', '\n'), not a lifetime ('a) */
                    let lit_end = if b.get(i + 1) == Some(&b'\\') {
                        b[i + 2..].iter().position(|&x| x == b'\'').map(|p| i + 2 + p)
                    } else if b.get(i + 2) == Some(&b'\'') {
                        Some(i + 2)
                    } else {
                        None
                    };
                    match lit_end {
                        Some(e) => {
                            for o in out.iter_mut().take(e).skip(i + 1) {
                                *o = b' ';
                            }
                            i = e + 1;
                            prev_sig = b'\'';
                        }
                        None => i += 1,
                    }
                }
                b'"' | b'\'' => {
                    let mut j = i + 1;
                    while j < b.len() && b[j] != c {
                        if b[j] == b'\\' {
                            out[j] = b' ';
                            j += 1;
                            if j >= b.len() {
                                break;
                            }
                        }
                        out[j] = b' ';
                        j += 1;
                    }
                    i = j + 1;
                    prev_sig = c;
                }
                _ => {
                    if !c.is_ascii_whitespace() {
                        prev_sig = c;
                    }
                    i += 1;
                }
            }
        }
        /* only whole characters inside blanked regions were replaced */
        String::from_utf8(out).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())
    }
}

/* ---------- definitions ---------- */

struct Patterns {
    func: Regex,
    class: Regex,
    types: Regex,
    fn_var: Regex,
    top_var: Regex,
    method: Regex,
    prop_fn: Regex,
    assign_fn: Regex,
    rust: Regex,
    call: Regex,
}

fn patterns() -> &'static Patterns {
    static P: OnceLock<Patterns> = OnceLock::new();
    P.get_or_init(|| Patterns {
        func: Regex::new(r"\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*[<(]").unwrap(),
        class: Regex::new(r"\bclass\s+([A-Za-z_$][\w$]*)").unwrap(),
        types: Regex::new(r"^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)").unwrap(),
        fn_var: Regex::new(r"^\s*(?:export\s+)?(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\([^()]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)").unwrap(),
        top_var: Regex::new(r"^(?:export\s+)?(?:declare\s+)?(?:var|let|const)\s+([A-Za-z_$][\w$]*)").unwrap(),
        method: Regex::new(r"^\s*(?:(?:public|private|protected|static|async|get|set|override|readonly|abstract)\s+)*\*?([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^;]*\)\s*(?::\s*[^{;=]+)?\{\s*\}?\s*,?\s*$").unwrap(),
        prop_fn: Regex::new(r"^\s*([A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?(?:function\b|\([^()]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)").unwrap(),
        assign_fn: Regex::new(r"^\s*(?:[A-Za-z_$][\w$]*\.)+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^()]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)").unwrap(),
        rust: Regex::new(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|unsafe|const|extern)\s+)*(fn|struct|enum|trait|type|mod)\s+([A-Za-z_][\w]*)").unwrap(),
        call: Regex::new(r"([A-Za-z_$][\w$]*)\s*\(").unwrap(),
    })
}

const KEYWORDS: &[&str] = &[
    "if", "for", "while", "switch", "catch", "function", "return", "typeof", "else", "do", "try", "with",
    "new", "delete", "void", "in", "of", "instanceof", "await", "yield", "super", "import", "export",
    "constructor", "async", "case", "throw", "match", "loop", "fn", "Some", "Ok", "Err", "let", "var",
    "const", "this", "get", "set", "static",
];

fn is_keyword(s: &str) -> bool {
    KEYWORDS.contains(&s)
}

/// Definitions found on one masked line: (name, kind, byte position).
fn defs_on_line(masked: &str, rust: bool) -> Vec<(String, Kind, usize)> {
    let p = patterns();
    let mut out = Vec::new();
    if rust {
        if let Some(c) = p.rust.captures(masked) {
            let kind = match &c[1] {
                "fn" => Kind::Function,
                "struct" | "enum" | "trait" => Kind::Class,
                _ => Kind::Type,
            };
            let m = c.get(2).unwrap();
            out.push((m.as_str().to_string(), kind, m.start()));
        }
        return out;
    }
    for c in p.func.captures_iter(masked) {
        let m = c.get(1).unwrap();
        out.push((m.as_str().to_string(), Kind::Function, m.start()));
    }
    if let Some(c) = p.class.captures(masked) {
        let m = c.get(1).unwrap();
        if !is_keyword(m.as_str()) {
            out.push((m.as_str().to_string(), Kind::Class, m.start()));
        }
    }
    if !out.is_empty() {
        return out;
    }
    let one = |re: &Regex, kind: Kind| -> Option<(String, Kind, usize)> {
        re.captures(masked).and_then(|c| {
            let m = c.get(1).unwrap();
            (!is_keyword(m.as_str())).then(|| (m.as_str().to_string(), kind, m.start()))
        })
    };
    let found = one(&p.types, Kind::Type)
        .or_else(|| one(&p.fn_var, Kind::Function))
        .or_else(|| one(&p.assign_fn, Kind::Function))
        .or_else(|| one(&p.prop_fn, Kind::Method))
        .or_else(|| {
            /* `setTimeout(function () {` and `run(() => {` are calls, not method definitions */
            one(&p.method, Kind::Method).filter(|(_, _, pos)| {
                let rest = &masked[*pos..];
                !rest.contains("function") && !rest.contains("=>")
            })
        })
        .or_else(|| one(&p.top_var, Kind::Variable));
    out.extend(found);
    out
}

/// Symbols and call sites of one file.
pub struct FileScan {
    /// (name, kind, line, end)
    pub defs: Vec<(String, Kind, u32, u32)>,
    /// (index into defs or None for top level, called name, line)
    pub calls: Vec<(Option<usize>, String, u32)>,
    pub lines: u32,
}

struct Open {
    def: usize,
    base: i32,
    opened: bool,
    age: u32,
}

pub fn scan_source(text: &str, rust: bool, want_calls: bool) -> FileScan {
    let p = patterns();
    let mut masker = Masker { rust, ..Default::default() };
    let mut defs: Vec<(String, Kind, u32, u32)> = Vec::new();
    let mut calls = Vec::new();
    let mut seen: HashSet<(Option<usize>, String)> = HashSet::new();
    let mut stack: Vec<Open> = Vec::new();
    let mut depth: i32 = 0;
    let mut n: u32 = 0;
    for raw in text.lines() {
        n += 1;
        let masked = masker.mask(raw);
        let line_defs = defs_on_line(&masked, rust);
        /* depth before each position, and the deepest point after it */
        let bytes = masked.as_bytes();
        let depth_at = |pos: usize| -> i32 {
            let mut d = depth;
            for &c in &bytes[..pos.min(bytes.len())] {
                match c {
                    b'{' => d += 1,
                    b'}' => d -= 1,
                    _ => {}
                }
            }
            d
        };
        let max_after = |pos: usize, base: i32| -> bool {
            let mut d = base;
            for &c in &bytes[pos.min(bytes.len())..] {
                match c {
                    b'{' => {
                        d += 1;
                        if d > base {
                            return true;
                        }
                    }
                    b'}' => d -= 1,
                    _ => {}
                }
            }
            false
        };
        let mut new_here = Vec::new();
        for (name, kind, pos) in line_defs {
            /* a top-level variable only at depth 0 */
            let base = depth_at(pos);
            if kind == Kind::Variable && base != 0 {
                continue;
            }
            defs.push((name, kind, n, n));
            let idx = defs.len() - 1;
            let opened = max_after(pos, base);
            new_here.push(idx);
            stack.push(Open { def: idx, base, opened, age: 0 });
        }
        if want_calls {
            for c in p.call.captures_iter(&masked) {
                let m = c.get(1).unwrap();
                let name = m.as_str();
                if is_keyword(name) || name.len() < 2 {
                    continue;
                }
                /* the definition's own name on its line is not a call */
                if new_here.iter().any(|&d| defs[d].0 == name) {
                    continue;
                }
                let owner = stack.last().map(|o| o.def);
                if seen.insert((owner, name.to_string())) {
                    calls.push((owner, name.to_string(), n));
                }
            }
        }
        let has_semicolon = masked.contains(';');
        for &c in bytes {
            match c {
                b'{' => depth += 1,
                b'}' => depth -= 1,
                _ => {}
            }
        }
        /* a scope that went below its base ends here; one that never opened ends at its line */
        for o in stack.iter_mut() {
            if !o.opened && depth > o.base {
                o.opened = true;
            }
        }
        while let Some(top) = stack.last_mut() {
            if top.opened && depth <= top.base {
                defs[top.def].3 = n;
                stack.pop();
            } else if !top.opened && (top.age >= 3 || (has_semicolon && new_here.contains(&top.def))) {
                stack.pop();
            } else {
                top.age += 1;
                break;
            }
        }
    }
    for o in stack {
        defs[o.def].3 = n;
    }
    FileScan { defs, calls, lines: n }
}

/* ---------- the whole clone ---------- */

fn indexable(rel: &str, root: &Path) -> bool {
    let lower = rel.to_ascii_lowercase();
    let ext_ok = [".ts", ".js", ".mjs", ".cjs", ".rs"].iter().any(|e| lower.ends_with(e));
    if !ext_ok || lower.ends_with(".min.js") {
        return false;
    }
    let skip_dirs = ["node_modules/", "LMexpress/engine/bundle/", "LMexpress/vendor/", "agario/", "quarantine/", "target/"];
    if skip_dirs.iter().any(|d| rel.starts_with(d) || rel.contains(&format!("/{d}"))) {
        return false;
    }
    /* generated classic JS next to its TypeScript source */
    for js in [".js", ".mjs", ".cjs"] {
        if let Some(stem) = rel.strip_suffix(js) {
            if root.join(format!("{stem}.ts")).exists() {
                return false;
            }
        }
    }
    true
}

pub fn load_en(root: &Path) -> HashMap<Box<str>, Box<str>> {
    let mut en = HashMap::new();
    let Ok(dir) = fs::read_dir(root.join("developers/i18n/src")) else { return en };
    let mut paths: Vec<_> = dir.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "json")).collect();
    paths.sort();
    for p in paths {
        let Ok(text) = fs::read_to_string(&p) else { continue };
        let Ok(serde_json::Value::Object(map)) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        for (k, v) in map {
            if let Some(s) = v.get("en").and_then(|x| x.as_str()) {
                en.insert(k.into_boxed_str(), s.into());
            }
        }
    }
    en.shrink_to_fit();
    en
}

pub fn build(root: &Path, head: String) -> Snapshot {
    let mut snap = Snapshot { head, ..Default::default() };
    snap.built_unix = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut call_names: HashMap<String, u32> = HashMap::new();
    let mut call_name_list: Vec<String> = Vec::new();
    let mut raw_edges: Vec<(u32, u32, u32)> = Vec::new();

    let walker = ignore::WalkBuilder::new(root)
        .hidden(false)
        .follow_links(false)
        .filter_entry(|e| e.file_name() != ".git" && e.file_name() != "node_modules")
        .build();
    let mut rels: Vec<String> = walker
        .flatten()
        .filter(|e| e.file_type().is_some_and(|t| t.is_file()))
        .map(|e| repo::rel_of(root, e.path()))
        .filter(|rel| indexable(rel, root))
        .collect();
    rels.sort();

    for rel in rels {
        let path = root.join(&rel);
        let Ok(meta) = fs::metadata(&path) else { continue };
        if meta.len() > MAX_INDEX_BYTES {
            continue;
        }
        let Ok(text) = repo::read_text(&path) else { continue };
        if snap.settings_file.is_none() && rel.ends_with(".ts") && text.contains("var LM_SETTINGS_SCHEMA") {
            snap.settings_file = Some(rel.clone());
        }
        if snap.hotkeys_file.is_none() && rel.ends_with(".ts") && text.contains("hotkeysCommand = {") && text.contains("defaultKey:") {
            snap.hotkeys_file = Some(rel.clone());
        }
        let scan = scan_source(&text, rel.ends_with(".rs"), true);
        drop(text);
        let file_id = snap.files.len() as u32;
        snap.files.push(rel.into_boxed_str());
        let top = snap.syms.len() as u32;
        let top_name = intern(&mut snap, "(top level)");
        snap.syms.push(Sym { name: top_name, file: file_id, line: 1, end: scan.lines.max(1), kind: Kind::TopLevel });
        let first = snap.syms.len() as u32;
        for (name, kind, line, end) in &scan.defs {
            let id = intern(&mut snap, name);
            snap.syms.push(Sym { name: id, file: file_id, line: *line, end: *end, kind: *kind });
        }
        for (owner, name, line) in scan.calls {
            let caller = owner.map(|d| first + d as u32).unwrap_or(top);
            let cid = match call_names.get(&name) {
                Some(&c) => c,
                None => {
                    let c = call_name_list.len() as u32;
                    call_name_list.push(name.clone());
                    call_names.insert(name, c);
                    c
                }
            };
            raw_edges.push((caller, cid, line));
        }
    }
    drop(call_names);
    /* keep calls to names that are defined somewhere */
    let map: Vec<Option<u32>> = call_name_list.iter().map(|n| snap.name_ids.get(n.as_str()).copied()).collect();
    drop(call_name_list);
    let mut edges: Vec<Edge> = raw_edges
        .into_iter()
        .filter_map(|(caller, cid, line)| map[cid as usize].map(|callee| Edge { caller, callee, line }))
        .collect();
    drop(map);
    /* syms are already in (file, line) order since files and lines were scanned in order;
     * a stable sort keeps the edge caller indexes valid */
    debug_assert!(snap.syms.windows(2).all(|w| (w[0].file, w[0].line) <= (w[1].file, w[1].line)));
    edges.sort_by_key(|e| (e.callee, e.caller));
    edges.shrink_to_fit();
    let mut by_caller = edges.clone();
    by_caller.sort_by_key(|e| (e.caller, e.line));
    snap.by_callee = edges;
    snap.by_caller = by_caller;
    let mut by_name: Vec<u32> = (0..snap.syms.len() as u32).collect();
    by_name.sort_by_key(|&i| snap.syms[i as usize].name);
    snap.by_name = by_name;
    snap.syms.shrink_to_fit();
    snap.files.shrink_to_fit();
    snap.names.shrink_to_fit();
    snap.name_ids.shrink_to_fit();
    snap.en = load_en(root);
    snap
}

fn intern(snap: &mut Snapshot, name: &str) -> u32 {
    if let Some(&id) = snap.name_ids.get(name) {
        return id;
    }
    let id = snap.names.len() as u32;
    snap.names.push(name.into());
    snap.name_ids.insert(name.into(), id);
    id
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_strings_comments_and_regex() {
        let mut m = Masker::default();
        let mut check = |src: &str, want: &str| {
            let got = m.mask(src);
            assert_eq!(got.len(), src.len(), "{src}");
            assert_eq!(got.trim_end(), want, "{src}");
        };
        check("a('x{', \"}\") // f() {", "a('  ', \" \")");
        check("var r = /[{]/g; b()", "var r = /   /g; b()");
        check("x /* c() */ y", "x           y");
        check("p = `a ${b}", "p = `");
        check("c` + d()", " ` + d()");
        check("q = a / b; c()", "q = a / b; c()");
        check("s = 'é{'; t()", "s = '   '; t()");
    }

    #[test]
    fn finds_definitions_ranges_and_calls() {
        let src = "\
function alpha(x) {
    beta(x);
    if (x) { gamma(); }
}
class Box {
    open(a: number): void {
        alpha(a);
    }
}
var obj = {
    run: function () { beta(); },
};
const arrow = (a) => alpha(a);
application.later = function () {
    alpha(1);
};
function beta() {}
function gamma() { return 'function fake() {'; }
";
        let s = scan_source(src, false, true);
        let names: Vec<(&str, Kind, u32, u32)> = s.defs.iter().map(|(n, k, l, e)| (n.as_str(), *k, *l, *e)).collect();
        assert!(names.contains(&("alpha", Kind::Function, 1, 4)), "{names:?}");
        assert!(names.contains(&("Box", Kind::Class, 5, 9)), "{names:?}");
        assert!(names.contains(&("open", Kind::Method, 6, 8)), "{names:?}");
        assert!(names.contains(&("obj", Kind::Variable, 10, 12)), "{names:?}");
        assert!(names.contains(&("run", Kind::Method, 11, 11)), "{names:?}");
        assert!(names.contains(&("arrow", Kind::Function, 13, 13)), "{names:?}");
        assert!(names.contains(&("later", Kind::Function, 14, 16)), "{names:?}");
        assert!(!names.iter().any(|d| d.0 == "fake"), "{names:?}");
        let called_from = |caller: &str| -> Vec<&str> {
            let i = s.defs.iter().position(|d| d.0 == caller).unwrap();
            s.calls.iter().filter(|c| c.0 == Some(i)).map(|c| c.1.as_str()).collect()
        };
        assert_eq!(called_from("alpha"), vec!["beta", "gamma"]);
        assert_eq!(called_from("open"), vec!["alpha"]);
        assert_eq!(called_from("later"), vec!["alpha"]);
    }

    #[test]
    fn finds_rust_items() {
        let src = "pub struct S<'a> { x: &'a str }\nimpl S<'_> {\n    pub fn new() -> Self { helper('{') }\n}\nfn helper(c: char) {}\n";
        let s = scan_source(src, true, true);
        let names: Vec<&str> = s.defs.iter().map(|d| d.0.as_str()).collect();
        assert_eq!(names, vec!["S", "new", "helper"]);
        assert!(s.calls.iter().any(|c| c.1 == "helper"));
    }
}
