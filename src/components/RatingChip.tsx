import type { Rating } from "@/lib/scoring";

const LABEL: Record<Rating, string> = { great: "Great", good: "Good", fair: "Fair", poor: "Poor" };

export function RatingChip({ rating }: { rating: Rating }) {
  return <span className={`chip chip-${rating}`}>{LABEL[rating]}</span>;
}
