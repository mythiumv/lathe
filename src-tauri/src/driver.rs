//! Graphics driver settings: NVIDIA through NVAPI, AMD through ADLX. Both
//! libraries are installed by the driver.

use crate::sys::{Result, SysError};
use serde::{Deserialize, Serialize};
use std::ffi::c_void;
use windows::core::{s, HSTRING, PCSTR};
use windows::Win32::Foundation::HMODULE;
use windows::Win32::System::LibraryLoader::{
    GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Vendor {
    Nvidia,
    Amd,
}

/// What a driver reports for one setting.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Setting {
    /// None when NVIDIA uses its built-in default.
    pub value: Option<u32>,
    /// False when the value is the driver's own, so revert resets it.
    pub custom: bool,
}

/// None when there is no such driver, or the card lacks the setting.
pub fn get(vendor: Vendor, setting: &str) -> Result<Option<Setting>> {
    match vendor {
        Vendor::Nvidia => nvidia::Session::open()?.map(|s| s.get(setting)).transpose(),
        Vendor::Amd => amd::access(amd::DLL, setting, None),
    }
}

/// Set a value, or go back to the driver's own with `None` (NVIDIA only).
pub fn set(vendor: Vendor, setting: &str, value: Option<u32>) -> Result<()> {
    let missing = || SysError::msg("the graphics driver does not offer this setting");
    match vendor {
        Vendor::Nvidia => {
            let s = nvidia::Session::open()?.ok_or_else(missing)?;
            s.set(setting, value)?;
            s.save()
        }
        Vendor::Amd => {
            let value = value.ok_or_else(|| SysError::msg("no value recorded"))?;
            amd::access(amd::DLL, setting, Some(value))?
                .map(|_| ())
                .ok_or_else(missing)
        }
    }
}

/// Loads a driver library by name from System32 only, because Lathe is elevated.
/// It stays loaded: drivers do not like being unloaded.
fn load(dll: &str) -> Option<HMODULE> {
    unsafe { LoadLibraryExW(&HSTRING::from(dll), None, LOAD_LIBRARY_SEARCH_SYSTEM32) }.ok()
}

/// # Safety
/// `F` must be a function pointer type that matches the export.
unsafe fn export<F: Copy>(lib: HMODULE, name: PCSTR) -> Option<F> {
    let f = GetProcAddress(lib, name)?;
    Some(std::mem::transmute_copy(&f))
}

fn check(what: &str, code: i32) -> Result<()> {
    match code {
        0 => Ok(()),
        c => Err(SysError::msg(format!(
            "graphics driver: {what} failed ({c})"
        ))),
    }
}

mod nvidia {
    use super::*;

    type Handle = *mut c_void;
    const NOT_FOUND: i32 = -160;

    /// NVDRS_SETTING_V1 from nvapi.h. The two unions are as large as their
    /// largest member, a length and 4096 bytes.
    #[repr(C, packed(4))]
    struct Raw {
        version: u32,
        name: [u16; 2048],
        id: u32,
        kind: u32,
        location: u32,
        is_predefined: u32,
        predefined_valid: u32,
        predefined: [u32; 1025],
        current: [u32; 1025],
    }
    const SIZE: usize = std::mem::size_of::<Raw>();
    const _: () = assert!(SIZE == 12320);

    /// IDs from NvApiDriverSettings.h.
    fn id(setting: &str) -> Result<u32> {
        Ok(match setting {
            "powerMode" => 0x1057_EB71,
            "maxQueuedFrames" => 0x007B_A09E,
            "textureQuality" => 0x00CE_2691,
            "shaderCacheMb" => 0x00AC_8497,
            "vsync" => 0x00A8_79CF,
            _ => return Err(SysError::msg(format!("unknown setting {setting}"))),
        })
    }

