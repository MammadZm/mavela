export type Role = "admin" | "customer";

export interface User {
  id: string;
  full_name: string;
  email: string | null;
  phone_number: string | null;
  address: string | null;
  province?: string | null;
  city?: string | null;
  postal_code?: string | null;
  phone_verified_at?: string | null;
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
  stock_quantity?: number;
  low_stock_threshold?: number;
  is_active: boolean;
  category_id: string | null;
  discount_percent: number | null;
  discount_price: number | null;
  final_price: number;
  is_out_of_stock: boolean;
  is_low_stock?: boolean;
  variant_count?: number;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}


export interface ProductVariant {
  id: string;
  product_id: string;
  name: string | null;
  color_code: string | null;
  color_number: string | null;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  stock_quantity?: number;
  reserved_quantity?: number;
  low_stock_threshold?: number;
  available_quantity?: number;
  is_out_of_stock: boolean;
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
  variant_id?: string | null;
  variant_name_snapshot?: string | null;
  variant_color_code_snapshot?: string | null;
  variant_color_number_snapshot?: string | null;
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
  user_id: string;
  title: string;
  message: string | null;
  notif_type: NotificationType;
  category_id: string | null;
  category_name: string | null;
  group_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationCategory {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface EmailSendResult {
  sent_count: number;
  total: number;
}
