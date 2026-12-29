/** Votes needed to pass: more than half of the connected players. */
export function votesNeeded(connectedPlayers: number): number {
  return Math.floor(connectedPlayers / 2) + 1;
}
