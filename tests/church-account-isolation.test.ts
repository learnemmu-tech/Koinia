import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { roleMeetsMinimum, type MembershipRole } from "../src/types/membership.ts";

/**
 * Fixture for independent church accounts. No database and no customer rows.
 * Church A and Church B are separate organizations, which is how
 * provision-workspace creates an independent_church workspace.
 */
const CHURCH_A = "church-a";
const CHURCH_B = "church-b";
const ORG_A = "org-a";
const ORG_B = "org-b";

type Account = {
  name: string;
  orgId: string | null;
  orgRole: MembershipRole | null;
  churchId: string | null;
  churchRole: MembershipRole | null;
  churchStatus: "active" | "pending";
  superAdmin: boolean;
};

const adminA: Account = {
  name: "Administrator A",
  orgId: ORG_A,
  orgRole: "owner",
  churchId: CHURCH_A,
  churchRole: "church_admin",
  churchStatus: "active",
  superAdmin: false,
};
const adminB: Account = {
  name: "Administrator B",
  orgId: ORG_B,
  orgRole: "owner",
  churchId: CHURCH_B,
  churchRole: "church_admin",
  churchStatus: "active",
  superAdmin: false,
};
const memberA: Account = {
  name: "Member A",
  orgId: null,
  orgRole: null,
  churchId: CHURCH_A,
  churchRole: "member",
  churchStatus: "active",
  superAdmin: false,
};
const memberB: Account = {
  name: "Member B",
  orgId: null,
  orgRole: null,
  churchId: CHURCH_B,
  churchRole: "member",
  churchStatus: "active",
  superAdmin: false,
};

type ChurchRecord = { id: string; organizationId: string };

const churches: Record<string, ChurchRecord> = {
  [CHURCH_A]: { id: CHURCH_A, organizationId: ORG_A },
  [CHURCH_B]: { id: CHURCH_B, organizationId: ORG_B },
};

/**
 * Same branches as userCanManageChurch in src/lib/postgres/session.ts:
 * super admin, active organization membership on that church's organization,
 * otherwise an active church membership at editor or above.
 */
function canManageChurch(account: Account, churchId: string): boolean {
  const church = churches[churchId];
  if (!church) return false;
  if (account.superAdmin) return true;
  if (account.orgId === church.organizationId && account.orgRole) return true;
  if (account.churchId !== churchId || account.churchStatus !== "active" || !account.churchRole) {
    return false;
  }
  return roleMeetsMinimum(account.churchRole, "editor");
}

function canAccessChurch(account: Account, churchId: string): boolean {
  const church = churches[churchId];
  if (!church) return false;
  if (account.superAdmin) return true;
  if (account.orgId === church.organizationId && account.orgRole) return true;
  return account.churchId === churchId && account.churchStatus === "active";
}

const resources = [
  "church profile",
  "members",
  "events",
  "sermons",
  "articles",
  "prayer requests",
  "uploaded files",
  "donation campaigns",
  "analytics",
  "subscription records",
  "church settings",
] as const;

test("independent church accounts deny cross-account manage and read", () => {
  const cases = [
    { actor: adminA, target: CHURCH_B, manage: false, read: false },
    { actor: adminB, target: CHURCH_A, manage: false, read: false },
    { actor: memberA, target: CHURCH_B, manage: false, read: false },
    { actor: memberB, target: CHURCH_A, manage: false, read: false },
    { actor: memberA, target: CHURCH_A, manage: false, read: true },
    { actor: memberB, target: CHURCH_B, manage: false, read: true },
    { actor: adminA, target: CHURCH_A, manage: true, read: true },
    { actor: adminB, target: CHURCH_B, manage: true, read: true },
  ];

  for (const entry of cases) {
    for (const resource of resources) {
      assert.equal(
        canManageChurch(entry.actor, entry.target),
        entry.manage,
        `${entry.actor.name} manage ${resource} on ${entry.target}`
      );
      assert.equal(
        canAccessChurch(entry.actor, entry.target),
        entry.read,
        `${entry.actor.name} read ${resource} on ${entry.target}`
      );
    }
  }
});

test("route guards still scope church accounts and do not drop authorization", () => {
  const content = readFileSync("src/app/api/content/route.ts", "utf8");
  const storage = readFileSync("src/app/api/storage/objects/[objectId]/route.ts", "utf8");
  const analytics = readFileSync("src/lib/admin-analytics-auth.ts", "utf8");
  const subscription = readFileSync("src/app/api/subscription/route.ts", "utf8");
  const settings = readFileSync("src/app/api/branches/[branchId]/settings/route.ts", "utf8");
  const prayer = readFileSync("src/lib/postgres/prayer-responses.ts", "utf8");
  const session = readFileSync("src/lib/postgres/session.ts", "utf8");
  const memberships = readFileSync("src/app/api/memberships/route.ts", "utf8");

  assert.match(content, /userCanManageChurch/);
  assert.match(content, /userCanManageContentRecord/);
  assert.match(storage, /userCanManageChurch/);
  assert.match(analytics, /managedChurchIds\.includes\(requestedChurch\)/);
  assert.match(subscription, /userCanAccessChurchContent/);
  assert.match(settings, /userCanManageOrganization/);
  assert.match(prayer, /userCanAccessChurchContent/);
  assert.match(memberships, /roleMeetsMinimum\(membership\.role, "church_admin"\)/);
  assert.match(session, /roleMeetsMinimum\(churchRow\.role as MembershipRole, "editor"\)/);
});
