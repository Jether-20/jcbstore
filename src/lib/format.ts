const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const formatMoney = (cents: number) => currency.format(cents / 100);

export const formatPercent = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;

/** SQLite datetime('now') strings are UTC without a zone marker. */
export const formatDate = (sqliteDate: string) =>
  new Date(sqliteDate.replace(" ", "T") + "Z").toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
