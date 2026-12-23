// Which talking-avatar company a call uses (2026-12-23). HeyGen LiveAvatar is the default and is not
// changed by any of this; Nuance Live is the second option (docs/NUANCE-PHASE0.md).
//   - NEXT_PUBLIC_AVATAR_PROVIDER=heygen|nuance sets the default for every call (built into the client
//     bundle: change it, then rebuild / redeploy)
//   - ?avatar=heygen or ?avatar=nuance in the call page's URL overrides it for that call
// Pure: used by the call screen and by /api/health.

export type AvatarProvider = "heygen" | "nuance";

const valid = (v: string | null | undefined): AvatarProvider | null => {
  const s = (v ?? "").trim().toLowerCase();
  return s === "heygen" || s === "nuance" ? s : null;
};

/** The default from the environment (heygen unless it says nuance) */
export function defaultAvatarProvider(envValue: string | undefined): AvatarProvider {
  return valid(envValue) ?? "heygen";
}

/** The provider for one call: ?avatar= in the URL first, then the environment default */
export function chooseAvatarProvider(search: string, envValue: string | undefined): AvatarProvider {
  const fromUrl = new URLSearchParams(search).get("avatar");
  return valid(fromUrl) ?? defaultAvatarProvider(envValue);
}
