function computeVisibleRange(scrollTop, rowHeight, viewportHeight, totalCount, overscan, headHeight) {
  headHeight = headHeight || 0;
  overscan = overscan || 0;
  if (totalCount <= 0 || rowHeight <= 0) return { start: 0, end: 0 };
  let start = Math.floor((scrollTop - headHeight) / rowHeight) - overscan;
  if (start < 0) start = 0;
  let end = Math.ceil((scrollTop - headHeight + viewportHeight) / rowHeight) + overscan;
  if (end > totalCount) end = totalCount;
  if (end < start) end = start;
  return { start, end };
}
function computeVisibleRangeVar(offs, scrollTop, viewportHeight, overscan) {
  const n = offs.length - 1;
  overscan = overscan || 0;
  if (n <= 0) return { start: 0, end: 0 };
  const lo = scrollTop, hi = scrollTop + viewportHeight;
  let a = 0, b = n - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (offs[m] <= lo) a = m; else b = m - 1; }
  let c = a, d = n;
  while (c < d) { const m = (c + d) >> 1; if (offs[m] >= hi) d = m; else c = m + 1; }
  let start = a - overscan, end = c + overscan;
  if (start < 0) start = 0;
  if (end > n) end = n;
  if (end < start) end = start;
  return { start, end };
}
