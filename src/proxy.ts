import { NextResponse, type NextRequest } from "next/server";

// 楽観的チェック: セッション Cookie がなければログイン画面へ。
// 実際の認証・認可はサーバー側（src/lib/auth.ts / policy.ts）で毎リクエスト検証する。
const PROTECTED = ["/admin", "/implementer", "/staff", "/employee"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    if (!request.cookies.get("sc_session")) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
