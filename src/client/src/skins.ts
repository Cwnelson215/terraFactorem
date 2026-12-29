export const SKINS = [
  { id: "relief", name: "Open relief", description: "A dark, full-screen map with floating panels" },
  { id: "survey", name: "Survey sheet", description: "A printed topographic map with contour lines" },
  { id: "module", name: "One-ink module", description: "Blue and white, like an old adventure module" },
  { id: "gazetteer", name: "Gazetteer", description: "A pastel atlas beside a page about each place" },
] as const;
export type SkinId = (typeof SKINS)[number]["id"];

export const DEFAULT_SKIN: SkinId = "relief";

/** The skin a stored setting names, or the default if it names none. */
export function parseSkin(value: unknown): SkinId {
  return SKINS.find((skin) => skin.id === value)?.id ?? DEFAULT_SKIN;
}
