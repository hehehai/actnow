import { billingRouter } from "./billing";
import { feedbackRouter } from "./feedback";
import { postRouter } from "./post";
import { appReferralRouter } from "./referral";
import { appUserRouter } from "./user";

export const appRouter = {
  billing: billingRouter,
  feedback: feedbackRouter,
  post: postRouter,
  referral: appReferralRouter,
  user: appUserRouter,
};
