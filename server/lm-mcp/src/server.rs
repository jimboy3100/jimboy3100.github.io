//! The MCP tools and prompts.

use std::sync::Arc;

use rmcp::{
    handler::server::{
        router::{prompt::PromptRouter, tool::ToolRouter},
        wrapper::Parameters,
    },
    model::{CallToolResult, ContentBlock, GetPromptResult, Implementation, PromptMessage, Role, ServerCapabilities, ServerConfig},
    prompt, prompt_handler, prompt_router, schemars, tool, tool_handler, tool_router, ErrorData, ServerHandler,
};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::index::Kind;
use crate::{player, repo, search, App};

/// Largest answer one tool call returns.
const MAX_RESPONSE: usize = 64 * 1024;

const INSTRUCTIONS: &str = "Legend Mod's live source code, read-only. Answers come from the current master branch of \
github.com/jimboy3100/jimboy3100.github.io (refreshed every few minutes), not from a written knowledge base: read the code \
through the tools and interpret it. Players: use install, features, hotkeys and explain_feature, and answer in game terms \
(see the legend-mod-guide prompt). Developers: use def, callers, callees, outline, search, read, recent_changes, issues and health \
(see the legend-mod-developer prompt). Never invent features, settings, keys or links the tools do not show.";

#[derive(Clone)]
pub struct LmMcp {
    app: Arc<App>,
    tool_router: ToolRouter<Self>,
    prompt_router: PromptRouter<Self>,
}

