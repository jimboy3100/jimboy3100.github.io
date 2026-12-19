//! Player tools: settings, hotkeys, install steps and feature lookups, read from the
//! current source files at query time.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::OnceLock;

use regex::Regex;
use serde_json::{json, Value};

use crate::index::{Kind, Snapshot};
use crate::repo;

const INSTALL_PAGE: &str = "index.html";
const USERSCRIPT: &str = "LMexpress/LMexpress.user.js";

fn re(cell: &'static OnceLock<Regex>, pat: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pat).unwrap())
}

fn read_rel(root: &Path, rel: &str) -> Result<String, String> {
    let p = repo::safe_path(root, rel).map_err(|e| format!("{rel}: {e}"))?;
    repo::read_text(&p).map_err(|e| format!("{rel}: {e}"))
}

/// Comment text of `/* */` and `//` lines.
fn comment_body(t: &str) -> &str {
    t.trim_start_matches("/**")
        .trim_start_matches("/*")
        .trim_start_matches("//")
        .trim_start_matches('*')
        .trim_end_matches("*/")
        .trim()
}

fn is_comment_line(t: &str) -> bool {
    t.starts_with("/*") || t.starts_with('*') || t.starts_with("//")
}

/// The comment block right above line index `i`.
fn comment_above(lines: &[&str], i: usize) -> String {
    let mut parts = Vec::new();
    let mut j = i;
    while j > 0 {
        let t = lines[j - 1].trim();
        if !is_comment_line(t) {
            break;
        }
        parts.push(comment_body(t).to_string());
        j -= 1;
        if t.starts_with("/*") {
            break;
        }
    }
    parts.reverse();
    parts.retain(|p| !p.is_empty());
    parts.join(" ")
}

fn matches(q: &str, fields: &[&str]) -> bool {
    let q = q.to_lowercase();
    let compact: String = q.chars().filter(|c| c.is_alphanumeric()).collect();
    fields.iter().any(|f| {
        let f = f.to_lowercase();
        f.contains(&q) || (!compact.is_empty() && f.chars().filter(|c| c.is_alphanumeric()).collect::<String>().contains(&compact))
    })
}

/* ---------- settings ---------- */

pub struct Setting {
    pub key: String,
    pub default: String,
    pub line: usize,
    pub note: String,
    pub section: String,
    pub alias_of: String,
    pub range: Option<Vec<String>>,
    pub choices: Vec<(String, String)>,
    pub label: String,
}

impl Setting {
    pub fn to_json(&self, file: &str) -> Value {
        let mut v = json!({ "key": self.key, "label": self.label, "default": self.default, "section": self.section });
        if let Some(r) = &self.range {
            v["range"] = json!({ "min": r.first(), "max": r.get(1), "step": r.get(2) });
        }
        if !self.choices.is_empty() {
            v["choices"] = Value::Array(self.choices.iter().map(|(val, label)| json!({ "value": val, "label": label })).collect());
        }
        if !self.alias_of.is_empty() {
            v["copy_of"] = json!(self.alias_of);
        }
        if !self.note.is_empty() {
            v["code_comment"] = json!(self.note);
        }
        v["source"] = json!(format!("{file}:{}", self.line));
        v
    }
}

