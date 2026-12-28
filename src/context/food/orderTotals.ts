/**
 * The only place where the POS calculates an order. The screen, the receipt
 * and the recorded sale all use it. The API follows the same rules
 * (Core.calculate_* and Core.apply_discount).
 *
 * Prices include 12% VAT, except products marked as without VAT. SC/PWD items
 * lose the VAT first, then get their discount. Every other discount lowers
 * the price the VAT is based on. An SC/PWD card on the whole order does the
 * same as a card on each item.
 */
const VAT = 0.12;

/** What the law gives a senior citizen or a person with a disability */
export const CARD_PERCENT = 20;

/** Half a centavo goes up, also when the computer sees 0.4999999999 */
export const round2 = (n: number) =>
  Math.round(Number((n * 100).toFixed(6))) / 100;

type DiscountType = "pwd" | "sc" | "manual" | "percentage";

export interface PricedItem {
  price: number;
  qty: number;
  /** False for a product without VAT */
  vatable?: boolean;
  isVoid?: boolean;
  discount_type?: DiscountType;
  percentDiscount?: number;
  itemTotalDiscount?: number;
}

export interface OrderDiscount {
  discountCategory?: "voucher" | "sc-pwd" | "manual";
  type: "percentage" | "fixed";
  value: number;
}

const vatRate = (item: PricedItem) => (item.vatable === false ? 0 : VAT);
const isVatExempt = (type?: DiscountType) => type === "sc" || type === "pwd";

/** Discount fields of an item, for its current price and quantity. */
export function itemDiscount(
  item: PricedItem,
  type: DiscountType,
  value: number,
) {
  const gross = item.price * item.qty;
  if (isVatExempt(type)) {
    const percent = value || 20;
    const withoutVat = gross / (1 + vatRate(item));
    const discount = (withoutVat * percent) / 100;
    return {
      percentDiscount: percent,
      itemTotalDiscount: discount,
      vatRemovedAmount: gross - withoutVat,
      vatExemptSalesAmount: withoutVat - discount,
    };
  }
  const discount =
    type === "percentage" ? (gross * value) / 100 : Math.min(value, gross);
  return {
    percentDiscount: gross ? (discount / gross) * 100 : 0,
    itemTotalDiscount: discount,
    vatRemovedAmount: 0,
    vatExemptSalesAmount: 0,
  };
}

export function calcOrder(
  items: PricedItem[],
  orderDiscount: OrderDiscount | null,
) {
  const card = orderDiscount?.discountCategory === "sc-pwd";
  const lines = items
    .filter((i) => !i.isVoid)
    .map((i) => {
      const gross = round2(i.price * i.qty);
      const exempt = isVatExempt(i.discount_type);
      const withoutVat = exempt ? gross / (1 + vatRate(i)) : gross;
      const discount = i.itemTotalDiscount ?? 0;
      const net = round2(withoutVat - discount);
      if (card && !exempt) {
        const base = gross / (1 + vatRate(i));
        const cardDiscount = (base * orderDiscount.value) / 100;
        const cardNet = round2(base - cardDiscount);
        // Never two discounts on one item: the customer gets the better one
        if (cardNet < net) {
          return {
            gross,
            exempt: true,
            vatable: i.vatable !== false,
            withoutVat: base,
            discount: 0,
            cardDiscount,
            net: cardNet,
          };
        }
      }
      return {
        gross,
        exempt,
        vatable: i.vatable !== false,
        withoutVat,
        discount,
        cardDiscount: 0,
        net,
      };
    });
  const sum = (f: (l: (typeof lines)[number]) => number) =>
    round2(lines.reduce((total, l) => total + f(l), 0));

  // Rounded for each item, because the server keeps centavos for each item
  const subTotal = sum((l) => l.gross);
  const itemDiscountTotal = sum((l) => round2(l.discount));
  const cardDiscountTotal = sum((l) => round2(l.cardDiscount));
  const beforeOrderDiscount = sum((l) => l.net);

  const wanted = !orderDiscount || card
    ? 0
    : orderDiscount.type === "percentage"
      ? (beforeOrderDiscount * orderDiscount.value) / 100
      : orderDiscount.value;
  const taken = Math.min(
    Math.max(round2(wanted), 0),
    beforeOrderDiscount,
  );

  // Share the order discount over the items, to know the VAT that is left
  let priceLeft = beforeOrderDiscount;
  let discountLeft = taken;
  let vatableSales = 0;
  let vatAmount = 0;
  let vatExemptSales = 0;
  const linePaid: number[] = [];
  for (const line of lines) {
    const share = priceLeft
      ? round2((discountLeft * line.net) / priceLeft)
      : 0;
    priceLeft = round2(priceLeft - line.net);
    discountLeft = round2(discountLeft - share);
    const paid = round2(line.net - share);
    linePaid.push(paid);
    if (line.exempt || !line.vatable) {
      vatExemptSales += line.exempt ? round2(line.withoutVat) : paid;
      continue;
    }
    const sales = round2(paid / (1 + VAT));
    vatableSales += sales;
    vatAmount += paid - sales;
  }

  return {
    itemCount: lines.length,
    /** Menu prices, before any discount */
    subTotal,
    itemDiscountTotal,
    /** VAT taken off SC/PWD items */
    vatRemoved: round2(
      subTotal - itemDiscountTotal - cardDiscountTotal - beforeOrderDiscount,
    ),
    orderTotalDiscount: round2(taken + cardDiscountTotal),
    grandTotal: round2(beforeOrderDiscount - taken),
    vatableSales: round2(vatableSales),
    vatAmount: round2(vatAmount),
    vatExemptSales: round2(vatExemptSales),
    /** What is paid for each item that was not removed, in order */
    linePaid,
  };
}

export type OrderTotals = ReturnType<typeof calcOrder>;
