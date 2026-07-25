/**
 * Net naming helpers — prime pairs for board-edge bridges (TB/jack).
 *
 * Convention: FOO and FOO' (or FOO') are a prime pair. A component with
 * ports on both sides of a pair is a pass-through / bridge.
 */

/** Trailing prime marks: ASCII ', Unicode ’, ′, backtick */
export const PRIME_CHARS = "'\u2019\u2032\u00B4`";

const PRIME_RE = new RegExp(`[${PRIME_CHARS}]$`);

/**
 * @param {string} name
 * @returns {{ base: string, primed: boolean }}
 */
export function pairKey(name) {
  const n = String(name || "");
  if (PRIME_RE.test(n)) {
    return { base: n.replace(PRIME_RE, ""), primed: true };
  }
  return { base: n, primed: false };
}

/** @param {string} name */
export function isPrimedNet(name) {
  return pairKey(name).primed;
}

/** @param {string} name */
export function netBase(name) {
  return pairKey(name).base;
}

/**
 * True if a and b form a single-prime pair (FOO / FOO').
 * @param {string} a
 * @param {string} b
 */
export function isPrimePair(a, b) {
  if (!a || !b || a === b) return false;
  const pa = pairKey(a);
  const pb = pairKey(b);
  return pa.base === pb.base && pa.primed !== pb.primed;
}

/**
 * Find primed partner name among a list of net names, if any.
 * @param {string} name
 * @param {string[]} nets
 */
export function findPrimePartner(name, nets) {
  return nets.find((o) => isPrimePair(name, o)) || null;
}
