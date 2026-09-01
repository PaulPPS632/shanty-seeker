import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/middleware";

export async function middleware(request: NextRequest) {
  const { supabase, supabaseResponse } = createClient(request);

  // Refreshing the auth token — required for Server Components to read a valid session.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  // A visitor without a session lands on a shared /panel link: send them to the
  // login screen but keep the destination so we can bring them back after auth.
  if (!user && pathname.startsWith("/panel")) {
    const url = request.nextUrl.clone();

    url.pathname = "/";
    url.search = "";
    url.searchParams.set("next", pathname + search);

    const redirectResponse = NextResponse.redirect(url);

    // Carry over the cookies Supabase just refreshed, otherwise the session
    // is dropped on every redirect and the user gets stuck in a login loop.
    supabaseResponse.cookies
      .getAll()
      .forEach((cookie) => redirectResponse.cookies.set(cookie));

    return redirectResponse;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
