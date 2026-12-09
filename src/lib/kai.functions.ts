import { createServerFn } from "@tanstack/react-start";
import { kaiRequestSchema } from "@/kai/types";
import { runKai } from "./kai.server";

export const askKai = createServerFn({ method: "POST" })
  .inputValidator((d) => kaiRequestSchema.parse(d))
  .handler(async ({ data }) => runKai(data));
