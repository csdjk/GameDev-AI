import entry from "../entry.json";
import { createDemo } from "../src/index";
import { mount } from "../../elemental/examples/host";

import { createPreviewModel } from "../../../website/catalog/preview-model";
mount(entry, createDemo, createPreviewModel);
