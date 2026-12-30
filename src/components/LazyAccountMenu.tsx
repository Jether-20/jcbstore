"use client";

import dynamic from "next/dynamic";

/**
 * The account menu in its own bundle (TS-10): its dropdown code is large, and guests, who never see
 * the menu, do not download it. It is still part of the server's HTML for a logged-in user.
 */
export const AccountMenu = dynamic(() => import("./AccountMenu").then((m) => m.AccountMenu));
