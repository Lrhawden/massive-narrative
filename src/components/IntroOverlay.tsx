import { useEffect, useRef, useState } from "react";

/** Darkest tone of the intro art — painted behind the image so there is never a white flash. */
export const INTRO_FALLBACK = "oklch(0.12 0.01 40)";

type Props = {
  image?: string | null;
  title?: string;
  hold: number;
  fade: number;
  onDone: () => void;
};

/** Full-screen title overlay: hold, fade, unmount. Tap or any key skips. */
export function IntroOverlay({ image, title, hold, fade, onDone }: Props) {
  const [phase, setPhase] = useState<"show" | "fading">("show");
  const [fadeMs, setFadeMs] = useState(fade);
  const [hint, setHint] = useState(false);
  const done = useRef(false);
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const finish = () => {
    if (done.current) return;
    done.current = true;
    console.log("finish");
    onDone();
  };

  useEffect(() => {
    if (reduced) {
      const t = setTimeout(finish, 600);
      return () => clearTimeout(t);
    }
    const h = setTimeout(() => setHint(true), 700);
    const f = setTimeout(() => setPhase("fading"), hold);
    const e = setTimeout(finish, hold + fade);
    return () => [h, f, e].forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function skip() {
    if (phase === "fading" || done.current) return;
    if (reduced) return finish();
    setFadeMs(250);
    setPhase("fading");
    setTimeout(finish, 250);
  }

  useEffect(() => {
    const onKey = () => skip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const total = hold + fade;
  return (
    <div
      onPointerDown={(e) => {
        e.preventDefault();
        skip();
      }}
      aria-hidden
      className="fixed inset-0 z-50 overflow-hidden"
      style={{
        backgroundColor: INTRO_FALLBACK,
        opacity: phase === "fading" ? 0 : 1,
        transition: `opacity ${fadeMs}ms ease-out`,
        pointerEvents: phase === "fading" ? "none" : "auto",
      }}
    >
      {image && (
        <img
          src={image}
          alt=""
          onError={finish}
          className="absolute inset-0 size-full object-cover object-center"
          style={
            reduced
              ? undefined
              : { animation: `intro-scale ${total}ms linear both`, willChange: "transform" }
          }
        />
      )}
      {title && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/40 px-6">
          <h1 className="text-center text-4xl leading-tight text-foreground sm:text-6xl">
            {title}
          </h1>
        </div>
      )}
      {!reduced && (
        <p
          className="text-gothic absolute inset-x-0 bottom-8 text-center text-xs text-foreground"
          style={{ opacity: hint ? 0.5 : 0, transition: "opacity 500ms" }}
        >
          Tap to skip
        </p>
      )}
    </div>
  );
}
