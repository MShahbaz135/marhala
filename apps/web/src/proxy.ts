import { NextRequest, NextResponse } from 'next/server';
/** The first visit goes to the language of the browser. */
export function proxy(req: NextRequest) {
  const wantsArabic = req.headers.get('accept-language')?.toLowerCase().startsWith('ar');
  return NextResponse.redirect(new URL(wantsArabic ? '/ar/home' : '/en/home', req.url));
}
export const config = { matcher: '/' };
