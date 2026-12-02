import { Planner } from "@/components/Planner";
import { CITIES, DEFAULT_CITY } from "@/lib/cities";

export default function Home() {
  return <Planner cities={CITIES.map(({ slug, name }) => ({ slug, name }))} defaultCity={DEFAULT_CITY} />;
}