    /// Function IDs from nvapi_interface.h.
    unsafe fn function<F: Copy>(id: u32) -> Result<F> {
        let query: Option<unsafe extern "C" fn(u32) -> *const c_void> =
            load("nvapi64.dll").and_then(|l| export(l, s!("nvapi_QueryInterface")));
        let p = query.map_or(std::ptr::null(), |q| q(id));
        if p.is_null() {
            return Err(SysError::msg("the NVIDIA driver lacks a needed function"));
        }
        Ok(std::mem::transmute_copy(&p))
    }

    /// The driver settings, loaded in memory. Changes count after `save`.
    pub struct Session {
        session: Handle,
        profile: Handle,
    }

    impl Session {
        /// None without an NVIDIA driver.
        pub fn open() -> Result<Option<Self>> {
            type Init = unsafe extern "C" fn() -> i32;
            type Create = unsafe extern "C" fn(*mut Handle) -> i32;
            type Load = unsafe extern "C" fn(Handle) -> i32;
            type Base = unsafe extern "C" fn(Handle, *mut Handle) -> i32;
            if load("nvapi64.dll").is_none() {
                return Ok(None);
            }
            unsafe {
                // Fails when the driver is installed but no NVIDIA card is active.
                if function::<Init>(0x0150_e828)?() != 0 {
                    return Ok(None);
                }
                let mut s = Session {
                    session: std::ptr::null_mut(),
                    profile: std::ptr::null_mut(),
                };
                check(
                    "create session",
                    function::<Create>(0x0694_d52e)?(&mut s.session),
                )?;
                check("load settings", function::<Load>(0x375d_bd6b)?(s.session))?;
                check(
                    "base profile",
                    function::<Base>(0xda84_66a0)?(s.session, &mut s.profile),
                )?;
                Ok(Some(s))
            }
        }

        pub fn get(&self, setting: &str) -> Result<Setting> {
            type Get = unsafe extern "C" fn(Handle, Handle, u32, *mut Raw) -> i32;
            let mut raw = Self::raw();
            let code = unsafe {
                function::<Get>(0x73bf_8338)?(self.session, self.profile, id(setting)?, &mut *raw)
            };
            if code == NOT_FOUND {
                return Ok(Setting {
                    value: None,
                    custom: false,
                });
            }
            check("read setting", code)?;
            Ok(Setting {
                value: Some({ raw.current }[0]),
                custom: raw.is_predefined == 0,
            })
        }

        pub fn set(&self, setting: &str, value: Option<u32>) -> Result<()> {
            type Set = unsafe extern "C" fn(Handle, Handle, *mut Raw) -> i32;
            type Reset = unsafe extern "C" fn(Handle, Handle, u32) -> i32;
            let id = id(setting)?;
            let Some(value) = value else {
                let code =
                    unsafe { function::<Reset>(0x53f0_381e)?(self.session, self.profile, id) };
                return match code {
                    NOT_FOUND => Ok(()),
                    c => check("reset setting", c),
                };
            };
            let mut raw = Self::raw();
            raw.id = id;
            let mut current = [0; 1025];
            current[0] = value;
            raw.current = current;
            check("change setting", unsafe {
                function::<Set>(0x577d_d202)?(self.session, self.profile, &mut *raw)
            })
        }

        pub fn save(&self) -> Result<()> {
            type Save = unsafe extern "C" fn(Handle) -> i32;
            check("save settings", unsafe {
                function::<Save>(0xfcbc_7e14)?(self.session)
            })
        }

        /// Type 0 is a 32-bit number.
        fn raw() -> Box<Raw> {
            let mut raw: Box<Raw> = Box::new(unsafe { std::mem::zeroed() });
            raw.version = SIZE as u32 | 1 << 16;
            raw
        }
    }

