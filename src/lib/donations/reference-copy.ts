export type ChurchReceivingMethodId = "upi_qr" | "upi_id" | "bank_transfer";

export type DonationReferenceCopy = {
  label: string;
  placeholder: string;
  instructions: string;
};

export function publicReceivingMethodLabel(
  method: ChurchReceivingMethodId
): string {
  if (method === "upi_qr") return "UPI QR Code";
  if (method === "bank_transfer") return "Bank Transfer";
  return "UPI ID";
}

export function donationReferenceCopy(
  method: ChurchReceivingMethodId | ""
): DonationReferenceCopy {
  if (method === "bank_transfer") {
    return {
      label: "Bank Transaction Reference / UTR",
      placeholder: "Enter bank UTR or transaction reference",
      instructions:
        "Transfer the amount to the church account, then return here and submit the bank reference. Selecting bank transfer does not complete the payment.",
    };
  }
  if (method === "upi_qr") {
    return {
      label: "UPI Transaction ID / UTR",
      placeholder: "Enter UPI transaction ID or UTR",
      instructions:
        "Scan the church QR code in your UPI app and pay. Then return here and submit the UPI transaction ID. Selecting the QR code does not complete the payment.",
    };
  }
  if (method === "upi_id") {
    return {
      label: "UPI Transaction ID / UTR",
      placeholder: "Enter UPI transaction ID or UTR",
      instructions:
        "Pay the church UPI ID from your UPI app, then return here and submit the UPI transaction ID. Selecting this method does not complete the payment.",
    };
  }
  return {
    label: "Payment reference",
    placeholder: "UPI or bank reference",
    instructions:
      "Pay the church first, then submit the payment reference. FaithSouls does not receive this donation.",
  };
}
