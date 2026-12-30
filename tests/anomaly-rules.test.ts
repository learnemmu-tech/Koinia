import assert from "node:assert/strict";
import test from "node:test";

import {
  ANOMALY_RULES,
  anomalyGroupKey,
  anomalyThresholdReached,
  readAnomalyRuleOverrides,
} from "../src/lib/security/anomaly-rules.ts";
import {
  audiencesForSecurityEvent,
  isNotificationExcludedEvent,
} from "../src/lib/security/notification-policy.ts";

test("a single failure does not meet anomaly thresholds", () => {
  for (const rule of ANOMALY_RULES) {
    assert.equal(rule.threshold >= 2, true);
    assert.equal(anomalyThresholdReached(1, rule.threshold), false);
    assert.equal(anomalyThresholdReached(rule.threshold - 1, rule.threshold), false);
    assert.equal(anomalyThresholdReached(rule.threshold, rule.threshold), true);
  }
});

test("anomaly grouping keys stay stable for the same actor and tenant", () => {
  assert.equal(
    anomalyGroupKey({ ruleId: "failed_step_up", actorUserId: "user-1" }),
    anomalyGroupKey({ ruleId: "failed_step_up", actorUserId: "user-1" })
  );
  assert.notEqual(
    anomalyGroupKey({ ruleId: "failed_step_up", actorUserId: "user-1" }),
    anomalyGroupKey({ ruleId: "failed_step_up", actorUserId: "user-2" })
  );
});

test("invalid threshold overrides keep the documented defaults", () => {
  const rules = readAnomalyRuleOverrides({
    ANOMALY_FAILED_STEP_UP_THRESHOLD: "1",
    ANOMALY_FAILED_STEP_UP_WINDOW_MINUTES: "2",
  });
  const rule = rules.find((item) => item.id === "failed_step_up");
  assert.equal(rule?.threshold, 5);
  assert.equal(rule?.windowMinutes, 15);
});

test("anomaly notifications use existing routing and do not recurse", () => {
  assert.equal(isNotificationExcludedEvent("security.anomaly.detected"), false);
  assert.equal(
    audiencesForSecurityEvent({
      eventType: "security.anomaly.detected",
      severity: "critical",
    }).includes("super_admin"),
    true
  );
  assert.equal(isNotificationExcludedEvent("audit.notification.dead_letter"), true);
  assert.deepEqual(
    audiencesForSecurityEvent({
      eventType: "donation.receiving.change_requested",
      severity: "important",
      churchId: "church",
    }),
    ["church_admin"]
  );
});
