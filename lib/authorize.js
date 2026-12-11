const endpoint = () =>
  process.env.AUTHORIZE_NET_ENV === "sandbox"
    ? "https://apitest.authorize.net/xml/v1/request.api"
    : "https://api.authorize.net/xml/v1/request.api";
const auth = () => ({
  name: process.env.AUTHORIZE_NET_API_LOGIN_ID,
  transactionKey: process.env.AUTHORIZE_NET_TRANSACTION_KEY,
});
async function request(payload) {
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = JSON.parse((await response.text()).replace(/^\uFEFF/, ""));
  if (!response.ok || data.messages?.resultCode !== "Ok")
    throw Error(
      data.messages?.message?.[0]?.text || `Gateway HTTP ${response.status}`,
    );
  return data;
}
function result(data) {
  const tx = data.transactionResponse;
  if (!tx || tx.responseCode !== "1")
    throw Error(
      tx?.errors?.[0]?.errorText ||
        tx?.messages?.[0]?.description ||
        data.messages?.message?.[0]?.text ||
        "Payment declined",
    );
  const profile = data.profileResponse;
  const ids = profile?.customerPaymentProfileIdList?.numericString;
  return {
    transactionId: String(tx.transId),
    authCode: String(tx.authCode || ""),
    customerProfileId: String(profile?.customerProfileId || ""),
    paymentProfileId: String(Array.isArray(ids) ? ids[0] : ids || ""),
  };
}
async function profileFromTransaction(transactionId) {
  const data = await request({
    createCustomerProfileFromTransactionRequest: {
      merchantAuthentication: auth(),
      transId: String(transactionId),
    },
  });
  const ids = data.customerPaymentProfileIdList;
  return {
    customerProfileId: String(data.customerProfileId || ""),
    paymentProfileId: String(
      Array.isArray(ids)
        ? ids[0]
        : ids?.numericString?.[0] || ids?.numericString || "",
    ),
  };
}
async function chargeOpaque({ product, opaqueData, customer, invoice }) {
  const data = await request({
    createTransactionRequest: {
      merchantAuthentication: auth(),
      refId: String(invoice).slice(-20),
      transactionRequest: {
        transactionType: "authCaptureTransaction",
        amount: product.amount.toFixed(2),
        currencyCode: "USD",
        payment: {
          opaqueData: {
            dataDescriptor: opaqueData.dataDescriptor,
            dataValue: opaqueData.dataValue,
          },
        },
        profile: { createProfile: true },
        order: {
          invoiceNumber: String(invoice).slice(0, 20),
          description: product.name.slice(0, 255),
        },
        customer: { email: customer.email },
        billTo: {
          firstName: customer.firstName,
          lastName: customer.lastName,
          address: customer.address,
          city: customer.city,
          state: customer.state,
          zip: customer.zip,
          country: "US",
        },
      },
    },
  });
  const payment = result(data);
  if (!payment.customerProfileId || !payment.paymentProfileId)
    Object.assign(payment, await profileFromTransaction(payment.transactionId));
  return payment;
}
async function chargeProfile({
  product,
  customerProfileId,
  paymentProfileId,
  invoice,
}) {
  const data = await request({
    createTransactionRequest: {
      merchantAuthentication: auth(),
      refId: String(invoice).slice(-20),
      transactionRequest: {
        transactionType: "authCaptureTransaction",
        amount: product.amount.toFixed(2),
        currencyCode: "USD",
        profile: {
          customerProfileId: String(customerProfileId),
          paymentProfile: { paymentProfileId: String(paymentProfileId) },
        },
        order: {
          invoiceNumber: String(invoice).slice(0, 20),
          description: product.name.slice(0, 255),
        },
      },
    },
  });
  return result(data);
}
async function refundTransaction(transactionId, amount) {
  const detail = await request({
    getTransactionDetailsRequest: {
      merchantAuthentication: auth(),
      transId: String(transactionId),
    },
  });
  const transaction = detail.transaction || {};
  if (transaction.transactionStatus === "capturedPendingSettlement") {
    if (Number(amount) !== Number(transaction.authAmount))
      throw Error("Pending transactions can only be voided in full.");
    const data = await request({
      createTransactionRequest: {
        merchantAuthentication: auth(),
        transactionRequest: {
          transactionType: "voidTransaction",
          refTransId: String(transactionId),
        },
      },
    });
    return { ...result(data), action: "void" };
  }
  const card = transaction.payment?.creditCard;
  if (!card?.cardNumber) throw Error("Original card details are unavailable.");
  const data = await request({
    createTransactionRequest: {
      merchantAuthentication: auth(),
      transactionRequest: {
        transactionType: "refundTransaction",
        amount: Number(amount).toFixed(2),
        payment: {
          creditCard: {
            cardNumber: String(card.cardNumber).slice(-4),
            expirationDate: "XXXX",
          },
        },
        refTransId: String(transactionId),
      },
    },
  });
  return { ...result(data), action: "refund" };
}
module.exports = { chargeOpaque, chargeProfile, refundTransaction };
