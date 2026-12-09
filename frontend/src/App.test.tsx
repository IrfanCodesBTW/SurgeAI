import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import App from "./App";

it("renders the ReliefSwarm development status", () => {
  const markup = renderToStaticMarkup(<App />);
  expect(markup).toContain("<h1>ReliefSwarm</h1>");
  expect(markup).toContain("Development scaffold");
});
