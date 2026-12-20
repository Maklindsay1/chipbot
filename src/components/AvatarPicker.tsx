"use client";

import { AVATAR_HUES, AVATAR_SHAPES, avatarStyle, initials } from "@/lib/format";

/* Colour and shape picker for one bot's avatar, with a live preview. */

export function AvatarPicker({
  name,
  accent,
  shape,
  onAccent,
  onShape,
  size = "md",
  disabled = false,
}: {
  name: string;
  accent: string;
  shape: string;
  onAccent: (key: string) => void;
  onShape: (key: string) => void;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  const look = { name: name || "New bot", accent, avatar_shape: shape };
  return (
    <div className={`av-pick ${size} ${disabled ? "is-disabled" : ""}`}>
      <div className="av-pick-row">
        <span className={`av ${size === "sm" ? "sm" : ""}`} style={avatarStyle(look)}>
          {initials(name || "New bot")}
        </span>
        <div className="av-pick-group">
          <span className="av-pick-label">Colour</span>
          <div className="av-swatches" role="group" aria-label="Avatar colour">
            {AVATAR_HUES.map((h) => (
              <button
                key={h.key}
                type="button"
                className={`swatch ${accent === h.key ? "on" : ""}`}
                style={avatarStyle({ name: look.name, accent: h.key, avatar_shape: shape })}
                onClick={() => onAccent(h.key)}
                disabled={disabled}
                aria-label={h.label}
                aria-pressed={accent === h.key}
                title={h.label}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="av-shapes" role="group" aria-label="Avatar shape">
        {AVATAR_SHAPES.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`shape-btn ${shape === s.key ? "on" : ""}`}
            style={avatarStyle({ name: look.name, accent, avatar_shape: s.key })}
            onClick={() => onShape(s.key)}
            disabled={disabled}
            aria-pressed={shape === s.key}
          >
            <i className="shape-dot" />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
