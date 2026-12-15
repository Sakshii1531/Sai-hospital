/**
 * Taking one test off an order. The order's discount is shared by price, so what comes off the
 * bill is the test's price less its share. The bill never goes up, whatever the kind of discount
 * (a flat one can be larger than what is left).
 */
export function withoutTest({ subtotal, discount }: { subtotal: number; discount: number }, price: number) {
  const left = subtotal - price;
  const share = subtotal > 0 ? Math.round((discount * left) / subtotal) : 0;
  const newDiscount = Math.min(left, Math.max(share, discount - price));
  const total = left - newDiscount;
  return { subtotal: left, discount: newDiscount, total, off: subtotal - discount - total };
}
