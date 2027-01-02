export const positions = ["GK", "RB", "CB", "LB", "CDM", "CM", "RM", "LM", "CAM", "RW", "LW", "ST"] as const;
export type Position = typeof positions[number];
export type Player = [name: string, age: number, nationality: string, position: Position, ovr: number];
export type CountrySquads = Record<number, Player[]>;

// Bump on replacement because these static files are immutable.
export const SQUAD_PATH = "/squads/v2";

// Always start with the exported rating, so limits never affect other players.
export function seasonSquad(players: Player[], seasons: number, qualityChange = 0): Player[] {
  return players.map(([name, age, country, pos, ovr]) =>
    [name, age + seasons, country, pos, Math.max(1, Math.min(99, ovr + qualityChange))]);
}
