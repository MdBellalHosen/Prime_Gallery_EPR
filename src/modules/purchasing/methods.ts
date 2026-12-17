export const PAYMENT_METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "card"] as const;
export type Method = (typeof PAYMENT_METHODS)[number];
