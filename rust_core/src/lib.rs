use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_int};

/// Structured reading analytics for an EPUB chapter or whole book.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReadingStats {
    pub words: usize,
    pub chars: usize,
    pub paragraphs: usize,
    pub reading_minutes: usize,
}

/// Search hit inside a specific EPUB chapter.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchHit {
    pub chapter_index: usize,
    pub chapter_title: String,
    pub match_count: usize,
    pub first_snippet: String,
}

/// Computes Bengali & multilingual reading analytics without external regex dependencies.
pub fn analyze_text_stats(text: &str, words_per_minute: usize) -> ReadingStats {
    let safe_wpm = words_per_minute.max(60);
    let mut words = 0usize;
    let mut in_word = false;
    let mut chars = 0usize;

    for ch in text.chars() {
        if !ch.is_whitespace() {
            chars += 1;
            if is_word_delimiter(ch) {
                if in_word {
                    words += 1;
                    in_word = false;
                }
            } else {
                in_word = true;
            }
        } else if in_word {
            words += 1;
            in_word = false;
        }
    }
    if in_word {
        words += 1;
    }

    let paragraphs = text
        .split('\n')
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .count();

    let reading_minutes = if words == 0 {
        0
    } else {
        (words + safe_wpm - 1) / safe_wpm
    };

    ReadingStats {
        words,
        chars,
        paragraphs,
        reading_minutes,
    }
}

fn is_word_delimiter(ch: char) -> bool {
    matches!(
        ch,
        '.' | ',' | '!' | '?' | ';' | ':' | '(' | ')' | '[' | ']' | '{' | '}' | '"' | '\''
            | '—' | '–' | '/' | '\\' | '|' | '।' | '॥'
    )
}

/// Performs UTF-8 & Bangla-safe case-insensitive search across chapters and extracts
/// char-boundary-safe context snippets around the first match in each matching chapter.
pub fn search_chapters(
    chapters: &[(&str, &str)],
    query: &str,
    max_results: usize,
) -> Vec<SearchHit> {
    let trimmed = query.trim();
    if trimmed.is_empty() || max_results == 0 {
        return Vec::new();
    }
    let query_lower = trimmed.to_lowercase();
    let mut results = Vec::new();

    for (idx, (title, content)) in chapters.iter().enumerate() {
        let lower_content = content.to_lowercase();
        let mut match_count = 0usize;
        let mut first_match_byte_in_lower: Option<usize> = None;
        let mut search_from = 0usize;

        while let Some(rel_pos) = lower_content[search_from..].find(&query_lower) {
            let abs_pos = search_from + rel_pos;
            if first_match_byte_in_lower.is_none() {
                first_match_byte_in_lower = Some(abs_pos);
            }
            match_count += 1;
            search_from = abs_pos + query_lower.len().max(1);
            if search_from >= lower_content.len() {
                break;
            }
        }

        if match_count > 0 {
            let snippet = match first_match_byte_in_lower {
                Some(pos) => extract_utf8_snippet(&lower_content, content, pos, query_lower.len()),
                None => String::new(),
            };
            results.push(SearchHit {
                chapter_index: idx,
                chapter_title: (*title).to_string(),
                match_count,
                first_snippet: snippet,
            });
            if results.len() >= max_results {
                break;
            }
        }
    }

    results
}

fn extract_utf8_snippet(
    lower_content: &str,
    original_content: &str,
    lower_byte_pos: usize,
    query_len_bytes: usize,
) -> String {
    // Convert byte offset in lower_content to char index so slicing original_content
    // stays 100% valid even if lowercasing changed byte lengths.
    let target_char_idx = lower_content[..lower_byte_pos.min(lower_content.len())]
        .chars()
        .count();
    let query_chars = lower_content
        [lower_byte_pos.min(lower_content.len())..(lower_byte_pos + query_len_bytes).min(lower_content.len())]
        .chars()
        .count()
        .max(1);

    let char_offsets: Vec<(usize, char)> = original_content.char_indices().collect();
    if char_offsets.is_empty() {
        return String::new();
    }

    let safe_center = target_char_idx.min(char_offsets.len().saturating_sub(1));
    let start_char = safe_center.saturating_sub(36);
    let end_char = (safe_center + query_chars + 44).min(char_offsets.len());

    let start_byte = char_offsets[start_char].0;
    let end_byte = if end_char >= char_offsets.len() {
        original_content.len()
    } else {
        char_offsets[end_char].0
    };

    let raw = original_content[start_byte..end_byte]
        .replace('\n', " ")
        .replace('\r', " ");
    let compact = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let prefix = if start_char > 0 { "..." } else { "" };
    let suffix = if end_char < char_offsets.len() { "..." } else { "" };
    format!("{prefix}{compact}{suffix}")
}

