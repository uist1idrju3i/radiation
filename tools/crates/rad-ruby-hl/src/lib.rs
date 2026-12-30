#![forbid(unsafe_code)]

use std::fmt::Write;

const KEYWORDS: &[&str] = &[
    "BEGIN",
    "END",
    "alias",
    "and",
    "begin",
    "break",
    "case",
    "class",
    "def",
    "defined?",
    "do",
    "else",
    "elsif",
    "end",
    "ensure",
    "false",
    "for",
    "if",
    "in",
    "module",
    "next",
    "nil",
    "not",
    "or",
    "redo",
    "rescue",
    "retry",
    "return",
    "self",
    "super",
    "then",
    "true",
    "undef",
    "unless",
    "until",
    "when",
    "while",
    "yield",
    "__FILE__",
    "__LINE__",
    "__ENCODING__",
];

fn escape(out: &mut String, text: &str) {
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            // HTML parsers otherwise normalize CR on import.
            '\r' => out.push_str("&#13;"),
            _ => out.push(c),
        }
    }
}

fn identifier_end(text: &str) -> usize {
    let end = text
        .find(|c: char| !c.is_alphanumeric() && c != '_')
        .unwrap_or(text.len());
    end + usize::from(text[end..].starts_with(['?', '!']) && !text[end..].starts_with("!="))
}

fn string_end(text: &str, delimiter: char) -> usize {
    let mut escaped = false;
    for (index, c) in text.char_indices().skip(1) {
        if escaped {
            escaped = false;
        } else if c == '\\' {
            escaped = true;
        } else if c == delimiter {
            return index + c.len_utf8();
        }
    }
    text.len()
}

fn digits(text: &str, radix: u32) -> usize {
    text.bytes()
        .take_while(|&b| b == b'_' || char::from(b).is_digit(radix))
        .count()
}

fn number_end(text: &str) -> usize {
    let radix = match text.as_bytes().get(..2) {
        Some(b"0x" | b"0X") => 16,
        Some(b"0b" | b"0B") => 2,
        Some(b"0o" | b"0O") => 8,
        Some(b"0d" | b"0D") => 10,
        _ => 0,
    };
    if radix != 0 && text[2..].chars().next().is_some_and(|c| c.is_digit(radix)) {
        return 2 + digits(&text[2..], radix);
    }
    let mut end = digits(text, 10);
    let tail = &text.as_bytes()[end..];
    if tail.first() == Some(&b'.') && tail.get(1).is_some_and(u8::is_ascii_digit) {
        end += 1 + digits(&text[end + 1..], 10);
    }
    if text[end..].starts_with(['e', 'E']) {
        let exp = end + 1 + usize::from(text[end + 1..].starts_with(['+', '-']));
        if text.as_bytes().get(exp).is_some_and(u8::is_ascii_digit) {
            end = exp + digits(&text[exp..], 10);
        }
    }
    end
}

/// Presentation lexer for the tool's Ruby snippets, not a Ruby parser.
pub fn highlight(mut source: &str) -> String {
    let mut html = String::new();
    while let Some(c) = source.chars().next() {
        let (kind, end) = match c {
            c if c.is_whitespace() => (
                "",
                source
                    .find(|c: char| !c.is_whitespace())
                    .unwrap_or(source.len()),
            ),
            '#' => ("comment", source.find(['\r', '\n']).unwrap_or(source.len())),
            '"' | '\'' | '`' => ("string", string_end(source, c)),
            ':' if source[1..].starts_with(['\'', '"']) => (
                "symbol",
                1 + string_end(&source[1..], source[1..].chars().next().unwrap()),
            ),
            ':' if source[1..].starts_with(|c: char| c.is_alphabetic() || c == '_') => {
                ("symbol", 1 + identifier_end(&source[1..]))
            }
            c if c.is_ascii_digit() => ("number", number_end(source)),
            c if c.is_alphabetic() || c == '_' => {
                let end = identifier_end(source);
                (
                    if KEYWORDS.contains(&&source[..end]) {
                        "keyword"
                    } else {
                        "identifier"
                    },
                    end,
                )
            }
            _ => (
                "operator",
                [
                    "...", "::", "=>", "==", "!=", "<=", ">=", "..", "&&", "||", "**", "&.",
                ]
                .into_iter()
                .find(|op| source.starts_with(op))
                .map_or(c.len_utf8(), str::len),
            ),
        };
        if !kind.is_empty() {
            write!(html, "<span class=\"tok-{kind}\">").unwrap();
        }
        escape(&mut html, &source[..end]);
        if !kind.is_empty() {
            html.push_str("</span>");
        }
        source = &source[end..];
    }
    html
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_tool_syntax() {
        let result = highlight("if 測定[:zero] != \"<画面>\" # &\r\n  1.5e-3..2\nend");
        for (kind, text) in [
            ("keyword", "if"),
            ("identifier", "測定"),
            ("symbol", ":zero"),
            ("operator", "!="),
            ("string", "&quot;&lt;画面&gt;&quot;"),
            ("comment", "# &amp;"),
            ("number", "1.5e-3"),
            ("operator", ".."),
        ] {
            assert!(result.contains(&format!("<span class=\"tok-{kind}\">{text}</span>")));
        }
        assert!(result.contains("&#13;\n"));
    }

    #[test]
    fn only_generated_spans_are_markup_even_on_invalid_ruby() {
        let result = highlight("\"</span><img onerror='x'>&");
        assert_eq!(
            result,
            "<span class=\"tok-string\">&quot;&lt;/span&gt;&lt;img onerror=&#39;x&#39;&gt;&amp;</span>"
        );
        assert_eq!(highlight(""), "");
    }
}
