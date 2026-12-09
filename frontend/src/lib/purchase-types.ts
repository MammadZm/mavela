export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PurchaseInvoiceItem {
  id: string;
  product_id: string;
  variant_id: string | null;
  variant_name_snapshot: string | null;
  variant_color_code_snapshot: string | null;
  variant_color_number_snapshot: string | null;
  quantity: number;
  unit_cost: string | number;
  discount_amount: string | number;
  line_total: string | number;
}

export interface PurchasePayment {
  id: string;
  amount: string | number;
  payment_date: string;
  method: string;
  reference: string | null;
  notes: string | null;
  created_at: string;
}

export interface PurchaseInvoice {
  id: string;
  supplier_id: string;
  invoice_number: string | null;
  invoice_date: string;
  status: "draft" | "received" | "cancelled";
  subtotal: string | number;
  discount_amount: string | number;
  extra_cost: string | number;
  total_amount: string | number;
  notes: string | null;
  received_at: string | null;
  created_at: string;
  updated_at: string;
  items: PurchaseInvoiceItem[];
  payments: PurchasePayment[];
}

export interface PurchaseReport {
  filters: {
    supplier_id: string | null;
    start_date: string | null;
    end_date: string | null;
    status: string | null;
  };
  summary: {
    invoice_count: number;
    purchase_total: string;
    paid_total: string;
    remaining_total: string;
  };
  suppliers: {
    supplier_id: string;
    supplier_name: string;
    purchase_total: string;
    paid_total: string;
    remaining_total: string;
  }[];
  invoices: {
    id: string;
    invoice_number: string | null;
    invoice_date: string;
    supplier_id: string;
    supplier_name: string;
    supplier_phone: string | null;
    supplier_email: string | null;
    supplier_address: string | null;
    status: string;
    subtotal: string;
    discount_amount: string;
    extra_cost: string;
    total_amount: string;
    paid_amount: string;
    remaining_amount: string;
    notes: string | null;
    items: {
      product_id: string;
      product_title: string;
      variant_id: string | null;
      variant_name_snapshot: string | null;
      variant_color_code_snapshot: string | null;
      variant_color_number_snapshot: string | null;
      quantity: number;
      unit_cost: string;
      discount_amount: string;
      line_total: string;
    }[];
    payments: {
      amount: string;
      payment_date: string;
      method: string;
      reference: string | null;
      notes: string | null;
    }[];
  }[];
}
