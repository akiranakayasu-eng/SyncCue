//! Facade over syncplayer-proto's master side for SyncCue's Electron main (WebAssembly, no wasm-bindgen).
//! Replies are a pointer to [u32 LE length][bytes]; free with `m_free(ptr, 4 + length)`. UDP and the clock are the caller's.
//! `m_poll` returns repeated [u32 len][encoded message]; `m_send` returns JSON {"seq":n,"short_lead":bool} (empty on a bad command).
//! `m_pong` returns the encoded reply to an encoded ping (empty if it is not a ping). `m_kind` returns the message kind ("b","p","h",...) of encoded bytes (empty if undecodable).
use std::collections::HashMap;
use std::sync::Mutex;
use syncplayer_proto::cue_msg::CueCmd;
use syncplayer_proto::master_out::MasterOut;
use syncplayer_proto::message::Message;

static MASTERS: Mutex<Option<(u32, HashMap<u32, MasterOut>)>> = Mutex::new(None);
fn with<R>(f: impl FnOnce(&mut HashMap<u32, MasterOut>, &mut u32) -> R) -> R {
    let mut g = MASTERS.lock().unwrap(); let (n, m) = g.get_or_insert_with(|| (0, HashMap::new())); f(m, n)
}
fn pack(bytes: &[u8]) -> *mut u8 {
    let mut v = Vec::with_capacity(4 + bytes.len());
    v.extend_from_slice(&(bytes.len() as u32).to_le_bytes()); v.extend_from_slice(bytes);
    let mut b = v.into_boxed_slice(); let p = b.as_mut_ptr(); std::mem::forget(b); p
}
fn input<'a>(p: *const u8, n: usize) -> &'a [u8] { unsafe { std::slice::from_raw_parts(p, n) } }
fn text<'a>(p: *const u8, n: usize) -> Option<&'a str> { if n == 0 { None } else { std::str::from_utf8(input(p, n)).ok() } }

#[no_mangle] pub extern "C" fn m_alloc(n: usize) -> *mut u8 { let mut v = vec![0u8; n]; let p = v.as_mut_ptr(); std::mem::forget(v); p }
/// # Safety
/// `p`,`n` come from `m_alloc(n)` or from a reply (`n = 4 + length`).
#[no_mangle] pub unsafe extern "C" fn m_free(p: *mut u8, n: usize) { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n))); }

/// Creates a master. `name` / `ver` may be empty. Returns a handle (>= 1).
#[no_mangle] pub extern "C" fn m_new(mid: *const u8, mid_n: usize, since: f64, name: *const u8, name_n: usize, ver: *const u8, ver_n: usize) -> u32 {
    let m = MasterOut::new(text(mid, mid_n).unwrap_or("synccue"), since, text(name, name_n), text(ver, ver_n));
    with(|map, n| { *n += 1; map.insert(*n, m); *n })
}
#[no_mangle] pub extern "C" fn m_free_handle(h: u32) { with(|map, _| { map.remove(&h); }) }
#[no_mangle] pub extern "C" fn m_poll(h: u32, now: f64) -> *mut u8 {
    let msgs = with(|map, _| map.get_mut(&h).map(|m| m.poll(now)).unwrap_or_default());
    let mut out = Vec::new(); for m in msgs { let e = m.encode(); out.extend_from_slice(&(e.len() as u32).to_le_bytes()); out.extend_from_slice(&e); }
    pack(&out)
}
#[no_mangle] pub extern "C" fn m_send(h: u32, cmd_json: *const u8, cmd_n: usize, now: f64) -> *mut u8 {
    let Ok(cmd) = serde_json::from_slice::<CueCmd>(input(cmd_json, cmd_n)) else { return pack(&[]) };
    match with(|map, _| map.get_mut(&h).map(|m| m.send_cmd(cmd, now))) {
        Some(s) => pack(format!("{{\"seq\":{},\"short_lead\":{}}}", s.seq, s.short_lead).as_bytes()),
        None => pack(&[]),
    }
}
#[no_mangle] pub extern "C" fn m_pong(ping: *const u8, ping_n: usize, t2: f64, t3: f64) -> *mut u8 {
    match Message::decode(input(ping, ping_n)).and_then(|p| MasterOut::pong(&p, t2, t3)) { Some(m) => pack(&m.encode()), None => pack(&[]) }
}
#[no_mangle] pub extern "C" fn m_kind(d: *const u8, n: usize) -> *mut u8 {
    match Message::decode(input(d, n)) { Some(m) => pack(m.k.as_bytes()), None => pack(&[]) }
}

// No random source in this module (the master side never needs one); refuse rather than fake it.
fn no_random(_: &mut [u8]) -> Result<(), getrandom::Error> { Err(getrandom::Error::UNSUPPORTED) }
getrandom::register_custom_getrandom!(no_random);
