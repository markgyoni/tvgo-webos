/** Where a new favourite goes, so that the others keep their numbers: before which channel of the account's order. Null for the end, undefined when it is last already. */
export function placeForNew(order: string[], favourites: string[], id: string): string | null | undefined {
  const at = order.indexOf(id);
  let last = -1;
  order.forEach((x, i) => { if (x !== id && favourites.indexOf(x) >= 0) last = i; });
  if (last < at) return undefined;
  return last + 1 < order.length ? order[last + 1]! : null;
}
