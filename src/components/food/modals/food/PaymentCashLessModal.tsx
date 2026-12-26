import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/function/reusables/reuseables";
import type { PaymentMethod } from "@/store/api/Transaction";

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  gcash: "GCash",
  maya: "Maya",
};

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  method: PaymentMethod;
  total: number;
  saving: boolean;
  /** Called once the cashier has checked that the money arrived */
  onPaid: (reference: string) => void;
}

export default function PaymentModal({
  isOpen,
  onClose,
  method,
  total,
  saving,
  onPaid,
}: PaymentModalProps) {
  const [reference, setReference] = useState("");
  const label = PAYMENT_LABELS[method];

  useEffect(() => {
    if (isOpen) setReference("");
  }, [isOpen]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>{label} payment</DialogTitle>
        <p className="text-3xl font-bold text-green-600">
          {formatCurrency(total)}
        </p>
        <DialogDescription>
          Ask the customer to pay this amount to your store's {label} account.
          Check that the money arrived in your account before you confirm.
        </DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving) onPaid(reference.trim());
          }}
          className="space-y-4"
        >
          <label className="block text-sm font-medium">
            {label} reference number (optional)
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={64}
              autoComplete="off"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-base"
            />
          </label>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="flex-1 bg-green-600 text-white hover:bg-green-700"
            >
              {saving ? "Saving..." : "Payment received"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
