import React from "react";

const URL_REGEX = /((?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?;:'")\]}])/gi;

export function renderMessageText(text, linkColor = "#60a5fa") {
  if (typeof text !== "string" || !text) return text;

  const parts = text.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;

    const isMatch = /^(?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?;:'")\]}]$/i.test(part);
    if (!isMatch) return <React.Fragment key={idx}>{part}</React.Fragment>;

    const href = part.toLowerCase().startsWith("www.") ? `https://${part}` : part;
    let parsed;
    try {
      parsed = new URL(href);
    } catch {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }

    return (
      <a
        key={idx}
        href={parsed.toString()}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        style={{
          color: linkColor,
          textDecoration: "underline",
          wordBreak: "break-word",
          fontWeight: 600,
        }}
      >
        {part}
      </a>
    );
  });
}
