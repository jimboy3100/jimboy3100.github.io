//! Authoritative on-demand WebRTC voice room policy and signaling validation for issue #190.
//! Operates directly on existing `RelayInner` clients and canonical rooms rather than
//! maintaining a duplicate long-lived room registry.

use sha2::{Digest, Sha256};
use std::sync::OnceLock;
use std::time::Instant;

pub const MAX_VOICE_PARTICIPANTS: usize = 20;
pub const MAX_CAMERA_PARTICIPANTS: usize = 6;
pub const CAMERA_SCOPE: &[u8] = b"lm-camera-skins/1";
pub const MAX_VOICE_SIGNAL_BYTES: usize = 16 * 1024;
pub const MAX_VOICE_WS_BYTES: usize = 24 * 1024;
pub const MAX_VOICE_PASS_BYTES: usize = 128;
pub const TURN_TTL_SECS: u64 = 21_600;
/// #246: `[48, 7, flags]` bit 0, the connection can send and show a camera (rosters then carry `"video":true`).
pub const VOICE_CAP_VIDEO: u8 = 1;
const MAX_SDP_BYTES: usize = 14 * 1024;
const MAX_CANDIDATE_BYTES: usize = 2048;
const VOICE_SIGNAL_BURST: f64 = 48.0;
const VOICE_SIGNAL_REFILL_PER_SEC: f64 = 24.0;

#[derive(Clone, Debug)]
pub struct TurnProvisioner {
    pub secret: Vec<u8>,
    pub urls: Vec<String>,
}

impl TurnProvisioner {
    pub fn from_raw(secret: &str, urls_csv: &str) -> Option<Self> {
        let s = secret.trim();
        if s.is_empty() {
            return None;
        }
        let urls: Vec<String> = urls_csv
            .split(',')
            .map(|u| u.trim())
            .filter(|u| {
                !u.is_empty()
                    && u.len() <= 256
                    && (u.starts_with("turn:") || u.starts_with("turns:"))
                    && !u.chars().any(|ch| ch.is_control() || ch.is_whitespace())
            })
            .map(ToString::to_string)
            .collect();
        if urls.is_empty() {
            return None;
        }
        Some(Self {
            secret: s.as_bytes().to_vec(),
            urls,
        })
    }

    pub fn build_config_json(&self, pid: u32, now_unix_secs: u64) -> String {
        let expires_secs = now_unix_secs.saturating_add(TURN_TTL_SECS);
        let username = format!("{expires_secs}:lm{pid}");
        let mac = hmac_sha1(&self.secret, username.as_bytes());
        let credential = base64_encode(&mac);
        let mut out = String::with_capacity(192);
        out.push_str("{\"urls\":[");
        for (idx, u) in self.urls.iter().enumerate() {
            if idx > 0 {
                out.push(',');
            }
            json_escape(u, &mut out);
        }
        out.push_str("],\"username\":");
        json_escape(&username, &mut out);
        out.push_str(",\"credential\":");
        json_escape(&credential, &mut out);
        out.push_str(",\"expiresAt\":");
        out.push_str(&expires_secs.saturating_mul(1000).to_string());
        out.push('}');
        out
    }
}

