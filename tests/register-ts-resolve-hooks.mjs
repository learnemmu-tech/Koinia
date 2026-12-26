import { register } from "node:module";

register("./ts-resolve-hooks.mjs", {
  parentURL: import.meta.url,
});
