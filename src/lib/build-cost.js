// Fast build pricing by size of the change (micro-credits).
// Tiny edit 0.25 · small 0.5 · standard 1 · large 1.5 · very large 2.
/** @param {{type:string,path:string,content?:string}[]} ops */
export function buildCreditCost(ops) {
  const files = ops.length;
  const created = ops.filter((o) => o.type === "CREATE_FILE").length;
  const bytes = ops.reduce((n, o) => n + (o.content ? o.content.length : 0), 0);
  if (files <= 1 && created === 0 && bytes <= 4000) return 0.25;
  if (files <= 2 && created === 0) return 0.5;
  if (files <= 4 && created <= 1) return 1;
  if (files <= 7) return 1.5;
  return 2;
}
/** Highest Fast build price, held up front and settled after the build. */
export const BUILD_HOLD = 2;