    impl Drop for Session {
        fn drop(&mut self) {
            type Destroy = unsafe extern "C" fn(Handle) -> i32;
            unsafe {
                if let Ok(f) = function::<Destroy>(0xdad9_cff8) {
                    f(self.session);
                }
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        /// Uses the real driver when there is one, but never saves, so the PC's
        /// settings stay as they are.
        #[test]
        fn settings_change_and_reset_in_memory() {
            let Ok(Some(s)) = Session::open() else {
                return;
            };
            for (name, value) in [
                ("powerMode", 1),
                ("maxQueuedFrames", 1),
                ("textureQuality", 20),
                ("shaderCacheMb", u32::MAX),
                ("vsync", 0x0841_6747),
            ] {
                println!("{name}: {:?}", s.get(name).unwrap());
                // The user may have changed it, so start from the driver's own value.
                s.set(name, None).unwrap();
                let own = s.get(name).unwrap();
                assert!(!own.custom, "{name}");
                s.set(name, Some(value)).unwrap();
                assert_eq!(s.get(name).unwrap().value, Some(value), "{name}");
                s.set(name, None).unwrap();
                assert_eq!(s.get(name).unwrap(), own, "{name}");
            }
            assert!(s.get("nope").is_err());
        }
    }
}

/// ADLX objects are C++ interfaces: a pointer to a table of functions. The
/// numbers below are positions in those tables, from the C part of AMD's
/// headers. `tests/fake_adlx.c` checks them against the header.
mod amd {
    use super::*;

    pub const DLL: &str = "amdadlx64.dll";
    type Obj = *mut c_void;
    const DISCRETE: i32 = 2;
    const OVERRIDE: i32 = 2;

    enum Kind {
        /// Positions of IsEnabled and SetEnabled.
        Switch(usize, usize),
        VSync,
        Tessellation,
    }

    /// Position of the getter in IADLX3DSettingsServices, and how to use the result.
    fn feature(setting: &str) -> Result<(usize, Kind)> {
        Ok(match setting {
            "antiLag" => (3, Kind::Switch(4, 5)),
            "chill" => (4, Kind::Switch(4, 8)),
            "imageSharpening" => (6, Kind::Switch(4, 7)),
            "enhancedSync" => (7, Kind::Switch(4, 5)),
            "vsync" => (8, Kind::VSync),
            "tessellation" => (13, Kind::Tessellation),
            _ => return Err(SysError::msg(format!("unknown setting {setting}"))),
        })
    }

    /// # Safety
    /// `o` must be a live ADLX object and `F` the type of its function `i`.
    unsafe fn method<F: Copy>(o: Obj, i: usize) -> F {
        let table = *(o as *const *const *const c_void);
        std::mem::transmute_copy(&*table.add(i))
    }

    /// An object that is released on drop.
    struct Ref(Obj);
    impl Drop for Ref {
        fn drop(&mut self) {
            unsafe { method::<unsafe extern "system" fn(Obj) -> i32>(self.0, 1)(self.0) };
        }
    }

    unsafe fn object(what: &str, call: impl FnOnce(*mut Obj) -> i32) -> Result<Ref> {
        let mut o = std::ptr::null_mut();
        check(what, call(&mut o))?;
        if o.is_null() {
            return Err(SysError::msg(format!("graphics driver: {what} is empty")));
        }
        Ok(Ref(o))
    }

    unsafe fn read<T: Default>(o: &Ref, i: usize) -> Result<T> {
        let mut v = T::default();
        let f: unsafe extern "system" fn(Obj, *mut T) -> i32 = method(o.0, i);
        check("read setting", f(o.0, &mut v))?;
        Ok(v)
    }

    unsafe fn write<T>(o: &Ref, i: usize, v: T) -> Result<()> {
        let f: unsafe extern "system" fn(Obj, T) -> i32 = method(o.0, i);
        check("change setting", f(o.0, v))
    }

    struct Terminate(unsafe extern "C" fn() -> i32);
    impl Drop for Terminate {
        fn drop(&mut self) {
            unsafe { (self.0)() };
        }
    }

    /// Reads a setting, after changing it when `new` is given. None without an
    /// AMD driver or when the card lacks the setting.
    pub fn access(dll: &str, setting: &str, new: Option<u32>) -> Result<Option<Setting>> {
        type Version = unsafe extern "C" fn(*mut u64) -> i32;
        type Init = unsafe extern "C" fn(u64, *mut Obj) -> i32;
        type Get = unsafe extern "system" fn(Obj, *mut Obj) -> i32;
        type At = unsafe extern "system" fn(Obj, u32, *mut Obj) -> i32;
        type Feature = unsafe extern "system" fn(Obj, Obj, *mut Obj) -> i32;
        // ADLX is started and stopped for the whole process.
        static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());

