//! In-memory implementation of [`SystemOps`] for tests and dry runs.

use super::*;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::Mutex;

#[derive(Default)]
pub struct MockOps {
    pub keys: Mutex<BTreeSet<String>>,
    pub values: Mutex<BTreeMap<(String, String), RegValue>>,
    pub services: Mutex<HashMap<String, StartType>>,
    pub tasks: Mutex<HashMap<String, bool>>,
    pub appx: Mutex<BTreeSet<String>>,
    /// script -> output; scripts not listed return "".
    pub scripts: Mutex<HashMap<String, String>>,
    pub ran: Mutex<Vec<String>>,
    pub driver: Mutex<HashMap<(Vendor, String), Setting>>,
}

impl MockOps {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn with_service(self, name: &str, s: StartType) -> Self {
        self.services.lock().unwrap().insert(name.into(), s);
        self
    }
    pub fn with_task(self, path: &str, enabled: bool) -> Self {
        self.tasks.lock().unwrap().insert(path.into(), enabled);
        self
    }
    pub fn with_appx(self, pkg: &str) -> Self {
        self.appx.lock().unwrap().insert(pkg.into());
        self
    }
    pub fn with_value(self, path: &str, name: &str, v: RegValue) -> Self {
        self.reg_set(path, name, &v).unwrap();
        self
    }
}

fn lc(s: &str) -> String {
    s.to_ascii_lowercase()
}

impl SystemOps for MockOps {
    fn driver_get(&self, vendor: Vendor, setting: &str) -> Result<Option<Setting>> {
        let d = self.driver.lock().unwrap();
        Ok(d.get(&(vendor, setting.into())).copied())
    }
    fn driver_set(&self, vendor: Vendor, setting: &str, value: Option<u32>) -> Result<()> {
        let mut d = self.driver.lock().unwrap();
        let s = d
            .get_mut(&(vendor, setting.into()))
            .ok_or_else(|| SysError::msg("no such setting"))?;
        *s = Setting {
            value,
            custom: value.is_some(),
        };
        Ok(())
    }
    fn reg_get(&self, path: &str, name: &str) -> Result<Option<RegValue>> {
        Ok(self
            .values
            .lock()
            .unwrap()
            .get(&(lc(path), lc(name)))
            .cloned())
    }
    fn reg_set(&self, path: &str, name: &str, value: &RegValue) -> Result<()> {
        split_hive(path)?;
        let mut keys = self.keys.lock().unwrap();
        for a in ancestors(&lc(path)) {
            keys.insert(a);
        }
        self.values
            .lock()
            .unwrap()
            .insert((lc(path), lc(name)), value.clone());
        Ok(())
    }
    fn reg_delete(&self, path: &str, name: &str) -> Result<()> {
        self.values.lock().unwrap().remove(&(lc(path), lc(name)));
        Ok(())
    }
    fn reg_value_names(&self, path: &str) -> Result<Vec<String>> {
        let key = lc(path);
        Ok(self
            .values
            .lock()
            .unwrap()
            .keys()
            .filter(|(k, _)| *k == key)
            .map(|(_, n)| n.clone())
            .collect())
    }
    fn reg_key_exists(&self, path: &str) -> Result<bool> {
        Ok(self.keys.lock().unwrap().contains(&lc(path)))
    }
    fn reg_delete_key_if_empty(&self, path: &str) -> Result<bool> {
        let p = lc(path);
        let has_values = self.values.lock().unwrap().keys().any(|(k, _)| *k == p);
        let prefix = format!("{p}\\");
        let mut keys = self.keys.lock().unwrap();
        let has_children = keys.iter().any(|k| k.starts_with(&prefix));
        if has_values || has_children {
            return Ok(false);
        }
        Ok(keys.remove(&p))
    }
    fn service_start(&self, name: &str) -> Result<Option<StartType>> {
        Ok(self.services.lock().unwrap().get(name).copied())
    }
    fn service_set_start(&self, name: &str, start: StartType) -> Result<()> {
        let mut s = self.services.lock().unwrap();
        match s.get_mut(name) {
            Some(v) => {
                *v = start;
                Ok(())
            }
            None => Err(SysError::msg(format!("service {name} not found"))),
        }
    }
    fn task_enabled(&self, path: &str) -> Result<Option<bool>> {
        Ok(self.tasks.lock().unwrap().get(path).copied())
    }
    fn task_set_enabled(&self, path: &str, enabled: bool) -> Result<()> {
        let mut t = self.tasks.lock().unwrap();
        match t.get_mut(path) {
            Some(v) => {
                *v = enabled;
                Ok(())
            }
            None => Err(SysError::msg(format!("task {path} not found"))),
        }
    }
    fn appx_installed(&self, package: &str) -> Result<bool> {
        Ok(self.appx.lock().unwrap().contains(package))
    }
    fn appx_remove(&self, package: &str) -> Result<()> {
        self.appx.lock().unwrap().remove(package);
        Ok(())
    }
    fn appx_restore(&self, package: &str) -> Result<()> {
        self.appx.lock().unwrap().insert(package.into());
        Ok(())
    }
    fn run(&self, script: &str) -> Result<String> {
        self.ran.lock().unwrap().push(script.into());
        Ok(self
            .scripts
            .lock()
            .unwrap()
            .get(script)
            .cloned()
            .unwrap_or_default())
    }
}