/// Deterministic 64-bit FNV-1a fingerprint as 16 lowercase hex chars.
pub fn fnv1a64_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    const PRIME: u64 = 0x100000001b3;
    for byte in input.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(PRIME);
    }
    format!("{hash:016x}")
}

/// Formats book annotations & bookmarks into clean Markdown study notes.
pub fn format_notes_markdown(
    book_title: &str,
    author: &str,
    bookmark_lines: &[&str],
    annotation_lines: &[&str],
) -> String {
    let mut out = String::new();
    out.push_str(&format!("# {book_title}\n"));
    if !author.trim().is_empty() {
        out.push_str(&format!("**লেখক:** {}\n", author.trim()));
    }
    out.push_str("\n## বুকমার্কসমূহ\n");
    if bookmark_lines.is_empty() {
        out.push_str("- কোনো বুকমার্ক সংরক্ষিত নেই\n");
    } else {
        for line in bookmark_lines {
            if !line.trim().is_empty() {
                out.push_str(&format!("- {}\n", line.trim()));
            }
        }
    }
    out.push_str("\n## নোট ও হাইলাইট\n");
    if annotation_lines.is_empty() {
        out.push_str("- কোনো হাইলাইট বা সাইন সংরক্ষিত নেই\n");
    } else {
        for line in annotation_lines {
            if !line.trim().is_empty() {
                out.push_str(&format!("- {}\n", line.trim()));
            }
        }
    }
    out
}

fn escape_json_str(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 4);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                out.push_str(&format!("\\u{:04x}", c as u32));
            }
            c => out.push(c),
        }
    }
    out
}

fn to_c_string_ptr(s: String) -> *mut c_char {
    let sanitized = s.replace('\0', "");
    match CString::new(sanitized) {
        Ok(cstr) => cstr.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

unsafe fn from_c_str<'a>(ptr: *const c_char) -> Option<&'a str> {
    if ptr.is_null() {
        return None;
    }
    unsafe { CStr::from_ptr(ptr) }.to_str().ok()
}

// ================================
// C ABI Exports for Dart FFI / JNI
// ================================

#[no_mangle]
pub extern "C" fn porua_engine_version() -> *mut c_char {
    to_c_string_ptr("porua_core/0.1.0 (rust)".to_string())
}

#[no_mangle]
pub unsafe extern "C" fn porua_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        unsafe {
            let _ = CString::from_raw(ptr);
        }
    }
}

#[no_mangle]
pub unsafe extern "C" fn porua_analyze_text_json(
    text_ptr: *const c_char,
    words_per_minute: c_int,
) -> *mut c_char {
    let text = unsafe { from_c_str(text_ptr) }.unwrap_or("");
    let wpm = if words_per_minute > 0 {
        words_per_minute as usize
    } else {
        180
    };
    let stats = analyze_text_stats(text, wpm);
    let json = format!(
        "{{\"words\":{},\"chars\":{},\"paragraphs\":{},\"readingMinutes\":{}}}",
        stats.words, stats.chars, stats.paragraphs, stats.reading_minutes
    );
    to_c_string_ptr(json)
}

/// Expects `encoded_chapters` where chapters are separated by `\u{001E}` and
/// each chapter has `title\u{001F}content`.
#[no_mangle]
pub unsafe extern "C" fn porua_search_chapters_json(
    encoded_chapters_ptr: *const c_char,
    query_ptr: *const c_char,
    max_results: c_int,
) -> *mut c_char {
    let encoded = unsafe { from_c_str(encoded_chapters_ptr) }.unwrap_or("");
    let query = unsafe { from_c_str(query_ptr) }.unwrap_or("");
    let limit = if max_results > 0 {
        max_results as usize
    } else {
        50
    };

    let mut chapters: Vec<(&str, &str)> = Vec::new();
    for record in encoded.split('\u{001E}') {
        if record.is_empty() {
            continue;
        }
        if let Some((title, body)) = record.split_once('\u{001F}') {
            chapters.push((title, body));
        }
    }

    let hits = search_chapters(&chapters, query, limit);
    let mut json = String::from("[");
    for (i, hit) in hits.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        json.push_str(&format!(
            "{{\"chapterIndex\":{},\"chapterTitle\":\"{}\",\"matchCount\":{},\"snippet\":\"{}\"}}",
            hit.chapter_index,
            escape_json_str(&hit.chapter_title),
            hit.match_count,
            escape_json_str(&hit.first_snippet)
        ));
    }
    json.push(']');
    to_c_string_ptr(json)
}

