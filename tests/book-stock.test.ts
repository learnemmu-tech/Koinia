import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { physicalRequestFitsListedStock } from "../src/lib/books/access.ts";

test("physical requests cannot exceed listed stock minus outstanding requests", () => {
  assert.equal(physicalRequestFitsListedStock(5, 0, 5), true);
  assert.equal(physicalRequestFitsListedStock(5, 3, 2), true);
  assert.equal(physicalRequestFitsListedStock(5, 3, 3), false);
  assert.equal(physicalRequestFitsListedStock(5, 5, 1), false);
  assert.equal(physicalRequestFitsListedStock(0, 0, 1), false);
  assert.equal(physicalRequestFitsListedStock(5, 0, 0), false);
});

test("book order insert locks the physical edition and does not decrement stock", () => {
  const source = readFileSync(
    new URL("../src/lib/postgres/book-orders.ts", import.meta.url),
    "utf8"
  );
  assert.match(source, /for update/i);
  assert.equal(source.includes("stockQuantity: sql`${bookPhysicalEditions.stockQuantity} -"), false);
  assert.match(source, /paymentStatus: "pending"/);
  assert.match(source, /BookStockUnavailableError/);
});

test("subscription Razorpay checkout uses FaithSouls site name", () => {
  const source = readFileSync(
    new URL(
      "../src/components/subscription/razorpay-subscription-button.tsx",
      import.meta.url
    ),
    "utf8"
  );
  assert.equal(source.includes("FaithConnectHub"), false);
  assert.equal(source.includes("siteConfig.name"), true);
});