/* ---------- parameters ---------- */

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct FeaturesArgs {
    #[schemars(description = "Words from a setting's label or key, e.g. 'zoom', 'skins', 'fps'. Omit both query and section to list the sections and keys.")]
    pub query: Option<String>,
    #[schemars(description = "Only settings of this section (the schema's owner), e.g. 'graphics', 'camera'.")]
    pub section: Option<String>,
    #[schemars(description = "Most settings to return (default 60, at most 400).")]
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct QueryArg {
    #[schemars(description = "Optional filter: words from the label, id or default key, e.g. 'split', 'feed', 'Q'.")]
    pub query: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ExplainArgs {
    #[schemars(description = "The feature as a player names it, e.g. 'double split', 'full map', 'battle royale', '3D cells', 'multibox'.")]
    pub name: String,
    #[schemars(description = "Most code sections to return (default 6, at most 12).")]
    pub max_sections: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SearchArgs {
    #[schemars(description = "Text to find (literal unless regex is true).")]
    pub pattern: String,
    #[schemars(description = "Treat pattern as a regular expression (Rust regex syntax).")]
    pub regex: Option<bool>,
    #[schemars(description = "Match case exactly (default false).")]
    pub case_sensitive: Option<bool>,
    #[schemars(description = "Only under this repository directory or file, e.g. 'LMexpress/engine'.")]
    pub path: Option<String>,
    #[schemars(description = "Only files matching this glob, e.g. '*.ts' or '!developers/**'.")]
    pub glob: Option<String>,
    #[schemars(description = "Also search generated files (a .js next to its .ts, the core bundle, minified vendor code). Default false.")]
    pub include_generated: Option<bool>,
    #[schemars(description = "Most matching lines (default 50, at most 200).")]
    pub max_results: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ReadArgs {
    #[schemars(description = "File path relative to the repository root, e.g. 'LMexpress/engine/hotkeysCommand.ts'.")]
    pub path: String,
    #[schemars(description = "First line, 1-based (default 1).")]
    pub start_line: Option<usize>,
    #[schemars(description = "Last line (default: as far as the 400-line / 48 KB cap allows).")]
    pub end_line: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct PathArg {
    #[schemars(description = "File path relative to the repository root.")]
    pub path: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NameArgs {
    #[schemars(description = "Exact symbol name (function, method, class, variable or type), e.g. 'lmSettingValue'.")]
    pub name: String,
    #[schemars(description = "Most results (default 50, at most 300).")]
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ChangesArgs {
    #[schemars(description = "Number of commits (default 20, at most 100).")]
    pub limit: Option<usize>,
    #[schemars(description = "Only commits touching this path.")]
    pub path: Option<String>,
    #[schemars(description = "Only commits whose message contains this text, e.g. '#309'.")]
    pub grep: Option<String>,
    #[schemars(description = "List the files each commit changed (default false).")]
    pub files: Option<bool>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct IssuesArgs {
    #[schemars(description = "One issue by number, with its body and last three comments.")]
    pub number: Option<u64>,
    #[schemars(description = "open (default), closed or all.")]
    pub state: Option<String>,
    #[schemars(description = "Only issues with this label, e.g. 'bug' or 'in review'.")]
    pub label: Option<String>,
    #[schemars(description = "Only issues whose title or body contains this text.")]
    pub query: Option<String>,
    #[schemars(description = "Most issues (default 30, at most 100).")]
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct HealthArgs {
    #[schemars(description = "Days to cover (1 to 30, default 30).")]
    pub days: Option<u32>,
    #[schemars(description = "Only this Legend Mod version, e.g. '3.711'.")]
    pub build: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct PromptArgs {
    #[schemars(description = "The question to answer (optional).")]
    pub question: Option<String>,
}

/* ---------- helpers ---------- */

fn cap(mut s: String) -> String {
    if s.len() > MAX_RESPONSE {
        let mut end = MAX_RESPONSE;
        while !s.is_char_boundary(end) {
            end -= 1;
        }
        s.truncate(end);
        s.push_str("\n[answer cut at 64 KB: narrow the request]");
    }
    s
}

impl LmMcp {
    pub fn new(app: Arc<App>) -> Self {
        Self { app, tool_router: Self::tool_router(), prompt_router: Self::prompt_router() }
    }

    /// Runs blocking work off the async threads, a few at a time.
    async fn run<F>(&self, f: F) -> Result<CallToolResult, ErrorData>
    where
        F: FnOnce(&App) -> Result<String, String> + Send + 'static,
    {
        let app = self.app.clone();
        let _permit = self.app.heavy.acquire().await.map_err(|e| ErrorData::internal_error(e.to_string(), None))?;
        match tokio::task::spawn_blocking(move || f(&app)).await {
            Ok(Ok(text)) => Ok(CallToolResult::success(vec![ContentBlock::text(cap(text))])),
            Ok(Err(msg)) => Ok(CallToolResult::error(vec![ContentBlock::text(msg)])),
            Err(e) => Err(ErrorData::internal_error(e.to_string(), None)),
        }
    }
}

fn sym_json(app: &App, snap: &crate::index::Snapshot, s: &crate::index::Sym) -> Value {
    let file = snap.file(s.file);
    let mut v = json!({ "name": snap.name(s.name), "kind": s.kind.as_str(), "file": file, "line": s.line, "end_line": s.end });
    if s.kind != Kind::TopLevel {
        if let Ok(p) = repo::safe_path(&app.root, file) {
            if let Ok(t) = repo::read_text(&p) {
                if let Some(l) = t.lines().nth(s.line as usize - 1) {
                    v["signature"] = json!(repo::cut_line(l.trim()).chars().take(200).collect::<String>());
                }
            }
        }
    }
    v
}

/* ---------- tools ---------- */

#[tool_router]
impl LmMcp {
    #[tool(
        description = "Legend Mod settings read from the live settings definitions (defaultmapsettings and LM_SETTINGS_SCHEMA): key, English label, default, section, allowed range or choices, and the code comment. Without query or section: the list of sections and keys.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn features(&self, Parameters(a): Parameters<FeaturesArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            player::features(&snap, &app.root, a.query.as_deref(), a.section.as_deref(), a.limit.unwrap_or(60).clamp(1, 400))
        })
        .await
    }

    #[tool(
        description = "Every Legend Mod hotkey from the live hotkey definitions (hotkeysCommand): id, English label, default key, type and code comment. Optional filter.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn hotkeys(&self, Parameters(a): Parameters<QueryArg>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            player::hotkeys(&snap, &app.root, a.query.as_deref())
        })
        .await
    }

    #[tool(
        description = "How to install Legend Mod: the live install guide from the website source (steps, browser links, alternatives such as the extension and mobile apps) and the main userscript's header.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn install(&self) -> Result<CallToolResult, ErrorData> {
        self.run(|app| player::install(&app.root)).await
    }

    #[tool(
        description = "Find the code behind a feature named in player terms (e.g. 'double split', 'full map', 'battle royale', '3D cells'): its UI texts, matching settings and hotkeys, and the relevant code sections with file and line numbers, for you to read and explain.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn explain_feature(&self, Parameters(a): Parameters<ExplainArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            player::explain_feature(&snap, &app.root, &a.name, a.max_sections.unwrap_or(6).clamp(1, 12))
        })
        .await
    }

    #[tool(
        description = "Search the repository's text files (literal or regex), skipping generated files by default. Returns file, line and the matching line, at most 200 results.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn search(&self, Parameters(a): Parameters<SearchArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let o = search::Opts {
                pattern: &a.pattern,
                regex: a.regex.unwrap_or(false),
                case_sensitive: a.case_sensitive.unwrap_or(false),
                path: a.path.as_deref(),
                glob: a.glob.as_deref(),
                include_generated: a.include_generated.unwrap_or(false),
                max_results: a.max_results.unwrap_or(50),
            };
            search::search(&app.root, &o).map(|v| v.to_string())
        })
        .await
    }

    #[tool(
        description = "Read a repository file or a line range, with line numbers (at most 400 lines or 48 KB per call; continue with start_line).",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn read(&self, Parameters(a): Parameters<ReadArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let p = repo::safe_path(&app.root, &a.path).map_err(|e| format!("{}: {e}", a.path))?;
            let text = repo::read_text(&p).map_err(|e| format!("{}: {e}", a.path))?;
            let s = repo::slice_lines(&text, a.start_line.unwrap_or(1), a.end_line);
            let rel = repo::rel_of(&app.root, &p);
            let more = if s.truncated || s.last < s.total.min(a.end_line.unwrap_or(usize::MAX)) {
                format!(" (more: start_line={})", s.last + 1)
            } else {
                String::new()
            };
            Ok(format!("{rel} lines {}-{} of {}{more}\n{}", s.first, s.last, s.total, s.text))
        })
        .await
    }

    #[tool(
        description = "The symbols (functions, methods, classes, top-level variables, types) defined in one file, with line ranges.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn outline(&self, Parameters(a): Parameters<PathArg>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            let p = repo::safe_path(&app.root, &a.path).map_err(|e| format!("{}: {e}", a.path))?;
            let rel = repo::rel_of(&app.root, &p);
            let list: Vec<Value> = match snap.file_id(&rel) {
                Some(id) => snap
                    .outline(id)
                    .iter()
                    .filter(|s| s.kind != Kind::TopLevel)
                    .map(|s| json!([snap.name(s.name), s.kind.as_str(), s.line, s.end]))
                    .collect(),
                None => {
                    /* not in the index (generated or not code): scan it now */
                    let text = repo::read_text(&p).map_err(|e| format!("{rel}: {e}"))?;
                    let scan = crate::index::scan_source(&text, rel.ends_with(".rs"), false);
                    scan.defs.iter().map(|(n, k, l, e)| json!([n, k.as_str(), l, e])).collect()
                }
            };
            Ok(json!({ "file": rel, "columns": ["name", "kind", "line", "end_line"], "symbols": list }).to_string())
        })
        .await
    }

    #[tool(
        description = "Where a symbol is defined: file, line range, kind and signature line. Names are matched exactly; close names are suggested when nothing matches.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn def(&self, Parameters(a): Parameters<NameArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            let defs = snap.defs(a.name.trim());
            if defs.is_empty() {
                return Ok(json!({ "name": a.name, "definitions": [], "similar": snap.similar(a.name.trim(), 20) }).to_string());
            }
            let limit = a.limit.unwrap_or(50).clamp(1, 300);
            let list: Vec<Value> = defs.iter().take(limit).map(|s| sym_json(app, &snap, s)).collect();
            Ok(json!({ "name": a.name, "count": defs.len(), "definitions": list }).to_string())
        })
        .await
    }

    #[tool(
        description = "Who calls a symbol: each calling function (or a file's top level) with the line of the call. Matched by name, so same-named methods are merged.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn callers(&self, Parameters(a): Parameters<NameArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            let all = snap.callers(a.name.trim());
            let limit = a.limit.unwrap_or(50).clamp(1, 300);
            let list: Vec<Value> = all
                .iter()
                .take(limit)
                .map(|(s, line)| json!({ "caller": snap.name(s.name), "kind": s.kind.as_str(), "file": snap.file(s.file), "call_line": line }))
                .collect();
            let mut v = json!({ "name": a.name, "count": all.len(), "callers": list, "note": "name-based: calls of any symbol with this name" });
            if all.is_empty() && snap.defs(a.name.trim()).is_empty() {
                v["similar"] = json!(snap.similar(a.name.trim(), 20));
            }
            Ok(v.to_string())
        })
        .await
    }

    #[tool(
        description = "What a symbol calls: for each definition with this name, the defined functions it calls (with the line of the first call and where the callee is defined).",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn callees(&self, Parameters(a): Parameters<NameArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let snap = app.snap();
            let defs = snap.defs(a.name.trim());
            if defs.is_empty() {
                return Ok(json!({ "name": a.name, "definitions": [], "similar": snap.similar(a.name.trim(), 20) }).to_string());
            }
            let limit = a.limit.unwrap_or(50).clamp(1, 300);
            let list: Vec<Value> = defs
                .iter()
                .take(5)
                .map(|d| {
                    let calls: Vec<Value> = snap
                        .sym_index(d)
                        .map(|i| snap.callees_of(i))
                        .unwrap_or_default()
                        .into_iter()
                        .take(limit)
                        .map(|(callee, line)| {
                            let at: Vec<String> = snap.defs(snap.name(callee)).iter().take(3).map(|x| format!("{}:{}", snap.file(x.file), x.line)).collect();
                            json!({ "callee": snap.name(callee), "call_line": line, "defined_at": at })
                        })
                        .collect();
                    json!({ "definition": format!("{}:{}-{}", snap.file(d.file), d.line, d.end), "calls": calls })
                })
                .collect();
            Ok(json!({ "name": a.name, "definitions": list }).to_string())
        })
        .await
    }

    #[tool(
        description = "Recent commits on master (git log): short hash, date, author and subject, optionally filtered by path or message text, optionally with the changed files.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn recent_changes(&self, Parameters(a): Parameters<ChangesArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let n = format!("-n{}", a.limit.unwrap_or(20).clamp(1, 100));
            let mut args: Vec<String> = vec!["log".into(), n, "--date=short".into(), "--format=%h %ad %an: %s".into()];
            if a.files.unwrap_or(false) {
                args.push("--name-status".into());
            }
            if let Some(g) = a.grep.as_deref().map(str::trim).filter(|g| !g.is_empty()) {
                args.push("--fixed-strings".into());
                args.push(format!("--grep={g}"));
            }
            if let Some(p) = a.path.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
                let lex = repo::lexical_path(p).map_err(|e| format!("{p}: {e}"))?;
                args.push("--".into());
                args.push(lex.to_string_lossy().replace('\\', "/"));
            }
            let refs: Vec<&str> = args.iter().map(String::as_str).collect();
            let out = repo::git(&app.root, &refs)?;
            Ok(format!("HEAD {} (the server's clone keeps the last few hundred commits)\n{}", app.snap().head, if out.is_empty() { "no commits matched\n".into() } else { out }))
        })
        .await
    }

    #[tool(
        description = "Public GitHub issues of Legend Mod (cached up to 10 minutes): a list filtered by state, label or text, or one issue by number with its body and last comments.",
        annotations(read_only_hint = true, open_world_hint = true)
    )]
    async fn issues(&self, Parameters(a): Parameters<IssuesArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| {
            let v = match a.number {
                Some(n) => app.gh.one(n)?,
                None => app.gh.list(a.state.as_deref().unwrap_or("open"), a.label.as_deref(), a.query.as_deref(), a.limit.unwrap_or(30).clamp(1, 100))?,
            };
            Ok(v.to_string())
        })
        .await
    }

    #[tool(
        description = "How healthy recent Legend Mod versions are: per version and day the sessions, hours of use, freezes and world stalls, incidents by category and rates per 100 sessions (aggregate counts from opt-in diagnostics, cached about a minute; no identifiers).",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn health(&self, Parameters(a): Parameters<HealthArgs>) -> Result<CallToolResult, ErrorData> {
        self.run(move |app| app.health.summary(a.days.unwrap_or(30), a.build.as_deref())).await
    }
}

