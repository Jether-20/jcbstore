/**
 * Who may open which protected area (US-04, FR-AUTH-06, docs/04-system-design.md section 6).
 * Pure: the server guards in src/server/auth/ load the user and profile, then ask this.
 */

/** Request header set by src/proxy.ts: the path (and query) the visitor asked for. */
export const REQUEST_PATH_HEADER = "x-jcb-path";

export type Area = "account" | "admin" | "merchant" | "affiliate";

/** What to do with the request: let it through, or where to send the visitor. */
export type AccessDecision = "allow" | "login" | "home" | "account";

export type Viewer = { role: "CUSTOMER" | "ADMIN" } | null;

export type ProfileStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";

/**
 * - Not logged in: always "login".
 * - `/admin/*`: only `ADMIN`; anyone else goes home.
 * - `/merchant/*` and `/affiliate/*`: only an APPROVED profile. No profile, or a pending, rejected
 *   or suspended one, goes to `/account`, where the user can see or start their application.
 * - `/account/*`: any logged-in user.
 */
export function accessDecision(area: Area, viewer: Viewer, profileStatus: ProfileStatus | null = null): AccessDecision {
  if (!viewer) return "login";
  switch (area) {
    case "account":
      return "allow";
    case "admin":
      return viewer.role === "ADMIN" ? "allow" : "home";
    case "merchant":
    case "affiliate":
      return profileStatus === "APPROVED" ? "allow" : "account";
  }
}
