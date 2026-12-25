import React from "react";

const TOKEN_REGEX = /((?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?;:'")\]}]|(?<![A-Za-z0-9._%+-])@[A-Za-z0-9_.-]{2,30})/gi;

export function renderMessageText(text, options = {}) {
  const linkColor = typeof options === "string" ? options : (options.linkColor || "#60a5fa");
  const mentionColor = typeof options === "object" && options.mentionColor ? options.mentionColor : "#38bdf8";
  const onMentionClick = typeof options === "object" ? options.onMentionClick : null;

  if (typeof text !== "string" || !text) return text;

  const parts = text.split(TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;

    // @username mention
    if (/^@[A-Za-z0-9_.-]{2,30}$/.test(part)) {
      const username = part.slice(1);
      if (typeof onMentionClick === "function") {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMentionClick(username);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "0 6px",
              margin: "0 1px",
              borderRadius: "999px",
              border: `1px solid ${mentionColor}55`,
              background: `${mentionColor}1f`,
              color: mentionColor,
              fontSize: "0.92em",
              fontWeight: 600,
              cursor: "pointer",
              textDecoration: "none",
              lineHeight: 1.35,
              verticalAlign: "baseline",
            }}
          >
            {part}
          </button>
        );
      }

      return (
        <span
          key={idx}
          style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "0 6px",
            margin: "0 1px",
            borderRadius: "999px",
            border: `1px solid ${mentionColor}55`,
            background: `${mentionColor}1f`,
            color: mentionColor,
            fontSize: "0.92em",
            fontWeight: 600,
            lineHeight: 1.35,
          }}
        >
          {part}
        </span>
      );
    }

    // URL
    const isUrl = /^(?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?;:'")\]}]$/i.test(part);
    if (!isUrl) return <React.Fragment key={idx}>{part}</React.Fragment>;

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
