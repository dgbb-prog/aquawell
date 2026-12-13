const isPickup = (type: string) =>
  type.toLowerCase().replace(/[\s-]/g, '') === 'pickup';

export function getUnitPrice(
  item: { price: number; pickup_price?: number | null },
  type: string
) {
  return isPickup(type) ? (item.pickup_price ?? item.price) : item.price;
}
