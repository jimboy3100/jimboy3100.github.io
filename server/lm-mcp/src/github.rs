//! Public GitHub issues through the unauthenticated REST API, cached so the server stays far
//! below GitHub's limit of 60 requests an hour.

use std::collections::HashMap;
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

const TTL: Duration = Duration::from_secs(600);
const MAX_ENTRIES: usize = 200;
const MAX_BODY_CHARS: usize = 8000;

pub struct Cache {
    repo: String,
    map: Mutex<HashMap<String, (Instant, Value)>>,
}

impl Cache {
    pub fn new(repo: String) -> Self {
        Self { repo, map: Mutex::new(HashMap::new()) }
    }

    fn get(&self, path_query: &str) -> Result<Value, String> {
        let url = format!("https://api.github.com/repos/{}/{}", self.repo, path_query);
        if let Some((at, v)) = self.map.lock().unwrap().get(&url) {
            if at.elapsed() < TTL {
                return Ok(v.clone());
            }
        }
        match fetch(&url) {
            Ok(v) => {
                let mut map = self.map.lock().unwrap();
                if map.len() >= MAX_ENTRIES {
                    map.retain(|_, (at, _)| at.elapsed() < TTL);
                    if map.len() >= MAX_ENTRIES {
                        map.clear();
                    }
                }
                map.insert(url, (Instant::now(), v.clone()));
                Ok(v)
            }
            /* GitHub unreachable or rate limited: an older copy is better than nothing */
            Err(e) => match self.map.lock().unwrap().get(&url) {
                Some((_, v)) => Ok(v.clone()),
                None => Err(e),
            },
        }
    }

    pub fn list(&self, state: &str, label: Option<&str>, query: Option<&str>, limit: usize) -> Result<Value, String> {
        let state = match state {
            "closed" | "all" => state,
            _ => "open",
        };
        let mut pq = format!("issues?state={state}&per_page=100&sort=updated");
        if let Some(l) = label.filter(|l| !l.trim().is_empty()) {
            pq.push_str("&labels=");
            pq.push_str(&encode(l.trim()));
        }
        let v = self.get(&pq)?;
        let q = query.map(|q| q.trim().to_lowercase()).filter(|q| !q.is_empty());
        let items: Vec<Value> = v
            .as_array()
            .ok_or("unexpected GitHub answer")?
            .iter()
            .filter(|i| i.get("pull_request").is_none())
            .filter(|i| {
                q.as_ref().is_none_or(|q| {
                    i["title"].as_str().unwrap_or("").to_lowercase().contains(q) || i["body"].as_str().unwrap_or("").to_lowercase().contains(q)
                })
            })
            .take(limit)
            .map(|i| {
                json!({
                    "number": i["number"],
                    "title": i["title"],
                    "state": i["state"],
                    "labels": i["labels"].as_array().map(|a| a.iter().filter_map(|l| l["name"].as_str()).collect::<Vec<_>>()).unwrap_or_default(),
                    "comments": i["comments"],
                    "updated": i["updated_at"],
                    "url": i["html_url"],
                })
            })
            .collect();
        Ok(json!({ "repository": self.repo, "state": state, "count": items.len(), "issues": items, "note": "cached up to 10 minutes; most recently updated first (newest 100 scanned)" }))
    }

    pub fn one(&self, number: u64) -> Result<Value, String> {
        let i = self.get(&format!("issues/{number}"))?;
        if i.get("number").is_none() {
            return Err(format!("issue #{number} not found"));
        }
        let mut comments: Vec<Value> = Vec::new();
        if i["comments"].as_u64().unwrap_or(0) > 0 {
            if let Ok(c) = self.get(&format!("issues/{number}/comments?per_page=100")) {
                let all = c.as_array().cloned().unwrap_or_default();
                let skip = all.len().saturating_sub(3);
                comments = all
                    .into_iter()
                    .skip(skip)
                    .map(|c| json!({ "author": c["user"]["login"], "created": c["created_at"], "body": cut(c["body"].as_str().unwrap_or("")) }))
                    .collect();
            }
        }
        Ok(json!({
            "number": i["number"],
            "title": i["title"],
            "state": i["state"],
            "labels": i["labels"].as_array().map(|a| a.iter().filter_map(|l| l["name"].as_str()).collect::<Vec<_>>()).unwrap_or_default(),
            "created": i["created_at"],
            "updated": i["updated_at"],
            "url": i["html_url"],
            "body": cut(i["body"].as_str().unwrap_or("")),
            "comment_count": i["comments"],
            "last_comments": comments,
        }))
    }
}

fn cut(s: &str) -> String {
    if s.chars().count() <= MAX_BODY_CHARS {
        return s.to_string();
    }
    s.chars().take(MAX_BODY_CHARS).collect::<String>() + "\n[cut]"
}

fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn fetch(url: &str) -> Result<Value, String> {
    let out = Command::new("curl")
        .args(["-sS", "--fail", "--max-time", "15", "-H", "Accept: application/vnd.github+json", "-H", "User-Agent: legend-mod-mcp", url])
        .output()
        .map_err(|e| format!("curl: {e}"))?;
    if !out.status.success() {
        return Err(format!("GitHub request failed: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    serde_json::from_slice(&out.stdout).map_err(|e| format!("GitHub answer: {e}"))
}

#[cfg(test)]
mod tests {
    #[test]
    fn encodes_labels() {
        assert_eq!(super::encode("in review"), "in%20review");
        assert_eq!(super::encode("a&b=c"), "a%26b%3Dc");
    }
}
