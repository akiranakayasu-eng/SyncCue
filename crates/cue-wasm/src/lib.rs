//! JSON facade over cue-core for the SyncCue app (WebAssembly, no wasm-bindgen).
//! Every function that returns data returns a pointer to [u32 LE length][bytes]; free it with `cue_free(ptr, 4 + length)`.
//! Time is passed in as `now_ms` (f64, whole milliseconds); nothing here reads a clock.
use cue_core::osc::{decode_packet, encode};
use cue_core::router::{route, status_messages};
use cue_core::{Command, Engine, EngineState, Event, PanicAction, Playlist};
use serde_json::{json, Value};
use std::cell::RefCell;

thread_local! { static ENGINES: RefCell<Vec<Option<Engine>>> = const { RefCell::new(Vec::new()) }; }

fn out(bytes: &[u8]) -> *mut u8 {
    let mut v = Vec::with_capacity(4 + bytes.len());
    v.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    v.extend_from_slice(bytes);
    let mut b = v.into_boxed_slice();
    let p = b.as_mut_ptr();
    std::mem::forget(b);
    p
}
fn out_json(v: &Value) -> *mut u8 { out(v.to_string().as_bytes()) }
unsafe fn input<'a>(p: *const u8, n: usize) -> &'a [u8] { std::slice::from_raw_parts(p, n) }

#[no_mangle] pub extern "C" fn cue_alloc(n: usize) -> *mut u8 { let mut b = vec![0u8; n].into_boxed_slice(); let p = b.as_mut_ptr(); std::mem::forget(b); p }
/// # Safety
/// `p` and `n` must come from `cue_alloc(n)` or from a returned buffer (`4 + length`).
#[no_mangle] pub unsafe extern "C" fn cue_free(p: *mut u8, n: usize) { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n))); }

fn state_name(s: EngineState) -> &'static str {
    match s { EngineState::Stopped => "stopped", EngineState::Playing => "playing", EngineState::Paused => "paused", EngineState::WaitingAtStart => "waitingAtStart", EngineState::WaitingAtEnd => "waitingAtEnd" }
}
fn event_json(e: &Event) -> Value {
    match e {
        Event::StartCue { cue, at_ms } => json!({"e": "startCue", "cue": cue, "atMs": at_ms}),
        Event::StopCue { cue } => json!({"e": "stopCue", "cue": cue}),
        Event::CrossfadeStart { from, to, duration_ms, at_ms } => json!({"e": "crossfadeStart", "from": from, "to": to, "durationMs": duration_ms, "atMs": at_ms}),
        Event::Paused => json!({"e": "paused"}),
        Event::Resumed => json!({"e": "resumed"}),
        Event::Panic { action } => json!({"e": "panic", "action": match action { PanicAction::FadeOutPause => "fadeOutPause", PanicAction::FadeOutRewind => "fadeOutRewind", PanicAction::FadeOutLoadNext => "fadeOutLoadNext" }}),
        Event::OpacityChanged { cue, value } => json!({"e": "opacityChanged", "cue": cue, "value": value}),
        Event::StatusChanged => json!({"e": "statusChanged"}),
    }
}
fn events_json(es: &[Event]) -> Value { json!({"ok": true, "events": es.iter().map(event_json).collect::<Vec<_>>()}) }
fn err(msg: &str) -> Value { json!({"ok": false, "error": msg}) }

fn with_engine<R>(h: u32, f: impl FnOnce(&mut Engine) -> R) -> Option<R> {
    ENGINES.with(|e| e.borrow_mut().get_mut(h as usize - 1).and_then(|s| s.as_mut()).map(f))
}

/// Playlist JSON in; returns a handle (>= 1) or 0 when the playlist is invalid.
/// # Safety
/// `p`/`n` must be a valid buffer from `cue_alloc`.
#[no_mangle] pub unsafe extern "C" fn engine_new(p: *const u8, n: usize) -> u32 {
    let Ok(pl) = serde_json::from_slice::<Playlist>(input(p, n)) else { return 0 };
    let Ok(en) = Engine::new(pl) else { return 0 };
    ENGINES.with(|e| { let mut v = e.borrow_mut(); v.push(Some(en)); v.len() as u32 })
}
#[no_mangle] pub extern "C" fn engine_free(h: u32) { ENGINES.with(|e| { if let Some(s) = e.borrow_mut().get_mut((h as usize).wrapping_sub(1)) { *s = None; } }) }

