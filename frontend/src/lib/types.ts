export type Role = "admin" | "customer";

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  address: string | null;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  created_at: string;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  price: number;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  category_id: string | null;
  discount_percent: number | null;
  discount_price: number | null;
  final_price: number;
  is_out_of_stock: boolean;
  is_low_stock: boolean;
  created_at: string;
  updated_at: string;
}

export interface DiscountCode {
  id: string;
  code: string;
  discount_type: "percent" | "fixed";
  percent_off: number | null;
  amount_off: number | null;
  min_purchase_amount: number;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

export type PurchaseStatus = "draft" | "ordered" | "received" | "cancelled";

export interface PurchaseItem {
  id: string;
  product_id: string;
  requested_quantity: number;
  supplier_name: string | null;
  supplier_contact: string | null;
  note: string | null;
  status: PurchaseStatus;
  created_at: string;
  updated_at: string;
}

export interface CardDestination {
  id: string;
  card_number: string;
  owner_name: string;
  bank_name: string | null;
  is_active: boolean;
}

export interface GatewaySettings {
  gateway_name: string;
  merchant_id: string | null;
  callback_url: string | null;
  is_sandbox: boolean;
  is_active: boolean;
}

export interface SalesRow {
  period: string;
  orders_count: number;
  total_sales: number;
}

export type ReportPeriod = "daily" | "monthly" | "yearly";

export type PaymentStatus = "pending_review" | "approved" | "rejected";

export interface CardPayment {
  id: string;
  order_id: string;
  amount: number;
  tracking_code: string | null;
  receipt_image_url: string | null;
  status: PaymentStatus;
  created_at: string;
}

export type NotificationType = "order_update" | "payment_update" | "system";

export interface AppNotification {
  id: string;
  title: string;
  message: string | null;
  notif_type: NotificationType;
  is_read: boolean;
  created_at: string;
}

export interface EmailSendResult {
  sent_count: number;
  total: number;
}
