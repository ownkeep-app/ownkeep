/**
 * Solid enough to carry white text on a card or over a thumbnail, in both themes. Listed in full so
 * Tailwind can see each class, and ordered so the built-in categories land on clearly different hues.
 */
const BADGE_COLORS = [
  "bg-emerald-700", // Finance
  "bg-indigo-600",
  "bg-rose-600", // Personal
  "bg-amber-700", // Dev
  "bg-teal-700",
  "bg-cyan-700", // Casual
  "bg-fuchsia-700",
  "bg-blue-600", // Work
  "bg-violet-600", // Misc
  "bg-orange-700",
];

/** Chosen because it gives each built-in category (see `DEFAULT_CATEGORY_OPTIONS`) its own colour. */
const HASH_MULTIPLIER = 33;

/** The same name always hashes to the same number, in every module and on every launch. */
function hashName(name: string): number {
  let hash = 0;
  for (const character of name) {
    hash = (hash * HASH_MULTIPLIER + character.charCodeAt(0)) >>> 0;
  }
  return hash;
}

/**
 * A category always gets the same colour (a `bg-*` class), in every module and on every launch.
 * Insurance reuses it so each company keeps one colour across badges and row markers.
 */
export function categoryColorClass(category: string): string {
  return BADGE_COLORS[hashName(category) % BADGE_COLORS.length];
}

/**
 * Soft tints for a person's name badge, matching the status badges' style. Emerald and sky are left
 * out because the insurance status badges use them.
 */
const PERSON_BADGE_COLORS = [
  "bg-violet-500/15 text-violet-800 dark:bg-violet-400/20 dark:text-violet-200",
  "bg-teal-500/15 text-teal-800 dark:bg-teal-400/20 dark:text-teal-200",
  "bg-cyan-500/15 text-cyan-800 dark:bg-cyan-400/20 dark:text-cyan-200",
  "bg-indigo-500/15 text-indigo-800 dark:bg-indigo-400/20 dark:text-indigo-200",
  "bg-rose-500/15 text-rose-800 dark:bg-rose-400/20 dark:text-rose-200",
  "bg-amber-500/20 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200",
  "bg-orange-500/15 text-orange-800 dark:bg-orange-400/20 dark:text-orange-200",
  "bg-fuchsia-500/15 text-fuchsia-800 dark:bg-fuchsia-400/20 dark:text-fuchsia-200",
];

/**
 * Outlined pills for an insurance policy's kind (理财 / 消费 / 社保 …). Outlines keep them apart from
 * filled person badges and solid insurer badges even when a hue repeats; the order gives the default
 * kinds hues no default person badge uses.
 */
const OUTLINE_COLORS = [
  "border-teal-500/60 text-teal-700 dark:border-teal-400/60 dark:text-teal-300",
  "border-fuchsia-500/60 text-fuchsia-700 dark:border-fuchsia-400/60 dark:text-fuchsia-300",
  "border-indigo-500/60 text-indigo-700 dark:border-indigo-400/60 dark:text-indigo-300",
  "border-orange-500/60 text-orange-700 dark:border-orange-400/60 dark:text-orange-300",
  "border-rose-500/60 text-rose-700 dark:border-rose-400/60 dark:text-rose-300",
  "border-amber-500/60 text-amber-700 dark:border-amber-400/60 dark:text-amber-300",
  "border-cyan-500/60 text-cyan-700 dark:border-cyan-400/60 dark:text-cyan-300",
  "border-violet-500/60 text-violet-700 dark:border-violet-400/60 dark:text-violet-300",
];

/** A name keeps one outline colour (border + text classes) wherever it is shown. */
export function outlineColorClass(name: string): string {
  return OUTLINE_COLORS[hashName(name) % OUTLINE_COLORS.length];
}

/** A person keeps one tint (background + text classes) wherever their name is shown as a badge. */
export function personColorClass(name: string): string {
  return PERSON_BADGE_COLORS[hashName(name) % PERSON_BADGE_COLORS.length];
}
