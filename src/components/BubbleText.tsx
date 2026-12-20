/* Chat text: keeps the model's line breaks and shows **bold** and `code`. */
export function BubbleText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <span className="bubble-text">
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return <b key={i}>{part.slice(2, -2)}</b>;
        }
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
          return <code key={i}>{part.slice(1, -1)}</code>;
        }
        return part;
      })}
    </span>
  );
}