/// Settings from `defaultmapsettings` (defaults) and `LM_SETTINGS_SCHEMA` (section, range, choices).
pub fn parse_settings(text: &str, en: &dyn Fn(&str) -> Option<String>) -> Vec<Setting> {
    static KEYVAL: OnceLock<Regex> = OnceLock::new();
    static OWNER: OnceLock<Regex> = OnceLock::new();
    static ALIAS: OnceLock<Regex> = OnceLock::new();
    static RANGE: OnceLock<Regex> = OnceLock::new();
    static CHOICES: OnceLock<Regex> = OnceLock::new();
    static MENU: OnceLock<Regex> = OnceLock::new();
    static PAIR: OnceLock<Regex> = OnceLock::new();
    let keyval = re(&KEYVAL, r"^([A-Za-z_$][\w$]*)\s*:\s*(.*)$");
    let lines: Vec<&str> = text.lines().collect();
    let mut out: Vec<Setting> = Vec::new();

    if let Some(start) = lines.iter().position(|l| l.contains("var defaultmapsettings")) {
        let mut i = start + 1;
        let mut in_comment = false;
        while i < lines.len() {
            let t = lines[i].trim();
            if in_comment {
                in_comment = !t.contains("*/");
                i += 1;
                continue;
            }
            if t.starts_with("};") || t == "}" {
                break;
            }
            if t.starts_with("/*") {
                in_comment = !t.contains("*/");
                i += 1;
                continue;
            }
            if let Some(c) = keyval.captures(t) {
                let key = c[1].to_string();
                let mut value = c[2].to_string();
                let mut inline = String::new();
                if let Some(p) = value.find("/*") {
                    inline = comment_body(&value[p..]).to_string();
                    value.truncate(p);
                }
                if let Some(p) = value.find(" //") {
                    inline = comment_body(&value[p + 1..]).to_string();
                    value.truncate(p);
                }
                let mut value = value.trim().trim_end_matches(',').trim().to_string();
                let line = i + 1;
                /* a multi-line array or object default */
                if value.ends_with('[') || value.ends_with('{') {
                    let mut depth: i32 = value.matches(['[', '{']).count() as i32 - value.matches([']', '}']).count() as i32;
                    while depth > 0 && i + 1 < lines.len() && value.len() < 300 {
                        i += 1;
                        let more = lines[i].trim();
                        depth += more.matches(['[', '{']).count() as i32 - more.matches([']', '}']).count() as i32;
                        value.push(' ');
                        value.push_str(more);
                    }
                    value = value.trim_end_matches(',').to_string();
                }
                if !key.starts_with('_') {
                    let label = en(&format!("settings.{key}")).unwrap_or_default();
                    let above = comment_above(&lines, line - 1);
                    let note = match (above.is_empty(), inline.is_empty()) {
                        (_, true) => above,
                        (true, false) => inline,
                        (false, false) => format!("{above} {inline}"),
                    };
                    out.push(Setting {
                        note,
                        key,
                        default: value,
                        line,
                        section: String::new(),
                        alias_of: String::new(),
                        range: None,
                        choices: vec![],
                        label,
                    });
                }
            }
            i += 1;
        }
    }

    if let Some(start) = lines.iter().position(|l| l.contains("var LM_SETTINGS_SCHEMA")) {
        let owner = re(&OWNER, r"\bowner:\s*'([^']*)'");
        let alias = re(&ALIAS, r"\balias:\s*'([^']*)'");
        let range = re(&RANGE, r"\brange:\s*\[([^\]]*)\]");
        let choices = re(&CHOICES, r"\bchoices:\s*\[([^\]]*)\]");
        let menu = re(&MENU, r"\bmenu:\s*\{([^}]*)\}");
        let pair = re(&PAIR, r"'?([\w$-]+)'?\s*:\s*'([^']+)'");
        let by_key: BTreeMap<String, usize> = out.iter().enumerate().map(|(i, s)| (s.key.clone(), i)).collect();
        for t in lines.iter().skip(start + 1) {
            let t = t.trim();
            if t.starts_with("});") {
                break;
            }
            let Some(c) = keyval.captures(t) else { continue };
            let Some(&idx) = by_key.get(&c[1]) else { continue };
            let body = &c[2];
            let s = &mut out[idx];
            if let Some(m) = owner.captures(body) {
                s.section = m[1].to_string();
            }
            if let Some(m) = alias.captures(body) {
                s.alias_of = m[1].to_string();
            }
            if let Some(m) = range.captures(body) {
                s.range = Some(m[1].split(',').map(|x| x.trim().to_string()).collect());
            }
            let labels: BTreeMap<String, String> = menu
                .captures(body)
                .map(|m| pair.captures_iter(&m[1]).map(|p| (p[1].to_string(), en(&p[2]).unwrap_or_default())).collect())
                .unwrap_or_default();
            if let Some(m) = choices.captures(body) {
                s.choices = m[1]
                    .split(',')
                    .map(|x| x.trim().trim_matches('\'').trim_matches('"').to_string())
                    .filter(|x| !x.is_empty())
                    .map(|v| {
                        let l = labels.get(&v).cloned().unwrap_or_default();
                        (v, l)
                    })
                    .collect();
            }
        }
    }
    out
}

