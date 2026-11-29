use crate::ocr::OcrBlock;
use crate::settings::AppSettings;
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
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

fn build_http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))
}

fn translate_single_builtin(client: &Client, text: &str, target_lang: &str) -> Result<String, String> {
    let resp = client
        .get("https://translate.googleapis.com/translate_a/single")
        .query(&[
            ("client", "gtx"),
            ("sl", "auto"),
            ("tl", target_lang),
            ("dt", "t"),
            ("q", text),
        ])
        .send()
        .map_err(|e| format!("Built-in translation request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Built-in translation HTTP {}", resp.status()));
    }

    let body: Value = resp
        .json()
        .map_err(|e| format!("Invalid built-in translation response: {e}"))?;

    let mut out = String::new();
    if let Some(sentences) = body.get(0).and_then(|v| v.as_array()) {
        for seg in sentences {
            if let Some(part) = seg.get(0).and_then(|v| v.as_str()) {
                out.push_str(part);
            }
        }
    }

    if out.is_empty() {
        Ok(text.to_string())
    } else {
        Ok(out)
    }
}

fn translate_blocks_builtin(
    blocks: &[OcrBlock],
    target_lang: &str,
) -> Result<Vec<String>, String> {
    if blocks.is_empty() {
        return Ok(Vec::new());
    }
    let client = build_http_client()?;

    // Batch translate using a rare delimiter first for speed; fall back per-line if split count differs
    const SEP: &str = "\n<<<SS_SEP>>>\n";
    let joined: String = blocks
        .iter()
        .map(|b| b.text.replace('\n', " "))
        .collect::<Vec<_>>()
        .join(SEP);

    if let Ok(batch_result) = translate_single_builtin(&client, &joined, target_lang) {
        let parts: Vec<String> = batch_result
            .split("<<<SS_SEP>>>")
            .map(|s| s.trim().to_string())
            .collect();
        if parts.len() == blocks.len() {
            return Ok(parts);
        }
    }

    let mut translated = Vec::with_capacity(blocks.len());
    for block in blocks {
        let t = translate_single_builtin(&client, &block.text, target_lang)?;
        translated.push(t);
    }
    Ok(translated)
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

    let client = build_http_client()?;
    let mut req = client.post(&endpoint).json(&payload);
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
