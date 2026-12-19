//! The only general-purpose HTTP client in the app. Every request is written
//! to the network log, which the Network activity page displays.

use crate::store::Store;

pub async fn get_text(store: &Store, url: &str, purpose: &str) -> Result<String, String> {
    if !url.starts_with("https://") {
        return Err("only https URLs are allowed".into());
    }
    let client = reqwest::Client::builder()
        .user_agent(concat!("Lathe/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    let res = client.get(url).send().await;
    let out = match res {
        Ok(r) if r.status().is_success() => {
            let body = r.text().await.map_err(|e| e.to_string())?;
            if body.len() > 4 * 1024 * 1024 {
                Err("response too large".to_string())
            } else {
                Ok(body)
            }
        }
        Ok(r) => Err(format!("HTTP {}", r.status())),
        Err(e) => Err(e.to_string()),
    };
    let result = match &out {
        Ok(b) => format!("ok, {} bytes", b.len()),
        Err(e) => format!("error: {e}"),
    };
    store.log_network("GET", url, purpose, &result);
    out
}