#[no_mangle]
pub unsafe extern "C" fn porua_fingerprint_hex(input_ptr: *const c_char) -> *mut c_char {
    let input = unsafe { from_c_str(input_ptr) }.unwrap_or("");
    to_c_string_ptr(fnv1a64_hex(input.as_bytes_str_or_self()))
}

trait StrBytesCompat {
    fn as_bytes_str_or_self(&self) -> &str;
}
impl StrBytesCompat for str {
    fn as_bytes_str_or_self(&self) -> &str {
        self
    }
}

#[no_mangle]
pub unsafe extern "C" fn porua_format_notes_markdown(
    title_ptr: *const c_char,
    author_ptr: *const c_char,
    bookmarks_joined_ptr: *const c_char,
    annotations_joined_ptr: *const c_char,
) -> *mut c_char {
    let title = unsafe { from_c_str(title_ptr) }.unwrap_or("পড়ুয়া বই");
    let author = unsafe { from_c_str(author_ptr) }.unwrap_or("");
    let bookmarks_raw = unsafe { from_c_str(bookmarks_joined_ptr) }.unwrap_or("");
    let annotations_raw = unsafe { from_c_str(annotations_joined_ptr) }.unwrap_or("");

    let bookmarks: Vec<&str> = bookmarks_raw
        .split('\u{001E}')
        .filter(|s| !s.trim().is_empty())
        .collect();
    let annotations: Vec<&str> = annotations_raw
        .split('\u{001E}')
        .filter(|s| !s.trim().is_empty())
        .collect();

    let md = format_notes_markdown(title, author, &bookmarks, &annotations);
    to_c_string_ptr(md)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn analyzes_bengali_and_english_text_accurately() {
        let sample = "বাংলা ভাষায় পড়ুয়া অ্যাপ। দ্রুত পড়ার জন্য তৈরি।\n\nSecond paragraph has five words.";
        let stats = analyze_text_stats(sample, 180);
        assert_eq!(stats.paragraphs, 2);
        assert_eq!(stats.words, 13);
        assert!(stats.chars > 50);
        assert_eq!(stats.reading_minutes, 1);
    }

    #[test]
    fn searches_utf8_bengali_without_char_boundary_panic() {
        let chapters = vec![
            ("প্রথম অধ্যায়", "বাংলাদেশের ইতিহাস ও ঐতিহ্য অত্যন্ত সমৃদ্ধ। পড়ুয়া অ্যাপে বই পড়া সহজ।"),
            ("দ্বিতীয় অধ্যায়", "এখানে কোনো মিল নেই।"),
            ("Third Chapter", "Reading Rust core engines inside Flutter is fast and safe."),
        ];
        let hits = search_chapters(&chapters, "পড়ুয়া", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].chapter_index, 0);
        assert_eq!(hits[0].match_count, 1);
        assert!(hits[0].first_snippet.contains("পড়ুয়া"));

        let rust_hits = search_chapters(&chapters, "RUST", 10);
        assert_eq!(rust_hits.len(), 1);
        assert_eq!(rust_hits[0].chapter_index, 2);
    }

    #[test]
    fn fingerprint_is_deterministic_and_16_hex_chars() {
        let h1 = fnv1a64_hex("/storage/emulated/0/Books/demo.epub");
        let h2 = fnv1a64_hex("/storage/emulated/0/Books/demo.epub");
        let h3 = fnv1a64_hex("/storage/emulated/0/Books/other.epub");
        assert_eq!(h1.len(), 16);
        assert_eq!(h1, h2);
        assert_ne!(h1, h3);
    }

    #[test]
    fn ffi_round_trip_produces_valid_json_and_frees_safely() {
        let payload = CString::new("অধ্যায় ১\u{001F}পড়ুয়া ইঞ্জিন খুব দ্রুত কাজ করে।\u{001E}অধ্যায় ২\u{001F}দ্বিতীয় পাতা").unwrap();
        let query = CString::new("দ্রুত").unwrap();
        unsafe {
            let ptr = porua_search_chapters_json(payload.as_ptr(), query.as_ptr(), 10);
            assert!(!ptr.is_null());
            let json_str = CStr::from_ptr(ptr).to_str().unwrap().to_owned();
            porua_free_string(ptr);
            assert!(json_str.contains("\"chapterIndex\":0"));
            assert!(json_str.contains("\"matchCount\":1"));
        }
    }
}
