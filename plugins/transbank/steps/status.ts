export type TransactionStatus = {
  status: string;
  buyOrder: string;
  sessionId: string;
  amount: number;
  authorizationCode: string;
  cardNumber: string;
  paymentTypeCode: string;
  responseCode: number;
  installmentsNumber: number;
  transactionDate: string;
  accountingDate: string;
};

type RawStatus = {
  status?: string;
  buy_order?: string;
  session_id?: string;
  amount?: number;
  authorization_code?: string;
  card_detail?: { card_number?: string };
  payment_type_code?: string;
  response_code?: number;
  installments_number?: number;
  transaction_date?: string;
  accounting_date?: string;
};

/** Normalizes the Webpay answer into the fields the editor shows. */
export function parseStatus(raw: unknown): TransactionStatus {
  const data = (raw ?? {}) as RawStatus;
  return {
    status: data.status ?? "",
    buyOrder: data.buy_order ?? "",
    sessionId: data.session_id ?? "",
    amount: data.amount ?? 0,
    authorizationCode: data.authorization_code ?? "",
    cardNumber: data.card_detail?.card_number ?? "",
    paymentTypeCode: data.payment_type_code ?? "",
    responseCode: data.response_code ?? -1,
    installmentsNumber: data.installments_number ?? 0,
    transactionDate: data.transaction_date ?? "",
    accountingDate: data.accounting_date ?? "",
  };
}