pub fn features(snap: &Snapshot, root: &Path, query: Option<&str>, section: Option<&str>, limit: usize) -> Result<String, String> {
    let file = snap.settings_file.clone().ok_or("the settings definitions (LM_SETTINGS_SCHEMA) were not found; use search")?;
    let text = read_rel(root, &file)?;
    let en = |k: &str| snap.en.get(k).map(|s| s.to_string());
    let all = parse_settings(&text, &en);
    let query = query.map(str::trim).filter(|q| !q.is_empty());
    let section = section.map(str::trim).filter(|q| !q.is_empty());
    if query.is_none() && section.is_none() {
        let mut sections: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for s in &all {
            sections.entry(if s.section.is_empty() { "other".into() } else { s.section.clone() }).or_default().push(s.key.clone());
        }
        let list: Vec<Value> = sections.into_iter().map(|(k, v)| json!({ "section": k, "count": v.len(), "keys": v })).collect();
        return Ok(json!({
            "source": file,
            "total": all.len(),
            "sections": list,
            "next": "call features with query (a word from the label or key) or section to get labels, defaults, ranges and choices"
        })
        .to_string());
    }
    let hits: Vec<Value> = all
        .iter()
        .filter(|s| section.is_none_or(|sec| s.section.to_lowercase().contains(&sec.to_lowercase())))
        .filter(|s| query.is_none_or(|q| matches(q, &[&s.key, &s.label, &s.note])))
        .take(limit)
        .map(|s| s.to_json(&file))
        .collect();
    Ok(json!({ "source": file, "matches": hits.len(), "settings": hits }).to_string())
}

/* ---------- hotkeys ---------- */

pub struct Hotkey {
    pub id: String,
    pub label: String,
    pub default_key: String,
    pub kind: String,
    pub note: String,
    pub line: usize,
}

