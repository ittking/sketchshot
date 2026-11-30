use crate::ocr::OcrBlock;
use crate::settings::AppSettings;
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedBlock {
    pub original_text: String,
    pub translated_text: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

const BROWSER_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

fn shared_http_client() -> Result<&'static Client, String> {
    static CLIENT: OnceLock<Result<Client, String>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            Client::builder()
                .user_agent(BROWSER_UA)
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(12))
                .pool_idle_timeout(Duration::from_secs(60))
                .build()
                .map_err(|e| format!("Failed to build HTTP client: {e}"))
        })
        .as_ref()
        .map_err(|e| e.clone())
}

fn should_translate_text(text: &str) -> bool {
    text.chars().any(|c| c.is_alphabetic())
}

fn parse_google_translate_json(body: &Value) -> Option<String> {
    let sentences = body.get(0)?.as_array()?;
    let mut out = String::new();
    for seg in sentences {
        if let Some(part) = seg.get(0).and_then(|v| v.as_str()) {
            out.push_str(part);
        }
    }
    Some(out)
}

fn translate_single_google_with_client(
    client: &Client,
    client_param: &str,
    text: &str,
    target_lang: &str,
) -> Result<String, String> {
    let resp = client
        .post("https://translate.googleapis.com/translate_a/single")
        .query(&[
            ("client", client_param),
            ("sl", "auto"),
            ("tl", target_lang),
            ("dt", "t"),
        ])
        .form(&[("q", text)])
        .send()
        .map_err(|e| format!("Built-in translation request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Built-in translation HTTP {}", resp.status()));
    }

    let body: Value = resp
        .json()
        .map_err(|e| format!("Invalid built-in translation response: {e}"))?;

    let out = parse_google_translate_json(&body)
        .ok_or_else(|| "Unexpected built-in translation JSON structure".to_string())?;

    if out.is_empty() {
        Ok(text.to_string())
    } else {
        Ok(out)
    }
}

fn translate_single_builtin(client: &Client, text: &str, target_lang: &str) -> Result<String, String> {
    // Prefer `dict-chrome-ex` (far less prone to rate limits / 429 blocks), fall back to `gtx`
    match translate_single_google_with_client(client, "dict-chrome-ex", text, target_lang) {
        Ok(res) => Ok(res),
        Err(first_err) => {
            translate_single_google_with_client(client, "gtx", text, target_lang)
                .map_err(|second_err| format!("{first_err}; fallback failed: {second_err}"))
        }
    }
}

fn translate_chunk_builtin(
    client: &Client,
    texts: &[String],
    target_lang: &str,
) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(Vec::new());
    }
    if texts.len() == 1 {
        let single = translate_single_builtin(client, &texts[0], target_lang)?;
        return Ok(vec![single]);
    }

    // Newline-delimited POST batching: Google Translate preserves `\n` line breaks 1:1
    let joined = texts.join("\n");
    if let Ok(batch_result) = translate_single_builtin(client, &joined, target_lang) {
        let parts: Vec<String> = batch_result
            .lines()
            .map(|s| s.trim().to_string())
            .collect();
        if parts.len() == texts.len() {
            return Ok(parts);
        }
    }

    // If line count ever mismatches, translate items in parallel (bounded concurrency)
    let mut results: Vec<Result<String, String>> = (0..texts.len())
        .map(|_| Err("Unpopulated".to_string()))
        .collect();

    const MAX_WORKERS: usize = 6;
    let worker_count = texts.len().min(MAX_WORKERS);
    let chunk_size = (texts.len() + worker_count - 1) / worker_count;

    std::thread::scope(|s| {
        for (worker_idx, out_slice) in results.chunks_mut(chunk_size).enumerate() {
            let start = worker_idx * chunk_size;
            let in_slice = &texts[start..start + out_slice.len()];
            s.spawn(move || {
                for (i, text) in in_slice.iter().enumerate() {
                    out_slice[i] = translate_single_builtin(client, text, target_lang);
                }
            });
        }
    });

    results.into_iter().collect()
}

