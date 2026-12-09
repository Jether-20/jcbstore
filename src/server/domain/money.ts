// Pure money helpers. Amounts are integer centavos (docs/04-system-design.md 3.1).

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

/** Formats an amount in centavos as Philippine pesos, e.g. 129900 -> "₱1,299.00". */
export const formatPeso = (centavos: number) => peso.format(centavos / 100);
