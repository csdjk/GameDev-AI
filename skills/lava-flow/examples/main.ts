import entry from "../entry.json";
import { createDemo } from "../src/index";
import { mount } from "../../elemental/examples/host";

mount(entry, (host) =>
  createDemo({
    ...host,
    container: document.querySelector<HTMLElement>("#scene")!,
  }),
);
