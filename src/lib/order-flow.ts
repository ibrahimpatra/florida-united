/**
 * The order status flow, in one place. The server enforces it (order-actions.ts) and the admin screens only show the steps it allows.
 * Shipped orders cannot be cancelled by anyone. Delivered orders only move on when the customer asks for a return.
 */
/** Orders that have not reached the customer yet. Staff may move between these freely (forward, skipping steps, or back to correct a mistake). */
export const PRE_DELIVERY = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery'] as const;
const SHIP_AT = PRE_DELIVERY.indexOf('shipped');
const preSteps = (cur: string): string[] => {
  const i = PRE_DELIVERY.indexOf(cur as any);
  return [...PRE_DELIVERY.filter(x => x !== cur), 'delivered', ...(i < SHIP_AT ? ['cancelled'] : [])];   // shipped orders cannot be cancelled
};
export const NEXT_STEPS: Record<string, string[]> = {
  pending: preSteps('pending'), confirmed: preSteps('confirmed'), processing: preSteps('processing'),
  packed: preSteps('packed'), shipped: preSteps('shipped'), out_for_delivery: preSteps('out_for_delivery'),
  delivered: [],   // only the customer's return request moves a delivered order (revenue and loyalty points depend on it)
  return_requested: ['return_approved', 'return_rejected'],
  return_approved: ['return_picked_up'],
  return_picked_up: ['returned'],
  returned: ['refunded'],
  refunded: [], cancelled: [], return_rejected: [],
};
/** What a move means: forward (customer is told), backward (a silent correction), and which in-between steps it jumps over. */
export function describeMove(from: string, to: string): { kind: 'forward' | 'backward' | 'other'; skipped: string[] } {
  const a = PRE_DELIVERY.indexOf(from as any); const flow = [...PRE_DELIVERY, 'delivered'];
  const b = flow.indexOf(to);
  if (a < 0 || b < 0) return { kind: 'other', skipped: [] };
  if (b < a) return { kind: 'backward', skipped: [] };
  return { kind: 'forward', skipped: flow.slice(a + 1, b) };
}
export const nextSteps = (status: string): string[] => NEXT_STEPS[status] || [];
export const isFinalStatus = (status: string) => nextSteps(status).length === 0;
/** Customers may cancel only before the order is processed. */
export const customerCanCancel = (status: string) => ['pending', 'confirmed'].includes(status);
/** Admins may cancel until it ships. */
export const adminCanCancel = (status: string) => nextSteps(status).includes('cancelled');
export const STEP_LABEL: Record<string, string> = {
  confirmed: 'Confirm order', processing: 'Start processing', packed: 'Packed, ready for delivery', shipped: 'Mark as shipped', out_for_delivery: 'Out for delivery', delivered: 'Mark delivered',
  return_approved: 'Approve return', return_rejected: 'Reject return', return_picked_up: 'Return picked up', returned: 'Item received back', refunded: 'Mark refunded', cancelled: 'Cancel order',
};