pub fn sha1_digest(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x6745_2301;
    let mut h1: u32 = 0xEFCD_AB89;
    let mut h2: u32 = 0x98BA_DCFE;
    let mut h3: u32 = 0x1032_5476;
    let mut h4: u32 = 0xC3D2_E1F0;

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while padded.len() % 64 != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            let j = i * 4;
            w[i] = u32::from_be_bytes([chunk[j], chunk[j + 1], chunk[j + 2], chunk[j + 3]]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A82_7999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9_EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1B_BCDCu32),
                _ => (b ^ c ^ d, 0xCA62_C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut out = [0u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}

pub fn hmac_sha1(key: &[u8], data: &[u8]) -> [u8; 20] {
    let mut key_block = [0u8; 64];
    if key.len() > 64 {
        let hashed = sha1_digest(key);
        key_block[..20].copy_from_slice(&hashed);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5Cu8; 64];
    for i in 0..64 {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }
    let mut inner = Vec::with_capacity(64 + data.len());
    inner.extend_from_slice(&ipad);
    inner.extend_from_slice(data);
    let inner_hash = sha1_digest(&inner);
    let mut outer = [0u8; 84];
    outer[..64].copy_from_slice(&opad);
    outer[64..].copy_from_slice(&inner_hash);
    sha1_digest(&outer)
}

pub fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0];
        let b1 = if chunk.len() > 1 { chunk[1] } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] } else { 0 };
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[(((b1 & 0x0F) << 2) | (b2 >> 6)) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(b2 & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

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
    change_mode_with_limit(members, caller, requested, MAX_VOICE_PARTICIPANTS)
}

pub fn change_mode_with_limit(
    members: &mut [VoiceMember],
    caller: &str,
    requested: VoiceMode,
    limit: usize,
) -> Result<VoiceRoster, VoiceError> {
    let index = members
        .iter()
        .position(|m| m.peer == caller)
        .ok_or(VoiceError::NotMember)?;
    let old = members[index].mode;
    if old == VoiceMode::Off && requested != VoiceMode::Off {
        if members.iter().filter(|m| m.mode != VoiceMode::Off).count() >= limit {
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

// This public namespace is a routing label, not a credential.
pub fn is_camera_scope(key: &VoiceRoomKey) -> bool {
    static HASH: OnceLock<[u8; 32]> = OnceLock::new();
    &key.3 == HASH.get_or_init(|| Sha256::digest(CAMERA_SCOPE).into())
}

pub fn is_trusted_room(key: &VoiceRoomKey) -> bool {
    !is_camera_scope(key) && (!key.1.is_empty() || key.3 != [0u8; 32])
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
    peers: &[(&str, VoiceMode, &str, bool)],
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
    for (idx, (id, mode, nick, video)) in peers.iter().enumerate() {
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
        // Only a camera-capable peer carries the field: rosters without one are byte for byte as before.
        if *video {
            out.push_str(",\"video\":true");
        }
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
    fn camera_namespace_requires_relay_policy_and_six_slots() {
        let hash: [u8; 32] = Sha256::digest(CAMERA_SCOPE).into();
        let key = ("game".into(), "".into(), "".into(), hash);
        assert!(is_camera_scope(&key));
        assert!(!is_trusted_room(&key));
        assert_eq!(check_room_privacy(&key, false), Err(VoiceError::PrivacyRestricted));
        assert!(check_room_privacy(&key, true).is_ok());
        let ordinary = ("game".into(), "tag".into(), "".into(), [0u8; 32]);
        assert!(check_room_privacy(&ordinary, false).is_ok());
        let mut members: Vec<_> = (0..7).map(|i| VoiceMember {
            peer: i.to_string(), mode: VoiceMode::Off,
        }).collect();
        for i in 0..6 {
            change_mode_with_limit(&mut members, &i.to_string(), VoiceMode::Speak,
                                   MAX_CAMERA_PARTICIPANTS).unwrap();
        }
        assert_eq!(change_mode_with_limit(&mut members, "6", VoiceMode::Speak,
                                          MAX_CAMERA_PARTICIPANTS), Err(VoiceError::RoomFull));
        assert_eq!(members[6].mode, VoiceMode::Off);
        change_mode_with_limit(&mut members, "0", VoiceMode::Off,
                               MAX_CAMERA_PARTICIPANTS).unwrap();
        change_mode_with_limit(&mut members, "6", VoiceMode::Speak,
                               MAX_CAMERA_PARTICIPANTS).unwrap();
        assert_eq!(roster(&members).peers.len(), 6);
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

    #[test]
    fn roster_video_flag_only_for_camera_peers() {
        // #246: a roster of audio-only peers is unchanged; only a camera-capable peer carries "video":true.
        let plain = build_roster_json("v1", 2, "p1_1", VoicePhase::Active, true, &[("p1_1", VoiceMode::Speak, "A", false)]);
        assert_eq!(plain, r#"{"epoch":"v1","revision":2,"self":"p1_1","active":true,"phase":"active","trusted":true,"peers":[{"id":"p1_1","mode":"speak","nick":"A"}]}"#);
        let mixed = build_roster_json(
            "v1",
            3,
            "p2_2",
            VoicePhase::Active,
            true,
            &[("p1_1", VoiceMode::Speak, "A", false), ("p2_2", VoiceMode::Listen, "B", true)],
        );
        assert!(mixed.contains(r#"{"id":"p1_1","mode":"speak","nick":"A"}"#));
        assert!(mixed.contains(r#"{"id":"p2_2","mode":"listen","nick":"B","video":true}"#));
    }

    #[test]
    fn turn_rest_hmac_and_config_json() {
        // RFC 2202 test case 2: key = "Jefe", data = "what do ya want for nothing?"
        let mac = hmac_sha1(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(
            mac,
            [
                0xef, 0xfc, 0xdf, 0x6a, 0xe5, 0xeb, 0x2f, 0xa2, 0xd2, 0x74,
                0x16, 0xd5, 0xf1, 0x84, 0xdf, 0x9c, 0x25, 0x9a, 0x7c, 0x79,
            ]
        );
        assert_eq!(base64_encode(&mac), "7/zfauXrL6LSdBbV8YTfnCWafHk=");

        let prov = TurnProvisioner::from_raw(
            "unit-secret",
            "turns:api.legendmod.ml:5349?transport=tcp, turn:api.legendmod.ml:3478?transport=udp",
        )
        .unwrap();
        let json = prov.build_config_json(42, 1_700_000_000);
        let expected_user = format!("{}:lm42", 1_700_000_000 + TURN_TTL_SECS);
        let expected_cred = base64_encode(&hmac_sha1(b"unit-secret", expected_user.as_bytes()));
        assert!(json.contains("\"urls\":[\"turns:api.legendmod.ml:5349?transport=tcp\",\"turn:api.legendmod.ml:3478?transport=udp\"]"));
        assert!(json.contains(&format!("\"username\":\"{expected_user}\"")));
        assert!(json.contains(&format!("\"credential\":\"{expected_cred}\"")));
        assert!(json.contains(&format!("\"expiresAt\":{}", (1_700_000_000 + TURN_TTL_SECS) * 1000)));
        assert!(TurnProvisioner::from_raw("", "turn:api.legendmod.ml:3478").is_none());
        assert!(TurnProvisioner::from_raw("s", "https://not-turn.example").is_none());
    }
}
