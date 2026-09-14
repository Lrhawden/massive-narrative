/** Renders a dispatch body as teletype text with **bold** and *italic* marks. */
export function DispatchBody({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`dispatch space-y-3 ${className}`}>
      {text.split(/\n{2,}/).map((para, index) => (
        <p key={index} className="whitespace-pre-wrap">
          {renderMarks(para)}
        </p>
      ))}
    </div>
  );
}

function renderMarks(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <span key={index}>{part}</span>;
  });
}
