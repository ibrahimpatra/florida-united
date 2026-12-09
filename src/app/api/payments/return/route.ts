import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { settleOrderPayment } from '@/lib/payments/settle';
import { notifyOrderPlaced } from '@/lib/place-order-handler';
import { log } from '@/lib/logger';
import { limited, clientIp } from '@/lib/rate-limit';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Where the payment provider sends the customer back to. The query string is only a hint:
 * we ask the provider server to server before anything is marked paid.
 */
async function __GET(req: NextRequest) {
  const u = new URL(req.url);
  const app = (process.env.NEXT_PUBLIC_APP_URL || u.origin).replace(/\/$/, '');
  const orderId = u.searchParams.get('orderId') || '';
  const hint = u.searchParams.get('tap_id') || u.searchParams.get('paymentId') || u.searchParams.get('Id') || undefined;
  // this address has to be open to everyone (the provider sends the customer here), so: valid ids only, and a limit per visitor
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(orderId) || limited(`payret:${clientIp(req)}`, 30, 10 * 60_000)) return NextResponse.redirect(`${app}/account/orders`);
  try {
    const session = await getServerSession(authOptions);
    const r = await settleOrderPayment(orderId, hint);
    if (r.paid) {
      if (!r.already && r.order) { try { await notifyOrderPlaced(r.order); } catch (e: any) { log.error('payments', 'paid but notification failed', { orderId, error: e?.message }); } }
      return NextResponse.redirect(`${app}/checkout/success?orderId=${orderId}${r.order?.orderNumber && session?.user?.id && r.order.userId === session.user.id ? `&n=${encodeURIComponent(r.order.orderNumber)}` : ''}`);
    }
  } catch (e: any) { log.error('payments', 'return handler failed', { orderId, error: e?.message }); }
  return NextResponse.redirect(`${app}/account/orders/${orderId}?payment=failed`);
}
export const GET = withLog('GET', '/api/payments/return', __GET);
