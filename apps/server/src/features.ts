// Extras that could need a paid plan one day. Everyone has all of them for now.
// To put one behind a paywall, decide here who has it. The API and site follow.
import type { Features } from "@tokencount/shared";
import { RequestError } from "./errors.js";
import type { SignedInUser } from "./orgs.js";

export const features: Record<keyof Features, (me: SignedInUser) => boolean> = {
  customAddress: () => true,
};

export function listFeatures(me: SignedInUser): Features {
  return { customAddress: features.customAddress(me) };
}

export function requireFeature(me: SignedInUser, feature: keyof Features): void {
  if (!features[feature](me)) throw new RequestError(402, "upgrade_required");
}
