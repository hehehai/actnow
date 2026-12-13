import { feedbackPanelRouter } from "./feedback";
import { logsPanelRouter } from "./logs";
import { postRouter } from "./post";
import { referralPanelRouter } from "./referral";
import { statRouter } from "./stat";
import { toolsPanelRouter } from "./tools";
import { userRouter } from "./user";

export const panelRouter = {
  user: userRouter,
  stat: statRouter,
  post: postRouter,
  feedback: feedbackPanelRouter,
  logs: logsPanelRouter,
  referral: referralPanelRouter,
  tools: toolsPanelRouter,
};
