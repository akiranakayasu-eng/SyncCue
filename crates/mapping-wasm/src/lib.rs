//! JSON facade over stage-core for the SyncCue mapping panel (WebAssembly, no wasm-bindgen).
//! Functions that return data return a pointer to [u32 LE length][bytes]; free it with `map_free(ptr, 4 + length)`.
use serde::Deserialize;
use serde_json::{json, Value};
use stage_core::{Screen, Surface, P2};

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
fn err(msg: &str) -> *mut u8 { out_json(&json!({"ok": false, "error": msg})) }
unsafe fn input<'a>(p: *const u8, n: usize) -> &'a [u8] { std::slice::from_raw_parts(p, n) }

#[no_mangle] pub extern "C" fn map_alloc(n: usize) -> *mut u8 { let mut b = vec![0u8; n].into_boxed_slice(); let p = b.as_mut_ptr(); std::mem::forget(b); p }
/// # Safety
/// `p` and `n` must come from `map_alloc(n)` or from a returned buffer (`4 + length`).
#[no_mangle] pub unsafe extern "C" fn map_free(p: *mut u8, n: usize) { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n))); }

#[derive(Deserialize)] struct StagePointsIn { surface: Surface, uv: Vec<[f64; 2]> }
#[derive(Deserialize)] struct PointIn { surface: Surface, q: [f64; 2] }
#[derive(Deserialize)] struct ScreenIn { screen: Screen, q: [f64; 2] }

/// `{surface, uv:[[u,v],...]}` -> `{ok, points:[[x,y],...]}` (Stage coordinates).
/// # Safety
/// `p`/`n` must be a valid buffer from `map_alloc` (UTF-8 JSON).
#[no_mangle] pub unsafe extern "C" fn map_stage_points(p: *const u8, n: usize) -> *mut u8 {
    let Ok(i) = serde_json::from_slice::<StagePointsIn>(input(p, n)) else { return err("bad input") };
    if let Err(e) = i.surface.validate() { return err(&format!("{e:?}")); }
    let pts: Vec<[f64; 2]> = i.uv.iter().map(|uv| { let s = i.surface.stage_point(uv[0], uv[1]); [s.x, s.y] }).collect();
    out_json(&json!({"ok": true, "points": pts}))
}
/// `{surface, q:[x,y]}` -> `{ok, uv:[u,v]|null}`: the surface point under a Stage point (may lie outside 0..1).
/// # Safety
/// `p`/`n` must be a valid buffer from `map_alloc` (UTF-8 JSON).
#[no_mangle] pub unsafe extern "C" fn map_surface_point_at(p: *const u8, n: usize) -> *mut u8 {
    let Ok(i) = serde_json::from_slice::<PointIn>(input(p, n)) else { return err("bad input") };
    if let Err(e) = i.surface.validate() { return err(&format!("{e:?}")); }
    let uv = i.surface.surface_point_at(P2::new(i.q[0], i.q[1])).map(|u| [u.x, u.y]);
    out_json(&json!({"ok": true, "uv": uv}))
}
/// `{screen, q:[x,y]}` -> `{ok, frame:[fx,fy]|null}`: a Stage point in a projector's frame (0..1 inside it).
/// # Safety
/// `p`/`n` must be a valid buffer from `map_alloc` (UTF-8 JSON).
#[no_mangle] pub unsafe extern "C" fn map_stage_to_frame(p: *const u8, n: usize) -> *mut u8 {
    let Ok(i) = serde_json::from_slice::<ScreenIn>(input(p, n)) else { return err("bad input") };
    let f = i.screen.stage_to_frame(P2::new(i.q[0], i.q[1])).map(|u| [u.x, u.y]);
    out_json(&json!({"ok": true, "frame": f}))
}
