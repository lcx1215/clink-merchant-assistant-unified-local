import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventLoopMonitor } from '../src/runtime/eventLoopMonitor.mjs';

test('event loop monitor records interval metrics and owns request lifecycle counters', () => {
  const logs = [];
  const histogram = {
    enabled: 0,
    disabled: 0,
    resets: 0,
    max: 11_000_000,
    enable() {
      this.enabled += 1;
    },
    disable() {
      this.disabled += 1;
    },
    reset() {
      this.resets += 1;
    },
    percentile(value) {
      return value === 50 ? 2_000_000 : 8_500_000;
    }
  };
  const previousElu = { idle: 10, active: 5, utilization: 1 / 3 };
  const currentElu = { idle: 11, active: 9, utilization: 0.45 };
  const eluCalls = [];
  let absoluteReads = 0;
  const eventLoopUtilization = (...args) => {
    eluCalls.push(args);
    if (args.length === 0) {
      absoluteReads += 1;
      return absoluteReads === 1 ? previousElu : currentElu;
    }
    return { idle: 1, active: 4, utilization: 0.8 };
  };
  let intervalCallback;
  let unrefCalls = 0;
  let clearedTimer = null;
  const timer = {
    unref() {
      unrefCalls += 1;
    }
  };
  const monitor = createEventLoopMonitor({
    enabled: true,
    logger(line) {
      logs.push(JSON.parse(line));
    },
    monitorEventLoopDelay: () => histogram,
    eventLoopUtilization,
    setInterval: (callback, intervalMs) => {
      intervalCallback = callback;
      assert.equal(intervalMs, 30_000);
      return timer;
    },
    clearInterval: value => {
      clearedTimer = value;
    }
  });
  const request = monitor.trackRequest({ sse: true });
  monitor.recordBackpressure();
  monitor.recordCancellation();

  intervalCallback();

  assert.equal(histogram.enabled, 1);
  assert.equal(histogram.resets, 1);
  assert.equal(unrefCalls, 1);
  assert.deepEqual(eluCalls, [
    [],
    [],
    [currentElu, previousElu]
  ]);
  assert.deepEqual(logs, [{
    event: 'node_event_loop_metrics',
    interval_ms: 30_000,
    event_loop_delay_ms: {
      p50: 2,
      p95: 8.5,
      max: 11
    },
    event_loop_utilization: 0.8,
    active_requests: 1,
    active_sse: 1,
    backpressure_waits: 1,
    cancellations: 1
  }]);

  request.close();
  monitor.close();
  assert.equal(histogram.disabled, 1);
  assert.equal(clearedTimer, timer);
});

test('disabled event loop monitor is a no-op', () => {
  let delayFactoryCalls = 0;
  let intervalCalls = 0;
  const monitor = createEventLoopMonitor({
    enabled: false,
    monitorEventLoopDelay() {
      delayFactoryCalls += 1;
    },
    setInterval() {
      intervalCalls += 1;
    }
  });

  monitor.trackRequest({ sse: true }).close();
  monitor.recordBackpressure();
  monitor.recordCancellation();
  monitor.close();

  assert.equal(delayFactoryCalls, 0);
  assert.equal(intervalCalls, 0);
});
