// ============================================================
// Sales numbers for the artist dashboard, worked out from the artist's order list.
// No database calls here, so it is easy to test.
//   - Cancelled orders are never counted.
//   - Totals include the shipping fee (that is what the customer pays).
//   - "Earned" = orders marked as paid. "Waiting for payment" = confirmed or later, not yet marked paid
//     (the artist records payment by hand because there is no online payment yet).
// ============================================================

const PAYABLE_STATUSES = ["confirmed", "preparing", "shipped", "delivered"];

function sum(orders) {
    return orders.reduce((total, order) => total + Number(order.total || 0), 0);
}

// orders: rows from getArtistOrderOverview(). now: a Date (only changes in tests).
export function summarizeOrders(orders, now = new Date()) {
    const counted = orders.filter((order) => order.status !== "cancelled");

    const thisMonth = counted.filter((order) => {
        const placed = new Date(order.placed_at);
        return placed.getFullYear() === now.getFullYear() && placed.getMonth() === now.getMonth();
    });

    const toConfirm = orders.filter((order) => order.status === "placed");
    const toRecord = orders.filter((order) => PAYABLE_STATUSES.includes(order.status) && order.payment_status === "unpaid");
    const earned = counted.filter((order) => order.payment_status === "paid");

    // The last 6 months, oldest first (this month is the last bar)
    const months = [];
    for (let back = 5; back >= 0; back -= 1) {
        const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
        const inMonth = counted.filter((order) => {
            const placed = new Date(order.placed_at);
            return placed.getFullYear() === first.getFullYear() && placed.getMonth() === first.getMonth();
        });
        months.push({
            label: new Intl.DateTimeFormat("en-PH", { month: "short" }).format(first),
            fullLabel: new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric" }).format(first),
            total: sum(inMonth),
            orders: inMonth.length,
        });
    }

    return {
        salesThisMonth: sum(thisMonth),
        ordersThisMonth: thisMonth.length,
        earned: sum(earned),
        awaitingPayment: sum(toRecord),
        toConfirm,
        toRecord,
        months,
    };
}
