use crate::ocr::OcrBlock;
use crate::settings::AppSettings;
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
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

fn extract_json_string_array(raw: &str) -> Option<Vec<String>> {
    let trimmed = raw.trim();
    let cleaned = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .unwrap_or(trimmed)
        .strip_suffix("```")
        .unwrap_or(trimmed)
        .trim();

    if let Ok(arr) = serde_json::from_str::<Vec<String>>(cleaned) {
        return Some(arr);
    }

    // Try extracting the outermost [...] slice
    let start = cleaned.find('[')?;
    let end = cleaned.rfind(']')?;
    if end > start {
        serde_json::from_str::<Vec<String>>(&cleaned[start..=end]).ok()
    } else {
        None
    }
}

fn translate_blocks_custom_ai(
    blocks: &[OcrBlock],
    settings: &AppSettings,
) -> Result<Vec<String>, String> {
    if blocks.is_empty() {
        return Ok(Vec::new());
    }

    let base = settings.ai_base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("AI Base URL is empty. Please configure it in Preferences.".to_string());
    }
    let model = settings.ai_model.trim();
    if model.is_empty() {
        return Err("AI Model is empty. Please configure it in Preferences.".to_string());
    }

    let endpoint = if base.ends_with("/chat/completions") {
        base.to_string()
    } else {
        format!("{base}/chat/completions")
    };

    let texts: Vec<&str> = blocks.iter().map(|b| b.text.as_str()).collect();
    let input_json = serde_json::to_string(&texts)
        .map_err(|e| format!("Failed to serialize OCR texts: {e}"))?;

    let system_prompt = format!(
        "You are a precise UI/screenshot translator. Translate every string in the provided JSON array into {}. Return ONLY a valid JSON array of strings with the exact same length and order. Keep translations concise so they fit cleanly into the original UI bounding boxes. Do not add markdown fences or explanations.",
        settings.target_language
    );

    let payload = json!({
        "model": model,
        "temperature": 0.1,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": input_json }
        ]
    });

    let client = shared_http_client()?;
    let mut req = client
        .post(&endpoint)
        .timeout(Duration::from_secs(25))
        .json(&payload);
    let api_key = settings.ai_api_key.trim();
    if !api_key.is_empty() {
        req = req.bearer_auth(api_key);
    }

    let resp = req
        .send()
        .map_err(|e| format!("Custom AI translation request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().unwrap_or_default();
        return Err(format!("Custom AI HTTP {status}: {err_text}"));
    }

    let body: Value = resp
        .json()
        .map_err(|e| format!("Failed to parse AI response JSON: {e}"))?;

    let content = body
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "AI response missing choices[0].message.content".to_string())?;

    let arr = extract_json_string_array(content)
        .ok_or_else(|| "AI did not return a valid JSON string array".to_string())?;

    if arr.len() != blocks.len() {
        return Err(format!(
            "AI returned {} translations for {} text blocks",
            arr.len(),
            blocks.len()
        ));
    }

    Ok(arr)
}

pub fn translate_ocr_blocks(
    blocks: Vec<OcrBlock>,
    settings: &AppSettings,
) -> Result<Vec<TranslatedBlock>, String> {
    if blocks.is_empty() {
        return Ok(Vec::new());
    }

    let translated_texts = if settings.translation_provider == "custom_ai" {
        translate_blocks_custom_ai(&blocks, settings)?
    } else {
        translate_blocks_builtin(&blocks, &settings.target_language)?
    };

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
