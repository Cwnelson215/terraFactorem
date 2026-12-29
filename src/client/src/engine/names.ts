import alea from "../../alea";

const ONSETS = [
  "b", "br", "c", "d", "dr", "f", "g", "gr", "h", "j", "k", "kh", "l", "m", "n",
  "p", "r", "s", "sh", "sk", "st", "t", "th", "tr", "v", "w", "y", "z", "",
];
const VOWELS = ["a", "e", "i", "o", "u"];
const DIPHTHONGS = ["ae", "ai", "ei", "ia", "ou"];
const CODAS = ["n", "r", "l", "s", "th", "m", "nd", "rn", "sk", "k", "sh", "rd", "ll", ""];

const STATE_FORMS = [
  (name: string) => `Kingdom of ${name}`,
  (name: string) => `Duchy of ${name}`,
  (name: string) => `Realm of ${name}`,
  (name: string) => `Free Cities of ${name}`,
  (name: string) => `${name} League`,
  (name: string) => `${name} Empire`,
  (name: string) => `${name} Republic`,
];

/**
 * A name maker for one language. The same language number always uses the same
 * sounds, so names from one culture resemble each other.
 */
export function createNamer(language: number, rng: () => number): () => string {
  const sounds = alea(language);
  const onsets = sample(ONSETS, 9, sounds);
  const innerOnsets = onsets.filter((onset) => onset.length === 1);
  const vowels = [...sample(VOWELS, 4, sounds), pick(DIPHTHONGS, sounds)];
  const codas = sample(CODAS, 5, sounds);

  return () => {
    const syllables = rng() < 0.8 ? 2 : 3;
    let name = "";
    for (let i = 0; i < syllables; i++) {
      const choices = i > 0 && innerOnsets.length > 1 ? innerOnsets : onsets;
      name += pick(choices, rng) + pick(vowels, rng);
    }
    name += pick(codas, rng);
    return name[0].toUpperCase() + name.slice(1);
  };
}

export function stateName(root: string, rng: () => number): string {
  return pick(STATE_FORMS, rng)(root);
}

/** An evenly spread sequence of distinct "#rrggbb" colors. */
export function paletteColor(index: number, offset: number): string {
  const hue = ((offset + index * 0.618034) % 1) * 6;
  const lightness = [0.55, 0.42, 0.66][index % 3];
  const chroma = 0.6 * (1 - Math.abs(2 * lightness - 1));
  const second = chroma * (1 - Math.abs((hue % 2) - 1));
  const [r, g, b] = [
    [chroma, second, 0],
    [second, chroma, 0],
    [0, chroma, second],
    [0, second, chroma],
    [second, 0, chroma],
    [chroma, 0, second],
  ][Math.floor(hue) % 6];
  const hex = (v: number) =>
    Math.round((v + lightness - chroma / 2) * 255).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

function sample<T>(items: readonly T[], count: number, rng: () => number): T[] {
  const pool = [...items];
  return Array.from({ length: count }, () =>
    pool.splice(Math.floor(rng() * pool.length), 1)[0]
  );
}
