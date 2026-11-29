import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { adminGetProductReviews, adminAddReview } from '@/lib/firestore-admin';
import { limited } from '@/lib/rate-limit';

async function __GET(req: NextRequest) {
  const productId = new URL(req.url).searchParams.get('productId');
  if (!productId) return NextResponse.json({ error: 'productId required' }, { status: 400 });
  try {
    return NextResponse.json(await adminGetProductReviews(productId));
  } catch (e) { return NextResponse.json({ error: 'Failed' }, { status: 500 }); }
}

async function __POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (limited(`review:${session.user.id}`, 10, 10 * 60_000)) return NextResponse.json({ error: 'Too many reviews. Please wait a few minutes.' }, { status: 429 });
  try {
    const data = await req.json();
    const rating = Math.round(Number(data?.rating));
    if (!data?.productId || !(rating >= 1 && rating <= 5)) return NextResponse.json({ error: 'Choose a rating from 1 to 5.' }, { status: 400 });
    // only known fields are kept; a customer cannot set approval, ids or dates
    const id = await adminAddReview({ productId: String(data.productId), rating, title: String(data.title || '').slice(0, 120), comment: String(data.comment || '').slice(0, 2000), userId: session.user.id, userName: session.user.name || 'Customer', isApproved: true } as any);
    return NextResponse.json({ success: true, id });
  } catch (e) { return NextResponse.json({ error: 'Failed' }, { status: 500 }); }
}

export const GET = withLog('GET', '/api/reviews', __GET);
export const POST = withLog('POST', '/api/reviews', __POST);