pub fn parse_hotkeys(text: &str, en: &dyn Fn(&str) -> Option<String>) -> Vec<Hotkey> {
    static START: OnceLock<Regex> = OnceLock::new();
    static LABEL: OnceLock<Regex> = OnceLock::new();
    static CHAT: OnceLock<Regex> = OnceLock::new();
    static DEFKEY: OnceLock<Regex> = OnceLock::new();
    static TYPE: OnceLock<Regex> = OnceLock::new();
    let start = re(&START, r#"^\s*['"](hk-[A-Za-z0-9_-]+)['"]\s*:\s*\{"#);
    let label = re(&LABEL, r#"lmT\(\s*['"]([^'"]+)['"]"#);
    let chat = re(&CHAT, r#"chatCommand\[\s*['"](comm\d+)['"]\s*\]"#);
    let defkey = re(&DEFKEY, r#"\bdefaultKey:\s*['"]([^'"]*)['"]"#);
    let kind = re(&TYPE, r#"\btype:\s*['"](\w+)['"]"#);
    let lines: Vec<&str> = text.lines().collect();
    let starts: Vec<usize> = lines.iter().enumerate().filter(|(_, l)| start.is_match(l)).map(|(i, _)| i).collect();
    let mut out = Vec::new();
    for (n, &i) in starts.iter().enumerate() {
        let end = starts.get(n + 1).copied().unwrap_or(lines.len()).min(i + 80);
        let seg = lines[i..end].join("\n");
        let id = start.captures(lines[i]).unwrap()[1].to_string();
        let label_text = if let Some(c) = label.captures(&seg) {
            en(&c[1]).unwrap_or_default()
        } else if let Some(c) = chat.captures(&seg) {
            format!("Chat command {} (its text is set in the chat commands)", c[1].trim_start_matches("comm"))
        } else {
            String::new()
        };
        out.push(Hotkey {
            id,
            label: label_text,
            default_key: defkey.captures(&seg).map(|c| c[1].to_string()).unwrap_or_default(),
            kind: kind.captures(&seg).map(|c| c[1].to_string()).unwrap_or_default(),
            note: comment_above(&lines, i),
            line: i + 1,
        });
    }
    out
}

pub fn hotkeys(snap: &Snapshot, root: &Path, query: Option<&str>) -> Result<String, String> {
    let file = snap.hotkeys_file.clone().ok_or("the hotkey definitions (hotkeysCommand) were not found; use search")?;
    let text = read_rel(root, &file)?;
    let en = |k: &str| snap.en.get(k).map(|s| s.to_string());
    let all = parse_hotkeys(&text, &en);
    let query = query.map(str::trim).filter(|q| !q.is_empty());
    let list: Vec<Value> = all
        .iter()
        .filter(|h| query.is_none_or(|q| matches(q, &[&h.id, &h.label, &h.note, &h.default_key])))
        .map(|h| {
            let mut v = json!({
                "id": h.id,
                "label": h.label,
                "default_key": if h.default_key.is_empty() { "(none)" } else { &h.default_key },
                "type": h.kind,
                "source": format!("{file}:{}", h.line),
            });
            if !h.note.is_empty() {
                v["code_comment"] = json!(h.note);
            }
            v
        })
        .collect();
    Ok(json!({
        "source": file,
        "count": list.len(),
        "note": "default keys; players rebind them in the Hotkeys window",
        "hotkeys": list
    })
    .to_string())
}

/* ---------- install ---------- */

pub fn html_to_text(html: &str, base: &str) -> String {
    static HIDDEN: OnceLock<Regex> = OnceLock::new();
    static LINK: OnceLock<Regex> = OnceLock::new();
    static INPUT: OnceLock<Regex> = OnceLock::new();
    static BLOCK: OnceLock<Regex> = OnceLock::new();
    static TAG: OnceLock<Regex> = OnceLock::new();
    static SPACES: OnceLock<Regex> = OnceLock::new();
    let hidden = re(&HIDDEN, r"<(span|div|p)[^>]*\shidden[\s>][^<]*</(span|div|p)>");
    let link = re(&LINK, r#"(?s)<a\s[^>]*?href="([^"]*)"[^>]*>(.*?)</a>"#);
    let input = re(&INPUT, r#"<input[^>]*\svalue="([^"]*)"[^>]*>"#);
    let block = re(&BLOCK, r"(?i)<(h[1-6]|p|li|article|details|summary|br|div class=.lm-install-step)[^>]*>");
    let tag = re(&TAG, r"<[^>]+>");
    let spaces = re(&SPACES, r"[ \t]+");
    let s = hidden.replace_all(html, "");
    let s = link.replace_all(&s, |c: &regex::Captures| {
        let href = &c[1];
        let full = if href.starts_with('/') { format!("{base}{href}") } else { href.to_string() };
        format!("[{}]({})", &c[2], full)
    });
    let s = input.replace_all(&s, " $1 ");
    let s = block.replace_all(&s, "\n");
    let s = tag.replace_all(&s, " ");
    let s = s
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ");
    let s = spaces.replace_all(&s, " ");
    let mut out = String::new();
    for l in s.lines().map(str::trim).filter(|l| !l.is_empty()) {
        out.push_str(l);
        out.push('\n');
    }
    out
}

pub fn install(root: &Path) -> Result<String, String> {
    let base = read_rel(root, "CNAME").map(|c| format!("https://{}", c.trim())).unwrap_or_else(|_| "https://www.legendmod.ml".into());
    let page = read_rel(root, INSTALL_PAGE)?;
    let lines: Vec<&str> = page.lines().collect();
    let mut out = String::new();
    match lines.iter().position(|l| l.contains("id=\"lm-install\"")) {
        Some(a) => {
            let alt = lines.iter().skip(a).position(|l| l.contains("id=\"lm-alternatives\"")).map(|p| a + p);
            let b = match alt {
                Some(x) => lines.iter().skip(x).position(|l| l.contains("</section>")).map(|p| x + p).unwrap_or(x + 12).min(x + 12),
                None => (a + 20).min(lines.len() - 1),
            };
            out.push_str(&format!("Install guide, from {INSTALL_PAGE} lines {}-{} (shown at {base}/#lm-install):\n\n", a + 1, b + 1));
            out.push_str(&html_to_text(&lines[a..=b].join("\n"), &base));
        }
        None => out.push_str(&format!("The install section (id=\"lm-install\") was not found in {INSTALL_PAGE}; use search for 'lm-install'.\n")),
    }
    if let Ok(us) = read_rel(root, USERSCRIPT) {
        out.push_str(&format!("\nMain userscript header ({USERSCRIPT}, install link {base}/{USERSCRIPT}):\n"));
        for l in us.lines().take(80) {
            let t = l.trim();
            if t.starts_with("// ==/UserScript==") {
                break;
            }
            if let Some(rest) = t.strip_prefix("// @") {
                let key = rest.split_whitespace().next().unwrap_or("");
                if ["name", "version", "description", "match", "downloadURL", "updateURL", "run-at"].contains(&key) {
                    out.push_str(&format!("@{rest}\n"));
                }
            }
        }
    }
    Ok(out)
}

/* ---------- explain_feature ---------- */

fn camel(words: &[&str]) -> String {
    let mut s = String::new();
    for (i, w) in words.iter().enumerate() {
        let w = w.to_lowercase();
        if i == 0 {
            s.push_str(&w);
        } else {
            let mut c = w.chars();
            if let Some(f) = c.next() {
                s.extend(f.to_uppercase());
                s.push_str(c.as_str());
            }
        }
    }
    s
}

fn skip_for_explain(rel: &str) -> bool {
    rel.starts_with("developers/") || rel.starts_with("languages/") || rel.ends_with(".d.ts") || rel.starts_with("knowledge/")
}

pub fn explain_feature(snap: &Snapshot, root: &Path, name: &str, max_sections: usize) -> Result<String, String> {
    let name = name.trim();
    if name.len() < 2 {
        return Err("give a feature name, for example 'double split', 'full map' or '3D cells'".into());
    }
    let words: Vec<&str> = name.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    let compact: String = words.concat().to_lowercase();
    let lower = name.to_lowercase();

    /* UI texts that name the feature */
    let mut texts: Vec<(&str, &str)> = snap
        .en
        .iter()
        .filter(|(k, v)| {
            let v = v.to_lowercase();
            let kc = k.to_lowercase().replace(['-', '_'], "");
            (v.contains(&lower) && v.len() < 400) || kc.contains(&compact)
        })
        .map(|(k, v)| (&**k, &**v))
        .collect();
    texts.sort_by_key(|(k, v)| (!k.starts_with("settings."), v.len()));
    texts.truncate(12);

    /* identifiers to look for in code: the feature as camelCase and the keys of its texts */
    let mut terms: Vec<String> = vec![camel(&words)];
    for (k, _) in &texts {
        if let Some(last) = k.rsplit('.').next() {
            let last = last.to_string();
            if last.len() > 3 && !terms.contains(&last) {
                terms.push(last);
            }
        }
    }
    terms.retain(|t| t.len() >= 3);
    terms.truncate(8);

    let mut out = format!("Feature lookup for \"{name}\" (repository HEAD {}).\n", &snap.head[..snap.head.len().min(10)]);
    if !texts.is_empty() {
        out.push_str("\nUI texts (English, developers/i18n/src):\n");
        for (k, v) in &texts {
            out.push_str(&format!("- {k}: {}\n", repo::cut_line(&v.replace('\n', " "))));
        }
    }

    /* settings and hotkeys with these words */
    let en = |k: &str| snap.en.get(k).map(|s| s.to_string());
    if let Some(f) = &snap.settings_file {
        if let Ok(t) = read_rel(root, f) {
            let hits: Vec<Value> = parse_settings(&t, &en)
                .iter()
                .filter(|s| matches(name, &[&s.key, &s.label]) || terms.iter().any(|x| x == &s.key))
                .take(8)
                .map(|s| s.to_json(f))
                .collect();
            if !hits.is_empty() {
                out.push_str(&format!("\nSettings:\n{}\n", Value::Array(hits)));
            }
        }
    }
    if let Some(f) = &snap.hotkeys_file {
        if let Ok(t) = read_rel(root, f) {
            let hits: Vec<String> = parse_hotkeys(&t, &en)
                .iter()
                .filter(|h| matches(name, &[&h.id, &h.label]) || terms.iter().any(|x| h.id.trim_start_matches("hk-") == x))
                .take(8)
                .map(|h| format!("- {} \"{}\" default key {} ({f}:{})", h.id, h.label, if h.default_key.is_empty() { "(none)" } else { &h.default_key }, h.line))
                .collect();
            if !hits.is_empty() {
                out.push_str(&format!("\nHotkeys:\n{}\n", hits.join("\n")));
            }
        }
    }

    /* files named after the feature */
    let files: Vec<&str> = snap
        .files
        .iter()
        .map(|f| &**f)
        .filter(|f| !skip_for_explain(f) && f.rsplit('/').next().is_some_and(|b| b.to_lowercase().replace(['-', '_'], "").contains(&compact)))
        .take(10)
        .collect();
    if !files.is_empty() {
        out.push_str(&format!("\nFiles named after it: {}\n", files.join(", ")));
    }

    /* code: definitions with these names first, then the places that use the keys */
    let mut sections: Vec<(String, usize, usize)> = Vec::new();
    for t in &terms {
        for d in snap.defs(t) {
            let f = snap.file(d.file);
            if skip_for_explain(f) || d.kind == Kind::Variable {
                continue;
            }
            let end = (d.end as usize).min(d.line as usize + 60);
            sections.push((f.to_string(), d.line as usize, end));
        }
    }
    let needles: Vec<String> = terms.iter().map(|t| t.to_string()).collect();
    let mut per_file: BTreeMap<String, usize> = BTreeMap::new();
    'files: for f in snap.files.iter() {
        if sections.len() >= max_sections * 2 {
            break;
        }
        if skip_for_explain(f) || !(f.ends_with(".ts") || f.ends_with(".js")) {
            continue;
        }
        let Ok(p) = repo::safe_path(root, f) else { continue };
        let Ok(text) = repo::read_text(&p) else { continue };
        if !needles.iter().any(|n| text.contains(n.as_str())) {
            continue;
        }
        for (i, l) in text.lines().enumerate() {
            if needles.iter().any(|n| l.contains(n.as_str())) {
                let c = per_file.entry(f.to_string()).or_default();
                if *c >= 2 {
                    continue 'files;
                }
                *c += 1;
                sections.push((f.to_string(), (i + 1).saturating_sub(6).max(1), i + 1 + 14));
            }
        }
    }
    /* merge overlapping ranges of a file, keep the first max_sections */
    let mut merged: Vec<(String, usize, usize)> = Vec::new();
    for s in sections {
        if let Some(m) = merged.iter_mut().find(|m| m.0 == s.0 && s.1 <= m.2 + 1 && s.2 + 1 >= m.1) {
            m.1 = m.1.min(s.1);
            m.2 = m.2.max(s.2).min(m.1 + 80);
            continue;
        }
        merged.push(s);
    }
    merged.truncate(max_sections);
    if merged.is_empty() {
        out.push_str("\nNo code matched. Try other words, or search with a setting or hotkey key.\n");
    } else {
        out.push_str(&format!("\nCode ({} sections; identifiers looked for: {}):\n", merged.len(), terms.join(", ")));
        for (f, a, b) in merged {
            let Ok(p) = repo::safe_path(root, &f) else { continue };
            let Ok(text) = repo::read_text(&p) else { continue };
            let s = repo::slice_lines(&text, a, Some(b));
            out.push_str(&format!("\n--- {f} lines {}-{} ---\n{}", s.first, s.last, s.text));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_settings_and_schema() {
        let src = "var defaultmapsettings: X = {\n    /* the zoom */\n    autoZoom: true,\n    fpsLimit: 60, /* frames */\n    mode: 'a',\n    _hidden: 1,\n    list: [\n        1, 2\n    ],\n    FacebookIDs: ''\n};\nvar LM_SETTINGS_SCHEMA = Object.freeze({\n    autoZoom: { owner: 'camera', consumers: ['x'] },\n    fpsLimit: { owner: 'graphics', range: [0, 240, 10], consumers: ['y'] },\n    mode: { owner: 'graphics', choices: ['a', 'b'], menu: { a: 'settings.modeA', b: 'settings.modeB' } },\n});\n";
        let en = |k: &str| match k {
            "settings.autoZoom" => Some("Auto zoom".to_string()),
            "settings.modeA" => Some("Mode A".to_string()),
            _ => None,
        };
        let s = parse_settings(src, &en);
        let keys: Vec<&str> = s.iter().map(|x| x.key.as_str()).collect();
        assert_eq!(keys, vec!["autoZoom", "fpsLimit", "mode", "list", "FacebookIDs"]);
        assert_eq!(s[0].label, "Auto zoom");
        assert_eq!(s[0].note, "the zoom");
        assert_eq!(s[0].section, "camera");
        assert_eq!(s[0].line, 3);
        assert_eq!(s[1].range.as_ref().unwrap(), &vec!["0".to_string(), "240".into(), "10".into()]);
        assert_eq!((s[1].default.as_str(), s[1].note.as_str()), ("60", "frames"));
        assert_eq!(s[2].default, "'a'");
        assert_eq!(s[2].choices[0], ("a".to_string(), "Mode A".to_string()));
        assert_eq!(s[3].default, "[ 1, 2 ]");
    }

    #[test]
    fn parses_hotkeys() {
        let src = "hotkeysCommand = {\n    'hk-feed': {\n        get label() { return lmT('settings.hk-feed'); },\n        defaultKey: 'W',\n        type: 'normal'\n    },\n    /* no key by default */\n    'hk-line': {\n        get label() {\n            return lmT('settings.hk-line');\n        },\n        defaultKey: '',\n        type: 'special'\n    },\n    'hk-comm2': {\n        get label() { return chatCommand['comm2']; },\n        defaultKey: '2',\n        type: 'command'\n    },\n};\n";
        let en = |k: &str| (k == "settings.hk-feed").then(|| "Feed".to_string());
        let h = parse_hotkeys(src, &en);
        assert_eq!(h.len(), 3);
        assert_eq!((h[0].id.as_str(), h[0].label.as_str(), h[0].default_key.as_str(), h[0].kind.as_str()), ("hk-feed", "Feed", "W", "normal"));
        assert_eq!((h[1].default_key.as_str(), h[1].note.as_str()), ("", "no key by default"));
        assert!(h[2].label.starts_with("Chat command 2"));
    }

    #[test]
    fn converts_install_html() {
        let html = r#"<div class="lm-install-step"><span class="step-badge">1</span><div><h3><span>Install Tampermonkey</span></h3><p>Choose &amp; go.</p><a class="x" href="/LMexpress/LMexpress.user.js"><span>Install</span></a><span id="ok" hidden data-i18n="x">Copied.</span><input readonly value="chrome://extensions/?id=abc"></div></div>"#;
        let t = html_to_text(html, "https://www.legendmod.ml");
        assert!(t.contains("Install Tampermonkey"), "{t}");
        assert!(t.contains("Choose & go."), "{t}");
        assert!(t.contains("(https://www.legendmod.ml/LMexpress/LMexpress.user.js)"), "{t}");
        assert!(t.contains("chrome://extensions/?id=abc"), "{t}");
        assert!(!t.contains("Copied."), "{t}");
    }
}
