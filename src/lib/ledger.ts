// The ledger lives on the server (server/src/lib/ledger.ts): an append-only
// PostgreSQL table where each entry stores the SHA-256 of the one before it.
// Verification runs there too, via GET /api/ledger/verify. The UI only
// displays entries and the result.

export const GENESIS = '0'.repeat(64);

export const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
