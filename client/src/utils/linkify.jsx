import React from "react";

const TOKEN_REGEX = /((?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?;:'")\]}]|(?<![A-Za-z0-9._%+-])@[A-Za-z0-9_.-]{2,30})/gi;

function getInitialColor(username) {
  const palette = ["#38bdf8", "#818cf8", "#c084fc", "#34d399", "#fbbf24", "#fb7185"];
  let hash = 0;
  for (let i = 0; i < username.length; i += 1) {
    hash = (hash * 31 + username.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

export function renderMessageText(text, options = {}) {
  const linkColor = typeof options === "string" ? options : (options.linkColor || "#60a5fa");
  const mentionColor = typeof options === "object" && options.mentionColor ? options.mentionColor : "#e2e8f0";
  const onMentionClick = typeof options === "object" ? options.onMentionClick : null;
  const resolveMentionUser = typeof options === "object" ? options.resolveMentionUser : null;

  if (typeof text !== "string" || !text) return text;

  const parts = text.split(TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (/^@[A-Za-z0-9_.-]{2,30}$/.test(part)) {
      const username = part.slice(1);
      const userObj = typeof resolveMentionUser === "function" ? resolveMentionUser(username) : null;
      const avatarUrl =
        userObj?.avatarUrl ||
        userObj?.avatar ||
        userObj?.profilePic ||
        userObj?.photoURL ||
        "";
      const accent = getInitialColor(username.toLowerCase());
      const initial = username.charAt(0).toUpperCase();

      const chipContent = (
        <>
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={username}
              loading="lazy"
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "999px",
                objectFit: "cover",
                objectPosition: "center",
                border: "1.5px solid rgba(255, 255, 255, 0.28)",
                flexShrink: 0,
                display: "block",
              }}
            />
          ) : (
            <span
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "999px",
                background: `linear-gradient(135deg, ${accent}38, ${accent}18)`,
                border: `1.5px solid ${accent}80`,
                color: "#f8fafc",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
                fontWeight: 700,
                flexShrink: 0,
                lineHeight: 1,
                textShadow: "0 1px 2px rgba(0, 0, 0, 0.45)",
              }}
            >
              {initial}
            </span>
          )}
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "1px",
              color: mentionColor,
              fontWeight: 600,
              fontSize: "0.94em",
              letterSpacing: "0.015em",
              whiteSpace: "nowrap",
              paddingRight: "2px",
            }}
          >
            <span style={{ color: "#38bdf8", fontWeight: 700 }}>@</span>
            <span>{username}</span>
          </span>
        </>
      );

      const chipStyle = {
        display: "inline-flex",
        alignItems: "center",
        gap: "9px",
        padding: "4px 12px 4px 5px",
        margin: "2px 2px",
        borderRadius: "999px",
        background: "rgba(255, 255, 255, 0.08)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.06)",
        color: mentionColor,
        cursor: typeof onMentionClick === "function" ? "pointer" : "default",
        textDecoration: "none",
        lineHeight: 1.2,
        verticalAlign: "middle",
        transition: "background 0.15s ease, border-color 0.15s ease, transform 0.12s ease",
      };

      if (typeof onMentionClick === "function") {
        return (
          <button
            key={idx}
            type="button"
            title={`View @${username}'s profile`}
            onClick={(e) => {
              e.stopPropagation();
              onMentionClick(username, userObj);
            }}
            style={chipStyle}
          >
            {chipContent}
          </button>
        );
      }

      return (
        <span key={idx} style={chipStyle}>
          {chipContent}
        </span>
      );
    }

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
