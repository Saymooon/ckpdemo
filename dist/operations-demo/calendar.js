(function (root) {
  'use strict';
  const DAY = 86400000, H = DAY / 24, MIN = H / 60, OFFSET = 9 * H;
  const EPSILON = 0.001;

  function build(start, week, days = 90) {
    const midnight = Math.floor((start + OFFSET) / DAY) * DAY - OFFSET;
    const windows = [];
    for (let i = -1; i <= days; i++) {
      const day = midnight + i * DAY;
      const shift = week[new Date(day + OFFSET).getUTCDay()];
      if (!shift || shift.minutes === 0) continue;
      const from = day + shift.start * MIN;
      const to = from + shift.minutes * MIN;
      const previous = windows[windows.length - 1];
      if (previous && previous[1] >= from) previous[1] = Math.max(previous[1], to);
      else windows.push([from, to]);
    }
    return windows;
  }

  function forMachine(windows, { availableFrom = -Infinity, downFrom, downUntil }) {
    const result = [];
    for (const [from, to] of windows) {
      const start = Math.max(from, availableFrom);
      if (start >= to) continue;
      if (downFrom === undefined || to <= downFrom || start >= downUntil) result.push([start, to]);
      else {
        if (start < downFrom) result.push([start, downFrom]);
        if (to > downUntil) result.push([downUntil, to]);
      }
    }
    return result;
  }

  function nextIndex(windows, time) {
    let low = 0, high = windows.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (windows[mid][1] <= time + EPSILON) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  function schedule(windows, ready, hours) {
    let left = hours * H;
    const segments = [];
    for (let i = nextIndex(windows, ready); i < windows.length; i++) {
      const [from, to] = windows[i];
      const start = Math.max(ready, from);
      if (hours === 0) return { start, end: start, segments };
      const end = Math.min(to, start + left);
      segments.push([start, end]);
      left -= end - start;
      if (left <= EPSILON) return { start: segments[0][0], end, segments };
    }
    return null;
  }

  function laborHours(windows, start, end) {
    let total = 0, overtime = 0;
    for (const [from, to] of windows) {
      const low = Math.max(from, start), high = Math.min(to, end);
      if (low >= high) continue;
      total += high - low;
      for (let day = Math.floor((low + OFFSET) / DAY) * DAY - OFFSET; day < high; day += DAY) {
        const span = Math.max(0, Math.min(high, day + DAY) - Math.max(low, day));
        const regular = Math.max(0, Math.min(high, day + 22 * H) - Math.max(low, day + 6 * H));
        overtime += span - regular;
      }
    }
    return { total: total / H, overtime: overtime / H };
  }

  function active(segments, t) {
    return segments.some(([from, to]) => from <= t && t < to);
  }

  const api = { build, forMachine, schedule, laborHours, active };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FlowCalendar = api;
})(globalThis);
