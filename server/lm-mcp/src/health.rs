//! The `health` tool: aggregate health figures from the diagnostics service's localhost-only port
//! (counts per Legend Mod version and day, no identifiers), cached for a minute.

use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;

const TTL: Duration = Duration::from_secs(60);

pub struct Cache {
    base: String,
    last: Mutex<Option<(Instant, String, Value)>>,
}

impl Cache {
    pub fn new(base: String) -> Self {
        Self { base, last: Mutex::new(None) }
    }

    /// The summary for `days` (1..30) and optionally one `build`, formatted compactly.
    pub fn summary(&self, days: u32, build: Option<&str>) -> Result<String, String> {
        let days = days.clamp(1, 30);
        let build = build.map(str::trim).filter(|b| !b.is_empty());
        if let Some(b) = build {
            if !valid_build(b) {
                return Err("build must look like 3.711".into());
            }
        }
        let key = format!("days={days}{}", build.map(|b| format!("&build={b}")).unwrap_or_default());
        if let Some((at, k, v)) = self.last.lock().unwrap().as_ref() {
            if *k == key && at.elapsed() < TTL {
                return Ok(format(v));
            }
        }
        match fetch(&format!("{}/health-summary?{key}", self.base)) {
            Ok(v) => {
                let out = format(&v);
                *self.last.lock().unwrap() = Some((Instant::now(), key, v));
                Ok(out)
            }
            Err(e) => Err(e),
        }
    }
}

/// Same shape the diagnostics service accepts: 3.711 or 3.711.2.
pub fn valid_build(b: &str) -> bool {
    let parts: Vec<&str> = b.split('.').collect();
    (parts.len() == 2 || parts.len() == 3)
        && parts.iter().enumerate().all(|(i, p)| !p.is_empty() && p.len() <= if i == 0 { 2 } else { 4 } && p.bytes().all(|c| c.is_ascii_digit()))
}

fn fetch(url: &str) -> Result<Value, String> {
    let out = Command::new("curl")
        .args(["-sS", "--fail", "--max-time", "3", "--connect-timeout", "1", url])
        .output()
        .map_err(|e| format!("curl: {e}"))?;
    if !out.status.success() {
        return Err("the diagnostics service did not answer".into());
    }
    serde_json::from_slice(&out.stdout).map_err(|_| "unexpected diagnostics answer".to_string())
}

fn n(v: &Value, k: &str) -> u64 {
    v[k].as_u64().unwrap_or(0)
}

fn rate(v: &Value, k: &str) -> String {
    match v["per100Sessions"][k].as_f64() {
        Some(r) => format!("{r}"),
        None => "-".into(),
    }
}

/// One line per version, then one per day and version; the figures are counts, hours and rates per 100 sessions.
pub fn format(v: &Value) -> String {
    let mut s = format!(
        "Legend Mod health, last {} days (aggregate counts from opt-in diagnostics; rates are per 100 reporting sessions; incidents are occurrence counts per version over their whole retention, not per day, so their rate can exceed the window)\n\nPer version:\n",
        n(v, "windowDays")
    );
    let versions = v["versions"].as_array().cloned().unwrap_or_default();
    if versions.is_empty() {
        s.push_str("no figures yet\n");
    }
    for x in &versions {
        let cats = x["incidents"]["byCategory"]
            .as_object()
            .map(|o| o.iter().map(|(k, c)| format!("{k} {}", c.as_u64().unwrap_or(0))).collect::<Vec<_>>().join(", "))
            .unwrap_or_default();
        s.push_str(&format!(
            "{}: {} sessions, {} h; freezes {} (repeated 50ms {}, over 100ms {}, over 250ms {}) = {}/100; stalls {} (playing {}, idle {}) = {}/100; incidents {}{} = {}/100\n",
            x["build"].as_str().unwrap_or("?"),
            n(x, "sessions"),
            x["hours"].as_f64().unwrap_or(0.0),
            n(&x["freezes"], "total"),
            n(&x["freezes"], "f50"),
            n(&x["freezes"], "f100"),
            n(&x["freezes"], "f250"),
            rate(x, "freezes"),
            n(&x["stalls"], "total"),
            n(&x["stalls"], "playing"),
            n(&x["stalls"], "idle"),
            rate(x, "stalls"),
            n(&x["incidents"], "total"),
            if cats.is_empty() { String::new() } else { format!(" ({cats})") },
            rate(x, "incidents"),
        ));
    }
    s.push_str("\nPer day and version:\n");
    for x in v["daily"].as_array().cloned().unwrap_or_default() {
        s.push_str(&format!(
            "{} {}: {} sessions, {} h, freezes {} ({}/100), stalls {} ({}/100)\n",
            x["date"].as_str().unwrap_or("?"),
            x["build"].as_str().unwrap_or("?"),
            n(&x, "sessions"),
            x["hours"].as_f64().unwrap_or(0.0),
            n(&x["freezes"], "total"),
            rate(&x, "freezes"),
            n(&x["stalls"], "total"),
            rate(&x, "stalls"),
        ));
    }
    s
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    #[test]
    fn validates_builds() {
        assert!(super::valid_build("3.711"));
        assert!(super::valid_build("3.711.2"));
        assert!(!super::valid_build("latest"));
        assert!(!super::valid_build("3."));
        assert!(!super::valid_build("3.71111"));
        assert!(!super::valid_build("3.7;rm"));
    }

    #[test]
    fn formats_summary() {
        let v = json!({
            "windowDays": 30,
            "versions": [{
                "build": "3.711", "sessions": 2, "hours": 0.08,
                "freezes": {"f50": 12, "f100": 47, "f250": 0, "total": 59}, "stalls": {"playing": 4, "idle": 5, "total": 9},
                "incidents": {"total": 3, "byCategory": {"performance": 3}},
                "per100Sessions": {"freezes": 2950.0, "stalls": 450.0, "incidents": 150.0}
            }],
            "daily": [{
                "date": "2026-12-19", "build": "3.711", "sessions": 2, "hours": 0.08,
                "freezes": {"total": 59}, "stalls": {"total": 9}, "per100Sessions": {"freezes": 2950.0, "stalls": null}
            }]
        });
        let s = super::format(&v);
        assert!(s.contains("3.711: 2 sessions, 0.08 h; freezes 59 (repeated 50ms 12, over 100ms 47, over 250ms 0) = 2950/100"));
        assert!(s.contains("incidents 3 (performance 3) = 150/100"));
        assert!(s.contains("2026-12-19 3.711: 2 sessions, 0.08 h, freezes 59 (2950/100), stalls 9 (-/100)"));
        assert!(super::format(&json!({})).contains("no figures yet"));
    }
}