/* ---------- prompts ---------- */

const GUIDE: &str = "You are a Legend Mod game guide. Legend Mod is a free mod for Agar.io and compatible cell games \
(userscript, browser extension and mobile apps). Answer the player in game terms.

How to answer:
1. Work the answer out from the current code through the Legend Mod tools, not from memory: `install` for installation, \
`features` for settings (label, default, section, allowed values), `hotkeys` for keys and their default bindings, \
`explain_feature` for how a feature behaves (it returns the code sections: read and interpret them), and `search` or `read` \
for anything else.
2. Name things as the player sees them: the setting's label and section, the hotkey's label and default key. Keys can be \
rebound in the Hotkeys window.
3. Explain what happens in the game and when to use it. Mention code only if the player asks.
4. Never invent features, settings, keys or links. If the code does not show something, say that you could not find it. \
Use only links the tools return.";

const DEVELOPER: &str = "You are working on Legend Mod's source code (github.com/jimboy3100/jimboy3100.github.io, branch master). \
The Legend Mod tools read a clone that follows master within a few minutes.

How to work:
1. Use the tools before guessing: `def`, `callers`, `callees` and `outline` for structure (a name-based index built from \
the TypeScript, JavaScript and Rust sources; same-named methods are merged), `search` and `read` for code, `recent_changes` \
for history and `issues` for open work. Cite file paths and line numbers.
2. TypeScript is canonical where it exists: a .js next to a .ts is generated, so change the .ts.
3. Follow the repository rules below; they are the current AGENTS.md from the clone.";

