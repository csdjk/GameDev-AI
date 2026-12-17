import entry from "../entry.json";
import { createDemo } from "../src/index";
import { mount } from "../../elemental/examples/host";

mount(entry, createDemo);
