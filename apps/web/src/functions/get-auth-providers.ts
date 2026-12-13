import { getAuth } from "@actnow/auth";
import { createServerFn } from "@tanstack/react-start";

export const getAuthProviders = createServerFn({ method: "GET" }).handler(
  () => {
    const providers = getAuth().options.socialProviders;
    return {
      github: Boolean(providers?.github),
      google: Boolean(providers?.google),
    };
  }
);