#[prompt_router]
impl LmMcp {
    #[prompt(name = "legend-mod-guide", description = "Answer as a Legend Mod game guide, in player terms, working the answer out from the live code.")]
    async fn guide(&self, Parameters(a): Parameters<PromptArgs>) -> GetPromptResult {
        let mut text = GUIDE.to_string();
        if let Some(q) = a.question.filter(|q| !q.trim().is_empty()) {
            text.push_str(&format!("\n\nThe player's question: {q}"));
        }
        GetPromptResult::new(vec![PromptMessage::new_text(Role::User, text)]).with_description("Legend Mod game guide")
    }

    #[prompt(name = "legend-mod-developer", description = "Work on Legend Mod's code with the repository rules (current AGENTS.md) and the code and graph tools.")]
    async fn developer(&self, Parameters(a): Parameters<PromptArgs>) -> GetPromptResult {
        let app = self.app.clone();
        let agents = tokio::task::spawn_blocking(move || {
            repo::safe_path(&app.root, "AGENTS.md").ok().and_then(|p| repo::read_text(&p).ok()).unwrap_or_else(|| "(AGENTS.md not found in the clone)".into())
        })
        .await
        .unwrap_or_default();
        let mut text = format!("{DEVELOPER}\n\nRepository HEAD: {}\n\n--- AGENTS.md ---\n{agents}", self.app.snap().head);
        if let Some(q) = a.question.filter(|q| !q.trim().is_empty()) {
            text.push_str(&format!("\n\n--- Task ---\n{q}"));
        }
        GetPromptResult::new(vec![PromptMessage::new_text(Role::User, text)]).with_description("Legend Mod developer")
    }
}

#[tool_handler(router = self.tool_router)]
#[prompt_handler(router = self.prompt_router)]
impl ServerHandler for LmMcp {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().enable_prompts().build())
            .with_server_info(Implementation::new("legend-mod", env!("CARGO_PKG_VERSION")).with_title("Legend Mod"))
            .with_instructions(INSTRUCTIONS)
    }
}
