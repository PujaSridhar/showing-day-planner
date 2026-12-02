export type City = { slug: string; name: string; lat: number; lon: number };

/**
 * Hard-coded coordinates (city centres) instead of a geocoding call: the list is
 * small and fixed, it saves an API round trip, and it can't fail.
 */
export const CITIES: readonly City[] = [
  { slug: "brampton", name: "Brampton", lat: 43.6834, lon: -79.7663 },
  { slug: "mississauga", name: "Mississauga", lat: 43.589, lon: -79.6441 },
  { slug: "toronto", name: "Toronto", lat: 43.6532, lon: -79.3832 },
  { slug: "vaughan", name: "Vaughan", lat: 43.8361, lon: -79.4983 },
  { slug: "oakville", name: "Oakville", lat: 43.4675, lon: -79.6877 },
  { slug: "milton", name: "Milton", lat: 43.5183, lon: -79.8774 },
  { slug: "markham", name: "Markham", lat: 43.8561, lon: -79.337 },
  { slug: "richmond-hill", name: "Richmond Hill", lat: 43.8828, lon: -79.4403 },
  { slug: "burlington", name: "Burlington", lat: 43.3255, lon: -79.799 },
];

export const DEFAULT_CITY = "toronto";

export function findCity(slug: string | null | undefined): City | undefined {
  return CITIES.find((c) => c.slug === slug);
}