/// Simple commands by name: play pause togglePlay stop next previous first last panic.
/// # Safety
/// `p`/`n` must be a valid buffer from `cue_alloc` (UTF-8 name, or JSON {"goto": name} / {"gotoId": id}).
#[no_mangle] pub unsafe extern "C" fn engine_command(h: u32, p: *const u8, n: usize, now_ms: f64) -> *mut u8 {
    let s = String::from_utf8_lossy(input(p, n)).to_string();
    let cmd = match s.as_str() {
        "play" => Some(Command::Play), "pause" => Some(Command::Pause), "togglePlay" => Some(Command::TogglePlay), "stop" => Some(Command::Stop),
        "next" => Some(Command::Next), "previous" => Some(Command::Previous), "first" => Some(Command::First), "last" => Some(Command::Last), "panic" => Some(Command::Panic),
        other => serde_json::from_str::<Value>(other).ok().and_then(|v| {
            if let Some(x) = v.get("goto").and_then(Value::as_str) { Some(Command::GotoCue(x.to_string())) }
            else { v.get("gotoId").and_then(Value::as_str).map(|x| Command::GotoCueId(x.to_string())) }
        }),
    };
    let Some(cmd) = cmd else { return out_json(&err("unknown command")) };
    match with_engine(h, |e| e.command(cmd, now_ms as u64)) { Some(es) => out_json(&events_json(&es)), None => out_json(&err("bad handle")) }
}
#[no_mangle] pub extern "C" fn engine_tick(h: u32, now_ms: f64) -> *mut u8 {
    match with_engine(h, |e| e.tick(now_ms as u64)) { Some(es) => out_json(&events_json(&es)), None => out_json(&err("bad handle")) }
}
#[no_mangle] pub extern "C" fn engine_status(h: u32) -> *mut u8 {
    match with_engine(h, |e| { let s = e.status(); json!({"ok": true, "currentName": s.current_name, "currentCueId": s.current_cue_id, "timeLeftMs": s.time_left_ms, "positionMs": s.position_ms, "state": state_name(s.state), "nextName": s.next_name}) }) {
        Some(v) => out_json(&v), None => out_json(&err("bad handle")) }
}
/// One received OSC packet: decode, route each message to a command, apply it. Unknown addresses are reported, not fatal.
/// # Safety
/// `p`/`n` must be a valid buffer from `cue_alloc`.
#[no_mangle] pub unsafe extern "C" fn osc_apply(h: u32, p: *const u8, n: usize, now_ms: f64) -> *mut u8 {
    let msgs = match decode_packet(input(p, n)) { Ok(m) => m, Err(e) => return out_json(&err(&format!("{e:?}"))) };
    let mut events = Vec::new(); let mut ignored = Vec::new();
    for m in &msgs {
        match route(m) {
            Ok(c) => match with_engine(h, |e| e.command(c, now_ms as u64)) { Some(es) => events.extend(es), None => return out_json(&err("bad handle")) },
            Err(e) => ignored.push(format!("{} {:?}", m.addr, e)),
        }
    }
    let mut v = events_json(&events); v["ignored"] = json!(ignored); out_json(&v)
}
/// Status as OSC replies: repeated [u32 LE length][packet bytes].
#[no_mangle] pub extern "C" fn osc_status(h: u32) -> *mut u8 {
    let Some(ms) = with_engine(h, |e| status_messages(&e.status())) else { return out(&[]) };
    let mut buf = Vec::new();
    for m in &ms { let b = encode(m); buf.extend_from_slice(&(b.len() as u32).to_le_bytes()); buf.extend_from_slice(&b); }
    out(&buf)
}
