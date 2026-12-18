//! Facade over gen-core for the SyncCue patterns panel (WebAssembly, no wasm-bindgen).
//! `gen_render(kind, a, b, w, h)` returns a pointer to [u32 LE length][RGBA8 bytes]; length 0 means refused. Free with `gen_free(ptr, 4 + length)`.
//! kind: 0 grid(cell=a,line=b) 1 color bars 2 gray ramp(steps=a) 3 checker(cell=a) 4 outline(border=a)
use gen_core::{render, Pattern};

#[no_mangle] pub extern "C" fn gen_render(kind: u32, a: u32, b: u32, w: u32, h: u32) -> *mut u8 {
    let p = match kind {
        0 => Pattern::Grid { cell: a, line: b },
        1 => Pattern::ColorBars,
        2 => Pattern::GrayRamp { steps: a },
        3 => Pattern::Checker { cell: a },
        4 => Pattern::Outline { border: a },
        _ => return pack(&[]),
    };
    match render(p, w, h) { Ok(px) => pack(&px), Err(_) => pack(&[]) }
}
fn pack(bytes: &[u8]) -> *mut u8 {
    let mut v = Vec::with_capacity(4 + bytes.len());
    v.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    v.extend_from_slice(bytes);
    let mut b = v.into_boxed_slice(); let p = b.as_mut_ptr(); std::mem::forget(b); p
}
/// # Safety
/// `p` and `n` must come from a buffer returned by `gen_render` (`n = 4 + length`).
#[no_mangle] pub unsafe extern "C" fn gen_free(p: *mut u8, n: usize) { drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n))); }
