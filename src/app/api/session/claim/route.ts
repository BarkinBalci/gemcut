import { cookies } from "next/headers";

import type { ClaimGuestVideosResponse } from "@/lib/api-types";
import { handle, HttpError, json } from "@/lib/server/http";
import { forgetGuestKey, guestKeyHash, hasGuestCookie, signedInUserId } from "@/lib/server/identity";
import { claimGuestVideos } from "@/lib/server/videos";

// The browser calls this right after a sign-in. A second call finds no guest cookie and moves nothing.
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const jar = await cookies();
    if (!hasGuestCookie(jar)) return json<ClaimGuestVideosResponse>({ claimed: 0 });

    const userId = await signedInUserId(jar);
    if (!userId) throw new HttpError(401, "Sign in first.");

    const keyHash = guestKeyHash(jar);
    const claimed = keyHash ? await claimGuestVideos(userId, keyHash) : 0;
    forgetGuestKey(jar, request);
    return json<ClaimGuestVideosResponse>({ claimed });
  });
}
