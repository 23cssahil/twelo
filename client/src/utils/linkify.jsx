import React from "react";

const TOKEN_REGEX = /((?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?;:'")\]}]|(?<![A-Za-z0-9._%+-])@[A-Za-z0-9_.-]{2,30})/gi;

export function renderMessageText(text, options = {}) {
  const linkColor = typeof options === "string" ? options : (options.linkColor || "#60a5fa");
  const mentionColor = typeof options === "object" && options.mentionColor ? options.mentionColor : "#38bdf8";
  const onMentionClick = typeof options === "object" ? options.onMentionClick : null;
  const resolveMentionUser = typeof options === "object" ? options.resolveMentionUser : null;

  if (typeof text !== "string" || !text) return text;

  const parts = text.split(TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (/^@[A-Za-z0-9_.-]{2,30}$/.test(part)) {
      const username = part.slice(1);
      const userObj = typeof resolveMentionUser === "function" ? resolveMentionUser(username) : null;
      const avatarUrl = userObj?.avatarUrl || userObj?.avatar || userObj?.profilePic || userObj?.photoURL || "";
      const initial = username.charAt(0).toUpperCase();

      const chipContent = (
        <>
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={username}
              style={{
                width: "18px",
                height: "18px",
                borderRadius: "50%",
                objectFit: "cover",
                flexShrink: 0,
              }}
            />
          ) : (
            <span
              style={{
                width: "18px",
                height: "18px",
                borderRadius: "50%",
                background: `${mentionColor}33`,
                color: mentionColor,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.72em",
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {initial}
            </span>
          )}
          <span>@{username}</span>
        </>
      );

      if (typeof onMentionClick === "function") {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMentionClick(username, userObj);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "1px 8px 1px 3px",
              margin: "0 2px",
              borderRadius: "999px",
              border: `1px solid ${mentionColor}55`,
              background: `${mentionColor}1f`,
              color: mentionColor,
              fontSize: "0.9em",
              fontWeight: 600,
              cursor: "pointer",
              textDecoration: "none",
              lineHeight: 1.3,
              verticalAlign: "middle",
            }}
          >
            {chipContent}
          </button>
        );
      }

      return (
        <span
          key={idx}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "1px 8px 1px 3px",
            margin: "0 2px",
            borderRadius: "999px",
            border: `1px solid ${mentionColor}55`,
            background: `${mentionColor}1f`,
            color: mentionColor,
            fontSize: "0.9em",
            fontWeight: 600,
            lineHeight: 1.3,
            verticalAlign: "middle",
          }}
        >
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
