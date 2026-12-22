import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRouteHref, parseHashLocation } from "./routeCodec";

test("parseHashLocation and formatRouteHref preserve atlas views and practice frames cleanly", () => {
  assert.deepEqual(parseHashLocation("#/atlas?view=grammar"), {
    route: {
      page: "atlas",
      topic: undefined,
      level: undefined,
      pos: undefined,
      grammar: undefined,
      q: undefined,
      view: "grammar",
      mode: undefined,
    },
    word: null,
  });

  assert.deepEqual(parseHashLocation("#/atlas?view=irregular&w=go"), {
    route: {
      page: "atlas",
      topic: undefined,
      level: undefined,
      pos: undefined,
      grammar: undefined,
      q: undefined,
      view: "irregular",
      mode: undefined,
    },
    word: "go",
  });

  assert.deepEqual(parseHashLocation("#/practice?frame=conditional"), {
    route: { page: "atlas", mode: "daily", grammar: "conditional" },
    word: null,
  });

  assert.deepEqual(parseHashLocation("#/practice?frame=invalid_frame"), {
    route: { page: "atlas" },
    word: null,
  });

  assert.equal(formatRouteHref({ page: "atlas", view: "grammar" }), "#/atlas?view=grammar");
  assert.equal(formatRouteHref({ page: "atlas", view: "irregular" }, "break"), "#/atlas?view=irregular&w=break");
  assert.equal(formatRouteHref({ page: "atlas", mode: "daily", grammar: "passive" }), "#/atlas?grammar=passive&mode=daily");
  assert.equal(formatRouteHref({ page: "today" }), "#/");
  assert.deepEqual(parseHashLocation("#/me?sync=ab12-cd34"), {
    route: { page: "me", syncCode: "AB12CD34" },
    word: null,
  });
  assert.deepEqual(parseHashLocation("#/me"), {
    route: { page: "me" },
    word: null,
  });
  assert.equal(formatRouteHref({ page: "me", syncCode: "AB12CD34" }), "#/me?sync=AB12CD34");
});