fn translate_blocks_builtin(
    blocks: &[OcrBlock],
    target_lang: &str,
) -> Result<Vec<String>, String> {
    if blocks.is_empty() {
        return Ok(Vec::new());
    }
    let client = shared_http_client()?;

    // Partition into translatable items and passthrough items (numbers/symbols)
    let mut output: Vec<String> = blocks.iter().map(|b| b.text.clone()).collect();
    let mut translatable: Vec<(usize, String)> = Vec::new();
    for (idx, b) in blocks.iter().enumerate() {
        if should_translate_text(&b.text) {
            let clean = b
                .text
                .replace('\r', " ")
                .replace('\n', " ")
                .trim()
                .to_string();
            if !clean.is_empty() {
                translatable.push((idx, clean));
            }
        }
    }

    if translatable.is_empty() {
        return Ok(output);
    }

    // Split into reasonably sized batches (max 35 lines or ~2200 chars per POST request)
    let mut batches: Vec<Vec<(usize, String)>> = Vec::new();
    let mut current_batch: Vec<(usize, String)> = Vec::new();
    let mut current_chars = 0usize;

    for item in translatable {
        let item_len = item.1.len() + 1;
        if !current_batch.is_empty()
            && (current_batch.len() >= 35 || current_chars + item_len > 2200)
        {
            batches.push(std::mem::take(&mut current_batch));
            current_chars = 0;
        }
        current_chars += item_len;
        current_batch.push(item);
    }
    if !current_batch.is_empty() {
        batches.push(current_batch);
    }

    // Run batches in parallel if there are multiple
    let mut batch_results: Vec<Result<Vec<String>, String>> = (0..batches.len())
        .map(|_| Err("Unpopulated".to_string()))
        .collect();

    std::thread::scope(|s| {
        for (batch, slot) in batches.iter().zip(batch_results.iter_mut()) {
            let texts: Vec<String> = batch.iter().map(|(_, t)| t.clone()).collect();
            s.spawn(move || {
                *slot = translate_chunk_builtin(client, &texts, target_lang);
            });
        }
    });

    for (batch, res) in batches.into_iter().zip(batch_results) {
        let translated_list = res?;
        for ((orig_idx, _), translated_text) in batch.into_iter().zip(translated_list) {
            output[orig_idx] = translated_text;
        }
    }

    Ok(output)
}

pub fn translate_ocr_blocks(
    blocks: Vec<OcrBlock>,
    settings: &AppSettings,
) -> Result<Vec<TranslatedBlock>, String> {
    if blocks.is_empty() {
        return Ok(Vec::new());
    }

    let translated_texts = translate_blocks_builtin(&blocks, &settings.target_language)?;

    Ok(blocks
        .into_iter()
        .zip(translated_texts)
        .map(|(b, translated_text)| TranslatedBlock {
            original_text: b.text,
            translated_text,
            x: b.x,
            y: b.y,
            width: b.width,
            height: b.height,
        })
        .collect())
}

pub fn test_translation_settings(settings: &AppSettings) -> Result<String, String> {
    let sample = vec![OcrBlock {
        text: "Hello world".to_string(),
        x: 0.0,
        y: 0.0,
        width: 1.0,
        height: 1.0,
    }];
    let res = translate_ocr_blocks(sample, settings)?;
    Ok(res
        .first()
        .map(|b| b.translated_text.clone())
        .unwrap_or_else(|| "OK".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn should_translate_skips_numbers_and_symbols() {
        assert!(!should_translate_text(""));
        assert!(!should_translate_text("   12345  "));
        assert!(!should_translate_text("2026-11-30 22:50:00"));
        assert!(!should_translate_text("--- !@#$%"));
        assert!(should_translate_text("Hello world"));
        assert!(should_translate_text("截图工具"));
    }

    #[test]
    fn parse_google_translate_json_joins_segments() {
        let body = json!([
            [
                ["你好，", "Hello, ", null, null, 1],
                ["世界！", "world!", null, null, 1]
            ],
            null,
            "en"
        ]);
        assert_eq!(
            parse_google_translate_json(&body),
            Some("你好，世界！".to_string())
        );
        assert_eq!(parse_google_translate_json(&json!({})), None);
    }
}
