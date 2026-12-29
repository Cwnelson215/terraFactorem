import { PATTERN_COUNT } from "../map2d/mapStyles";

/** A holder's color, or its pattern in a one-ink skin. */
export default function Swatch({ color, pattern }: { color: string; pattern: number }) {
  return (
    <span
      className="swatch"
      data-pattern={pattern % 8}
      data-dense={pattern % PATTERN_COUNT >= 8}
      style={{ "--color": color } as React.CSSProperties}
    />
  );
}
