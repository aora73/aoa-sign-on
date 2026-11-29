import { useRef, useState, type PointerEvent } from "react";

type Point = { x: number; y: number };

type SignaturePadProps = {
  onChange: (dataUrl: string | null) => void;
};

function exportJpeg(strokes: Point[][], width: number, height: number, color: string): string | null {
  if (width < 2 || height < 2 || strokes.every((stroke) => stroke.length === 0)) return null;
  const exportW = 640;
  const exportH = Math.max(1, Math.round((height / width) * exportW));
  const off = document.createElement("canvas");
  off.width = exportW;
  off.height = exportH;
  const ctx = off.getContext("2d");
  if (!ctx) return null;
  const scale = exportW / width;
  ctx.fillStyle = "#fffdf8";
  ctx.fillRect(0, 0, exportW, exportH);
  ctx.lineWidth = 2.5 * scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke[0].x * scale, stroke[0].y * scale, 1.3 * scale, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(stroke[0].x * scale, stroke[0].y * scale);
    for (let i = 1; i < stroke.length; i += 1) {
      ctx.lineTo(stroke[i].x * scale, stroke[i].y * scale);
    }
    ctx.stroke();
  }
  let quality = 0.72;
  let url = off.toDataURL("image/jpeg", quality);
  while (url.length > 180_000 && quality > 0.4) {
    quality -= 0.08;
    url = off.toDataURL("image/jpeg", quality);
  }
  return url;
}

export function SignaturePad({ onChange }: SignaturePadProps) {
  const surfaceRef = useRef<SVGSVGElement>(null);
  const strokes = useRef<Point[][]>([]);
  const drawing = useRef(false);
  const [drawn, setDrawn] = useState<Point[][]>([]);

  function color() {
    const surface = surfaceRef.current;
    if (!surface) return "#1a1714";
    return getComputedStyle(surface).color || "#1a1714";
  }

  function point(event: PointerEvent<SVGSVGElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function commit() {
    drawing.current = false;
    const surface = surfaceRef.current;
    const rect = surface?.getBoundingClientRect();
    onChange(
      rect ? exportJpeg(strokes.current, rect.width, rect.height, color()) : null,
    );
  }

  function clear() {
    strokes.current = [];
    drawing.current = false;
    setDrawn([]);
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">Signature</span>
        <button type="button" onClick={clear} className="h-11 px-2 text-sm font-medium text-muted">
          Clear
        </button>
      </div>
      <div
        className={`relative overflow-hidden rounded-lg border bg-card ${
          drawn.length === 0 ? "border-dashed border-line" : "border-slate"
        }`}
      >
        {drawn.length === 0 ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-muted">
            Sign with a finger
          </p>
        ) : null}
        <svg
          ref={surfaceRef}
          aria-label="Signature"
          className="h-48 w-full touch-none text-ink"
          onPointerDown={(event) => {
            event.preventDefault();
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              /* Synthetic events used in checks have no capture. */
            }
            drawing.current = true;
            strokes.current = [...strokes.current, [point(event)]];
            setDrawn(strokes.current.map((stroke) => stroke.slice()));
          }}
          onPointerMove={(event) => {
            if (!drawing.current) return;
            const stroke = strokes.current[strokes.current.length - 1];
            if (!stroke) return;
            stroke.push(point(event));
            setDrawn(strokes.current.map((item) => item.slice()));
          }}
          onPointerUp={commit}
          onPointerCancel={commit}
        >
          {drawn.map((stroke, index) => (
            <polyline
              key={index}
              points={stroke.map((item) => `${item.x},${item.y}`).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
