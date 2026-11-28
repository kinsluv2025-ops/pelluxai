import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const startSignup = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      email: z.string().trim().email().max(254),
      password: z.string().min(8).max(72),
      redirectTo: z.string().url().max(500),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { startPelluxSignup } = await import("./signup-code.server");
    return startPelluxSignup(data.email, data.password, data.redirectTo);
  });
