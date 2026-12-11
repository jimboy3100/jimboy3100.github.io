//! Authoritative on-demand WebRTC voice room policy and signaling validation for issue #190.
//! Operates directly on existing `RelayInner` clients and canonical rooms rather than
//! maintaining a duplicate long-lived room registry.

use std::time::Instant;

pub const MAX_VOICE_PARTICIPANTS: usize = 20;
pub const MAX_VOICE_SIGNAL_BYTES: usize = 16 * 1024;
pub const MAX_VOICE_WS_BYTES: usize = 24 * 1024;
pub const MAX_VOICE_PASS_BYTES: usize = 128;
const MAX_SDP_BYTES: usize = 14 * 1024;
const MAX_CANDIDATE_BYTES: usize = 2048;
const VOICE_SIGNAL_BURST: f64 = 48.0;
const VOICE_SIGNAL_REFILL_PER_SEC: f64 = 24.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum VoiceMode {
    #[default]
    Off,
    Listen,
    Speak,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum VoicePhase {
    Empty,
    Suspended,
    Active,
}

impl VoicePhase {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Empty => "empty",
            Self::Suspended => "suspended",
            Self::Active => "active",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VoiceMember {
    pub peer: String,
    pub mode: VoiceMode,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct VoiceRoster {
    pub active: bool,
    pub peers: Vec<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum VoiceError {
    NotMember,
    RoomFull,
    Inactive,
    PrivacyRestricted,
}

#[derive(Clone, Debug)]
pub struct VoiceEpoch {
    pub epoch: String,
    pub revision: u64,
}

pub type VoiceRoomKey = (String, String, String, [u8; 32]);

pub struct VoiceRateBucket {
    tokens: f64,
    last_refill: Instant,
}

impl VoiceRateBucket {
    pub fn new(now: Instant) -> Self {
        Self {
            tokens: VOICE_SIGNAL_BURST,
            last_refill: now,
        }
    }

    pub fn take(&mut self, now: Instant) -> bool {
        let elapsed = now.saturating_duration_since(self.last_refill).as_secs_f64();
        self.tokens = (self.tokens + elapsed * VOICE_SIGNAL_REFILL_PER_SEC).min(VOICE_SIGNAL_BURST);
        self.last_refill = now;
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

pub fn voice_phase<I>(modes: I) -> VoicePhase
where
    I: IntoIterator<Item = VoiceMode>,
{
    let mut listeners = false;
    for mode in modes {
        match mode {
            VoiceMode::Speak => return VoicePhase::Active,
            VoiceMode::Listen => listeners = true,
            VoiceMode::Off => {}
        }
    }
    if listeners {
        VoicePhase::Suspended
    } else {
        VoicePhase::Empty
    }
}

pub fn roster(members: &[VoiceMember]) -> VoiceRoster {
    VoiceRoster {
        active: members.iter().any(|m| m.mode == VoiceMode::Speak),
        peers: members
            .iter()
            .filter(|m| m.mode != VoiceMode::Off)
            .map(|m| m.peer.clone())
            .collect(),
    }
}

pub fn change_mode(
    members: &mut [VoiceMember],
    caller: &str,
    requested: VoiceMode,
) -> Result<VoiceRoster, VoiceError> {
    let index = members
        .iter()
        .position(|m| m.peer == caller)
        .ok_or(VoiceError::NotMember)?;
    let old = members[index].mode;
    if old == VoiceMode::Off && requested != VoiceMode::Off {
        if members.iter().filter(|m| m.mode != VoiceMode::Off).count() >= MAX_VOICE_PARTICIPANTS {
            return Err(VoiceError::RoomFull);
        }
        if requested == VoiceMode::Listen && !members.iter().any(|m| m.mode == VoiceMode::Speak) {
            return Err(VoiceError::Inactive);
        }
    }
    members[index].mode = requested;
    Ok(roster(members))
}

pub fn may_forward(
    metadata: &VoiceEpoch,
    requested_epoch: &str,
    current: &VoiceRoster,
    authenticated_sender: &str,
    recipient: &str,
) -> bool {
    metadata.epoch == requested_epoch
        && current.active
        && authenticated_sender != recipient
        && current.peers.iter().any(|p| p == authenticated_sender)
        && current.peers.iter().any(|p| p == recipient)
}

pub fn is_trusted_room(key: &VoiceRoomKey) -> bool {
    !key.1.is_empty() || key.3 != [0u8; 32]
}

pub fn check_room_privacy(key: &VoiceRoomKey, relay_only: bool) -> Result<(), VoiceError> {
    if !is_trusted_room(key) && !relay_only {
        Err(VoiceError::PrivacyRestricted)
    } else {
        Ok(())
    }
}

pub fn json_escape(input: &str, out: &mut String) {
    out.push('"');
    for ch in input.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                use std::fmt::Write;
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

pub fn build_roster_json(
    epoch: &str,
    revision: u64,
    self_id: &str,
    phase: VoicePhase,
    trusted: bool,
    peers: &[(&str, VoiceMode, &str)],
) -> String {
    let mut out = String::with_capacity(128 + peers.len() * 48);
    out.push_str("{\"epoch\":");
    json_escape(epoch, &mut out);
    out.push_str(",\"revision\":");
    out.push_str(&revision.to_string());
    out.push_str(",\"self\":");
    json_escape(self_id, &mut out);
    out.push_str(",\"active\":");
    out.push_str(if phase == VoicePhase::Active { "true" } else { "false" });
    out.push_str(",\"phase\":\"");
    out.push_str(if self_id.is_empty() { "off" } else { phase.as_str() });
    out.push_str("\",\"trusted\":");
    out.push_str(if trusted { "true" } else { "false" });
    out.push_str(",\"peers\":[");
    for (idx, (id, mode, nick)) in peers.iter().enumerate() {
        if idx > 0 {
            out.push(',');
        }
        out.push_str("{\"id\":");
        json_escape(id, &mut out);
        out.push_str(",\"mode\":\"");
        out.push_str(match mode {
            VoiceMode::Speak => "speak",
            VoiceMode::Listen => "listen",
            VoiceMode::Off => "off",
        });
        out.push_str("\",\"nick\":");
        json_escape(nick, &mut out);
        out.push('}');
    }
    out.push_str("]}");
    out
}

#[derive(Debug, PartialEq, Eq)]
pub struct ParsedSignal<'a> {
    pub epoch: String,
    pub peer: String,
    pub payload_key: &'static str,
    pub payload_raw: &'a str,
}

fn skip_ws(bytes: &[u8], i: &mut usize) {
    while *i < bytes.len() && matches!(bytes[*i], b' ' | b'\t' | b'\r' | b'\n') {
        *i += 1;
    }
}

fn parse_json_string(src: &str, bytes: &[u8], i: &mut usize) -> Option<(String, &'static str)> {
    parse_json_string_bounded(src, bytes, i, usize::MAX).map(|(s, _)| (s, ""))
}

fn parse_json_string_bounded<'a>(
    src: &'a str,
    bytes: &[u8],
    i: &mut usize,
    max_len: usize,
) -> Option<(String, &'a str)> {
    skip_ws(bytes, i);
    if *i >= bytes.len() || bytes[*i] != b'"' {
        return None;
    }
    let raw_start = *i;
    *i += 1;
    let mut out = String::new();
    while *i < bytes.len() {
        let b = bytes[*i];
        if b == b'"' {
            *i += 1;
            return Some((out, &src[raw_start..*i]));
        }
        if b == b'\\' {
            *i += 1;
            if *i >= bytes.len() {
                return None;
            }
            let esc = bytes[*i];
            *i += 1;
            let ch = match esc {
                b'"' => '"',
                b'\\' => '\\',
                b'/' => '/',
                b'b' => '\x08',
                b'f' => '\x0c',
                b'n' => '\n',
                b'r' => '\r',
                b't' => '\t',
                b'u' => {
                    if *i + 4 > bytes.len() {
                        return None;
                    }
                    let hex = std::str::from_utf8(&bytes[*i..*i + 4]).ok()?;
                    let code = u16::from_str_radix(hex, 16).ok()?;
                    *i += 4;
                    if (0xD800..=0xDBFF).contains(&code) {
                        if *i + 6 > bytes.len() || &bytes[*i..*i + 2] != b"\\u" {
                            return None;
                        }
                        let hex2 = std::str::from_utf8(&bytes[*i + 2..*i + 6]).ok()?;
                        let low = u16::from_str_radix(hex2, 16).ok()?;
                        if !(0xDC00..=0xDFFF).contains(&low) {
                            return None;
                        }
                        *i += 6;
                        let cp = 0x10000 + (((u32::from(code) - 0xD800) << 10) | (u32::from(low) - 0xDC00));
                        char::from_u32(cp)?
                    } else {
                        char::from_u32(u32::from(code))?
                    }
                }
                _ => return None,
            };
            out.push(ch);
            if out.len() > max_len {
                return None;
            }
            continue;
        }
        if b < 0x20 {
            return None;
        }
        let rest = &src[*i..];
        let ch = rest.chars().next()?;
        *i += ch.len_utf8();
        out.push(ch);
        if out.len() > max_len {
            return None;
        }
    }
    None
}

fn scan_json_value<'a>(src: &'a str, bytes: &[u8], i: &mut usize, depth: u8) -> Option<&'a str> {
    if depth > 8 {
        return None;
    }
    skip_ws(bytes, i);
    if *i >= bytes.len() {
        return None;
    }
    let start = *i;
    match bytes[*i] {
        b'"' => {
            parse_json_string(src, bytes, i)?;
        }
        b'{' => {
            *i += 1;
            skip_ws(bytes, i);
            if *i < bytes.len() && bytes[*i] == b'}' {
                *i += 1;
                return Some(&src[start..*i]);
            }
            loop {
                parse_json_string(src, bytes, i)?;
                skip_ws(bytes, i);
                if *i >= bytes.len() || bytes[*i] != b':' {
                    return None;
                }
                *i += 1;
                scan_json_value(src, bytes, i, depth + 1)?;
                skip_ws(bytes, i);
                if *i >= bytes.len() {
                    return None;
                }
                if bytes[*i] == b',' {
                    *i += 1;
                } else if bytes[*i] == b'}' {
                    *i += 1;
                    break;
                } else {
                    return None;
                }
            }
        }
        b'[' => {
            *i += 1;
            skip_ws(bytes, i);
            if *i < bytes.len() && bytes[*i] == b']' {
                *i += 1;
                return Some(&src[start..*i]);
            }
            loop {
                scan_json_value(src, bytes, i, depth + 1)?;
                skip_ws(bytes, i);
                if *i >= bytes.len() {
                    return None;
                }
                if bytes[*i] == b',' {
                    *i += 1;
                } else if bytes[*i] == b']' {
                    *i += 1;
                    break;
                } else {
                    return None;
                }
            }
        }
        b't' => {
            if bytes.get(*i..*i + 4) != Some(b"true") {
                return None;
            }
            *i += 4;
        }
        b'f' => {
            if bytes.get(*i..*i + 5) != Some(b"false") {
                return None;
            }
            *i += 5;
        }
        b'n' => {
            if bytes.get(*i..*i + 4) != Some(b"null") {
                return None;
            }
            *i += 4;
        }
        b'-' | b'0'..=b'9' => {
            if bytes[*i] == b'-' {
                *i += 1;
            }
            let digits_start = *i;
            while *i < bytes.len() && bytes[*i].is_ascii_digit() {
                *i += 1;
            }
            if *i == digits_start {
                return None;
            }
            if *i < bytes.len() && bytes[*i] == b'.' {
                *i += 1;
                let frac_start = *i;
                while *i < bytes.len() && bytes[*i].is_ascii_digit() {
                    *i += 1;
                }
                if *i == frac_start {
                    return None;
                }
            }
            if *i < bytes.len() && matches!(bytes[*i], b'e' | b'E') {
                *i += 1;
                if *i < bytes.len() && matches!(bytes[*i], b'+' | b'-') {
                    *i += 1;
                }
                let exp_start = *i;
                while *i < bytes.len() && bytes[*i].is_ascii_digit() {
                    *i += 1;
                }
                if *i == exp_start {
                    return None;
                }
            }
        }
        _ => return None,
    }
    Some(&src[start..*i])
}

fn validate_description(raw: &str) -> bool {
    if raw.len() > MAX_VOICE_SIGNAL_BYTES || !raw.starts_with('{') {
        return false;
    }
    let bytes = raw.as_bytes();
    let mut i = 1;
    let mut has_type = false;
    let mut has_sdp = false;
    skip_ws(bytes, &mut i);
    if bytes.get(i) == Some(&b'}') {
        return false;
    }
    loop {
        let Some((key, _)) = parse_json_string_bounded(raw, bytes, &mut i, 32) else {
            return false;
        };
        skip_ws(bytes, &mut i);
        if bytes.get(i) != Some(&b':') {
            return false;
        }
        i += 1;
        match key.as_str() {
            "type" => {
                if has_type {
                    return false;
                }
                let Some((val, _)) = parse_json_string_bounded(raw, bytes, &mut i, 16) else {
                    return false;
                };
                if !matches!(val.as_str(), "offer" | "answer" | "pranswer" | "rollback") {
                    return false;
                }
                has_type = true;
            }
            "sdp" => {
                if has_sdp {
                    return false;
                }
                let Some((val, _)) = parse_json_string_bounded(raw, bytes, &mut i, MAX_SDP_BYTES) else {
                    return false;
                };
                if val.is_empty() {
                    return false;
                }
                has_sdp = true;
            }
            _ => {
                return false;
            }
        }
        skip_ws(bytes, &mut i);
        match bytes.get(i) {
            Some(b',') => i += 1,
            Some(b'}') => {
                i += 1;
                break;
            }
            _ => return false,
        }
    }
    skip_ws(bytes, &mut i);
    i == bytes.len() && has_type && has_sdp
}

fn validate_candidate(raw: &str) -> bool {
    if raw.len() > MAX_CANDIDATE_BYTES + 256 || !raw.starts_with('{') {
        return false;
    }
    let bytes = raw.as_bytes();
    let mut i = 1;
    let mut has_candidate = false;
    let mut has_mid = false;
    let mut has_ufrag = false;
    let mut has_mline = false;
    skip_ws(bytes, &mut i);
    if bytes.get(i) == Some(&b'}') {
        return false;
    }
    loop {
        let Some((key, _)) = parse_json_string_bounded(raw, bytes, &mut i, 32) else {
            return false;
        };
        skip_ws(bytes, &mut i);
        if bytes.get(i) != Some(&b':') {
            return false;
        }
        i += 1;
        match key.as_str() {
            "candidate" => {
                if has_candidate || parse_json_string_bounded(raw, bytes, &mut i, MAX_CANDIDATE_BYTES).is_none() {
                    return false;
                }
                has_candidate = true;
            }
            "sdpMid" => {
                if has_mid {
                    return false;
                }
                skip_ws(bytes, &mut i);
                if bytes.get(i..i + 4) == Some(b"null") {
                    i += 4;
                } else if parse_json_string_bounded(raw, bytes, &mut i, 256).is_none() {
                    return false;
                }
                has_mid = true;
            }
            "usernameFragment" => {
                if has_ufrag {
                    return false;
                }
                skip_ws(bytes, &mut i);
                if bytes.get(i..i + 4) == Some(b"null") {
                    i += 4;
                } else if parse_json_string_bounded(raw, bytes, &mut i, 256).is_none() {
                    return false;
                }
                has_ufrag = true;
            }
            "sdpMLineIndex" => {
                if has_mline {
                    return false;
                }
                skip_ws(bytes, &mut i);
                if bytes.get(i..i + 4) == Some(b"null") {
                    i += 4;
                } else {
                    let start = i;
                    while i < bytes.len() && bytes[i].is_ascii_digit() && i - start < 5 {
                        i += 1;
                    }
                    if i == start || (i - start > 1 && bytes[start] == b'0') {
                        return false;
                    }
                    let Ok(num_str) = std::str::from_utf8(&bytes[start..i]) else {
                        return false;
                    };
                    if num_str.parse::<u16>().is_err() {
                        return false;
                    }
                }
                has_mline = true;
            }
            _ => return false,
        }
        skip_ws(bytes, &mut i);
        match bytes.get(i) {
            Some(b',') => i += 1,
            Some(b'}') => {
                i += 1;
                break;
            }
            _ => return false,
        }
    }
    skip_ws(bytes, &mut i);
    i == bytes.len() && has_candidate
}

pub fn parse_and_validate_signal(raw: &str) -> Option<ParsedSignal<'_>> {
    if raw.len() > MAX_VOICE_SIGNAL_BYTES {
        return None;
    }
    let bytes = raw.as_bytes();
    let mut i = 0;
    skip_ws(bytes, &mut i);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    skip_ws(bytes, &mut i);
    if bytes.get(i) == Some(&b'}') {
        return None;
    }
    let mut epoch: Option<String> = None;
    let mut peer: Option<String> = None;
    let mut payload_key: Option<&'static str> = None;
    let mut payload_raw: Option<&str> = None;

    loop {
        let (key, _) = parse_json_string_bounded(raw, bytes, &mut i, 32)?;
        skip_ws(bytes, &mut i);
        if bytes.get(i) != Some(&b':') {
            return None;
        }
        i += 1;
        match key.as_str() {
            "epoch" => {
                let (v, _) = parse_json_string_bounded(raw, bytes, &mut i, 64)?;
                if v.is_empty() || epoch.is_some() {
                    return None;
                }
                epoch = Some(v);
            }
            "peer" => {
                let (v, _) = parse_json_string_bounded(raw, bytes, &mut i, 64)?;
                if v.is_empty() || peer.is_some() {
                    return None;
                }
                peer = Some(v);
            }
            "description" => {
                let raw_val = scan_json_value(raw, bytes, &mut i, 0)?;
                if payload_key.is_some() || !validate_description(raw_val) {
                    return None;
                }
                payload_key = Some("description");
                payload_raw = Some(raw_val);
            }
            "candidate" => {
                let raw_val = scan_json_value(raw, bytes, &mut i, 0)?;
                if payload_key.is_some() || !validate_candidate(raw_val) {
                    return None;
                }
                payload_key = Some("candidate");
                payload_raw = Some(raw_val);
            }
            _ => return None,
        }
        skip_ws(bytes, &mut i);
        match bytes.get(i) {
            Some(b',') => i += 1,
            Some(b'}') => {
                i += 1;
                break;
            }
            _ => return None,
        }
    }
    skip_ws(bytes, &mut i);
    if i != bytes.len() {
        return None;
    }
    Some(ParsedSignal {
        epoch: epoch?,
        peer: peer?,
        payload_key: payload_key?,
        payload_raw: payload_raw?,
    })
}

pub fn build_forwarded_signal_json(epoch: &str, sender_peer: &str, sig: &ParsedSignal<'_>) -> String {
    let mut out = String::with_capacity(epoch.len() + sender_peer.len() + sig.payload_raw.len() + 48);
    out.push_str("{\"epoch\":");
    json_escape(epoch, &mut out);
    out.push_str(",\"peer\":");
    json_escape(sender_peer, &mut out);
    out.push_str(",\"");
    out.push_str(sig.payload_key);
    out.push_str("\":");
    out.push_str(sig.payload_raw);
    out.push('}');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn on_demand_lifecycle() {
        let mut members = vec![
            VoiceMember { peer: "a".into(), mode: VoiceMode::Off },
            VoiceMember { peer: "b".into(), mode: VoiceMode::Off },
        ];
        assert!(!roster(&members).active);
        assert_eq!(change_mode(&mut members, "b", VoiceMode::Listen), Err(VoiceError::Inactive));
        assert!(change_mode(&mut members, "a", VoiceMode::Speak).unwrap().active);
        assert_eq!(change_mode(&mut members, "b", VoiceMode::Listen).unwrap().peers.len(), 2);
        let suspended = change_mode(&mut members, "a", VoiceMode::Off).unwrap();
        assert!(!suspended.active);
        assert_eq!(suspended.peers, vec![String::from("b")]);
        assert!(change_mode(&mut members, "b", VoiceMode::Off).unwrap().peers.is_empty());
    }

    #[test]
    fn capacity() {
        let mut members: Vec<_> = (0..21)
            .map(|i| VoiceMember {
                peer: i.to_string(),
                mode: VoiceMode::Off,
            })
            .collect();
        for i in 0..20 {
            change_mode(&mut members, &i.to_string(), VoiceMode::Speak).unwrap();
        }
        assert_eq!(change_mode(&mut members, "20", VoiceMode::Speak), Err(VoiceError::RoomFull));
    }

    #[test]
    fn distinguishes_empty_suspended_active() {
        assert_eq!(voice_phase([]), VoicePhase::Empty);
        assert_eq!(voice_phase([VoiceMode::Off]), VoicePhase::Empty);
        assert_eq!(voice_phase([VoiceMode::Listen]), VoicePhase::Suspended);
        assert_eq!(voice_phase([VoiceMode::Listen, VoiceMode::Speak]), VoicePhase::Active);
    }

    #[test]
    fn validates_and_rewrites_signal() {
        let raw = r#"{"epoch":"v3","peer":"p2_9","description":{"type":"offer","sdp":"v=0\r\nm=audio 9"}}"#;
        let parsed = parse_and_validate_signal(raw).unwrap();
        assert_eq!(parsed.epoch, "v3");
        assert_eq!(parsed.peer, "p2_9");
        assert_eq!(parsed.payload_key, "description");
        let fwd = build_forwarded_signal_json(&parsed.epoch, "p1_7", &parsed);
        assert!(fwd.contains("\"peer\":\"p1_7\""));
        assert!(parse_and_validate_signal(r#"{"epoch":"v3","peer":"p2_9","extra":1,"description":{"type":"offer","sdp":"x"}}"#).is_none());
        assert!(parse_and_validate_signal(r#"{"epoch":"v3","peer":"p2_9","description":{"type":"bad","sdp":"x"}}"#).is_none());
        // Reject duplicate keys in nested objects and arbitrary JSON in sdpMLineIndex.
        assert!(parse_and_validate_signal(r#"{"epoch":"v3","peer":"p2_9","description":{"type":"offer","type":"answer","sdp":"x"}}"#).is_none());
        assert!(parse_and_validate_signal(r#"{"epoch":"v3","peer":"p2_9","candidate":{"candidate":"a","sdpMLineIndex":{"smuggle":1}}}"#).is_none());
        assert!(parse_and_validate_signal(r#"{"epoch":"v3","peer":"p2_9","candidate":{"candidate":"a","sdpMLineIndex":0,"sdpMLineIndex":1}}"#).is_none());
        assert!(parse_and_validate_signal(r#"{"epoch":"v3","peer":"p2_9","candidate":{"candidate":"a","sdpMLineIndex":0,"sdpMid":null}}"#).is_some());
        // Accept multi-line escaped SDP whose decoded length is <= MAX_SDP_BYTES but raw JSON is slightly above MAX_SDP_BYTES + 256.
        let escaped_sdp = "a=fmtp:111\\r\\n".repeat(1080);
        assert!(escaped_sdp.len() > MAX_SDP_BYTES + 256);
        let large_sig = format!(r#"{{"epoch":"v3","peer":"p2_9","description":{{"type":"offer","sdp":"{escaped_sdp}"}}}}"#);
        assert!(large_sig.len() < MAX_VOICE_SIGNAL_BYTES);
        assert!(parse_and_validate_signal(&large_sig).is_some());
    }
}
