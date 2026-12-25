export {
  FACTIONS, FACTIONS_BY_ID, CITIES, CITIES_BY_ID, OFFICER_DEFS, OFFICER_IDS_BY_FACTION, OFFICER_ROWS,
  TERRAIN_RULES, WEATHER_RULES, WEATHER_LABEL, TERRAIN_LABEL, ARM_LABEL, ARM_ORDER
} from '../game/world';
import { CITIES, FACTIONS } from '../game/world';

export const OWNED_CITY_NAMES: Record<string, string[]> = Object.fromEntries(
  FACTIONS.map((f) => [f.id, CITIES.filter((c) => c.factionId === f.id).map((c) => c.name)])
);
