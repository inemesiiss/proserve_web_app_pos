import {
  BookText,
  Users,
  ClipboardList,
  DollarSign,
} from "lucide-react";

export const reportNavs = [
  {
    label: "Analytic Dashboard",
    path: "/bm/dashboard-sales",

    icon: <BookText className="w-6 h-6" />,
  },
  {
    label: "Sales Report",
    path: "/bm/reports/sales",
    icon: <BookText className="w-6 h-6" />,
  },
  {
    label: "Sales & Transactions",
    path: "/bm/reports/transaction",
    icon: <DollarSign className="w-6 h-6" />,
  },
  // Inventory has no stock data in the API yet, and Discount & Promotions
  // no page behind it. Add them here once they show real data.
  {
    label: "Product Report",
    path: "/bm/reports/product",
    icon: <ClipboardList className="w-6 h-6" />,
  },
  {
    label: "Attendance",
    path: "/bm/reports/attendance",
    icon: <Users className="w-6 h-6" />,
  },
];
