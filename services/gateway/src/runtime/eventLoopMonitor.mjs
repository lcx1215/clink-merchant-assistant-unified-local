import {
  monitorEventLoopDelay as createEventLoopDelayHistogram,
  performance
} from 'node:perf_hooks';

const DEFAULT_INTERVAL_MS = 30_000;
const DELAY_RESOLUTION_MS = 20;

export function createEventLoopMonitor({
  enabled = false,
  logger = line => console.log(line),
  intervalMs = DEFAULT_INTERVAL_MS,
  monitorEventLoopDelay = createEventLoopDelayHistogram,
  eventLoopUtilization = (...args) => performance.eventLoopUtilization(...args),
  setInterval: scheduleInterval = globalThis.setInterval,
  clearInterval: cancelInterval = globalThis.clearInterval
} = {}) {
  if (!enabled) return disabledMonitor();

  const histogram = monitorEventLoopDelay({
    resolution: DELAY_RESOLUTION_MS
  });
  let previousElu = eventLoopUtilization();
  let activeRequests = 0;
  let activeSse = 0;
  let backpressureWaits = 0;
  let cancellations = 0;
  let closed = false;

  histogram.enable();
  const timer = scheduleInterval(sample, intervalMs);
  timer?.unref?.();

  function sample() {
    if (closed) return;
    try {
      const currentElu = eventLoopUtilization();
      const intervalElu = eventLoopUtilization(currentElu, previousElu);
      previousElu = currentElu;
      logger(JSON.stringify({
        event: 'node_event_loop_metrics',
        interval_ms: intervalMs,
        event_loop_delay_ms: {
          p50: nanosecondsToMilliseconds(histogram.percentile(50)),
          p95: nanosecondsToMilliseconds(histogram.percentile(95)),
          max: nanosecondsToMilliseconds(histogram.max)
        },
        event_loop_utilization: ratio(intervalElu?.utilization),
        active_requests: activeRequests,
        active_sse: activeSse,
        backpressure_waits: backpressureWaits,
        cancellations
      }));
    } catch {
      // Metrics must never interfere with request handling.
    } finally {
      backpressureWaits = 0;
      cancellations = 0;
      histogram.reset();
    }
  }

  return {
    trackRequest({ sse = false } = {}) {
      if (closed) return closedActivity();
      activeRequests += 1;
      if (sse) activeSse += 1;
      let activityClosed = false;
      return {
        close() {
          if (activityClosed) return;
          activityClosed = true;
          activeRequests = Math.max(0, activeRequests - 1);
          if (sse) activeSse = Math.max(0, activeSse - 1);
        }
      };
    },
    recordBackpressure() {
      if (!closed) backpressureWaits += 1;
    },
    recordCancellation() {
      if (!closed) cancellations += 1;
    },
    close() {
      if (closed) return;
      closed = true;
      cancelInterval(timer);
      histogram.disable();
    }
  };
}

function disabledMonitor() {
  return {
    trackRequest: closedActivity,
    recordBackpressure() {},
    recordCancellation() {},
    close() {}
  };
}

function closedActivity() {
  return {
    close() {}
  };
}

function nanosecondsToMilliseconds(value) {
  return rounded(Number(value) / 1_000_000, 3);
}

function ratio(value) {
  return rounded(Math.min(1, Math.max(0, Number(value) || 0)), 4);
}

function rounded(value, precision) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}