        let (position, kind) = feature(setting)?;
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let Some(lib) = load(dll) else {
            return Ok(None);
        };
        unsafe {
            let (Some(version), Some(init), Some(end)) = (
                export::<Version>(lib, s!("ADLXQueryFullVersion")),
                export::<Init>(lib, s!("ADLXInitialize")),
                export(lib, s!("ADLXTerminate")),
            ) else {
                return Ok(None);
            };
            // Asking for the driver's own version always fits: newer ones only add functions.
            let mut v = 0;
            check("version", version(&mut v))?;
            let mut system = std::ptr::null_mut();
            if init(v, &mut system) != 0 || system.is_null() {
                return Ok(None);
            }
            // Dropped last, after every object below.
            let _end = Terminate(end);

            let gpus = object("list of cards", |o| method::<Get>(system, 1)(system, o))?;
            let size: unsafe extern "system" fn(Obj) -> u32 = method(gpus.0, 3);
            let mut gpu = None;
            for i in 0..size(gpus.0) {
                let g = object("card", |o| method::<At>(gpus.0, 11)(gpus.0, i, o))?;
                let discrete = read::<i32>(&g, 5)? == DISCRETE;
                if discrete || gpu.is_none() {
                    gpu = Some(g);
                }
                if discrete {
                    break;
                }
            }
            let Some(gpu) = gpu else { return Ok(None) };
            let services = object("3D settings", |o| method::<Get>(system, 7)(system, o))?;
            let f = object(setting, |o| {
                method::<Feature>(services.0, position)(services.0, gpu.0, o)
            })?;
            if read::<u8>(&f, 3)? == 0 {
                return Ok(None);
            }
            if let Some(v) = new {
                match kind {
                    Kind::Switch(_, set) => write(&f, set, (v != 0) as u8)?,
                    Kind::VSync => write(&f, 6, v as i32)?,
                    Kind::Tessellation => {
                        let (mode, level) = ((v >> 8) as i32, (v & 0xff) as i32);
                        write(&f, 6, mode)?;
                        if mode == OVERRIDE {
                            write(&f, 7, level)?;
                        }
                    }
                }
            }
            let value = match kind {
                Kind::Switch(get, _) => read::<u8>(&f, get)? as u32,
                Kind::VSync => read::<i32>(&f, 5)? as u32,
                // The mode, and the level in the low byte when it counts.
                Kind::Tessellation => match read::<i32>(&f, 4)? {
                    OVERRIDE => (OVERRIDE as u32) << 8 | read::<i32>(&f, 5)? as u32,
                    mode => (mode as u32) << 8,
                },
            };
            Ok(Some(Setting {
                value: Some(value),
                custom: true,
            }))
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        /// Needs the stand-in driver; see `tests/fake_adlx.c`.
        #[test]
        #[ignore]
        fn matches_the_layout_in_amds_header() {
            let dll = std::env::var("LATHE_FAKE_ADLX").unwrap();
            let get = |s: &str| access(&dll, s, None).unwrap().unwrap().value.unwrap();
            let set = |s: &str, v| access(&dll, s, Some(v)).unwrap().unwrap().value.unwrap();
            for name in ["antiLag", "chill", "imageSharpening"] {
                assert_eq!((get(name), set(name, 1), get(name)), (0, 1, 1), "{name}");
                assert_eq!(set(name, 0), 0, "{name}");
            }
            // The stand-in's card does not have this one.
            assert_eq!(access(&dll, "enhancedSync", None).unwrap(), None);
            assert_eq!((get("vsync"), set("vsync", 0)), (1, 0));
            assert_eq!(
                (get("tessellation"), set("tessellation", 0x208)),
                (0, 0x208)
            );
            assert_eq!(set("tessellation", 0), 0);
        }
    }
}
