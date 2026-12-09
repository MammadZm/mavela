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
  weight_grams?: number | null;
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


export interface CartItem {
  id: string;
  product_id: string;
  variant_id: string | null;
  variant_name_snapshot: string | null;
  variant_color_code_snapshot: string | null;
  variant_color_number_snapshot: string | null;
  quantity: number;
  unit_price: number;
  product_title: string;
  product_image_url: string | null;
}

export interface Cart {
  id: string;
  status: string;
  items: CartItem[];
  total_amount: number;
  discount_amount: number;
}


/* ---------- Checkout / سفارش ---------- */

export interface ShippingCity {
  city_id: number;
  city_name: string;
  province_name: string;
  full_name: string;
}

export interface ShippingOption {
  id: string;
  courier_code: string;
  service_type: string;
  name: string;
  price: number;
  eta: string | null;
  is_fallback: boolean;
}

export interface ShippingQuote {
  options: ShippingOption[];
  package: Record<string, unknown>;
}

export interface CheckoutPayload {
  recipient_name: string;
  recipient_phone: string;
  province: string;
  city: string;
  city_id: number;
  address: string;
  postal_code: string;
  shipping_option_id: string;
  save_to_profile: boolean;
}

export type OrderStatus =
  | "pending"
  | "awaiting_payment"
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface PlacedOrder {
  id: string;
  status: OrderStatus;
  total_amount: number;
  discount_amount: number;
  shipping_cost: number;
  payable_amount: number;
  receipt_deadline_at: string | null;
  created_at: string;
}

export interface OrderDestinationCard {
  card_number: string;
  owner_name: string;
  bank_name: string | null;
}

export interface OrderPaymentInfo {
  status: PaymentStatus;
  amount: number;
  tracking_code: string | null;
  created_at: string;
}

export interface OrderDetail {
  id: string;
  status: OrderStatus;
  created_at: string;
  items: CartItem[];
  total_amount: number;
  discount_amount: number;
  shipping_cost: number;
  payable_amount: number;
  recipient_name: string | null;
  recipient_phone: string | null;
  shipping_province: string | null;
  shipping_city: string | null;
  shipping_address: string | null;
  shipping_postal_code: string | null;
  shipping_service_name: string | null;
  shipping_eta: string | null;
  receipt_deadline_at: string | null;
  receipt_submitted_at: string | null;
  tracking_code: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  receipt_window_seconds: number;
  server_time: string;
  payment: OrderPaymentInfo | null;
  destination: OrderDestinationCard | null;
}

export interface OrderSummary {
  id: string;
  status: OrderStatus;
  created_at: string;
  payable_amount: number;
  receipt_deadline_at: string | null;
  receipt_submitted_at: string | null;
  items_count: number;
}


/* ---------- مدیریت سفارش‌ها (ادمین) ---------- */

export interface AdminOrderRow {
  id: string;
  status: OrderStatus;
  created_at: string;
  customer_name: string | null;
  customer_phone: string | null;
  recipient_name: string | null;
  shipping_city: string | null;
  payable_amount: number;
  items_count: number;
  tracking_code: string | null;
  receipt_pending: boolean;
}

export interface AdminOrderList {
  items: AdminOrderRow[];
  total: number;
  page: number;
  page_size: number;
  status_counts: Record<string, number>;
}

export interface AdminOrderPayment {
  id: string;
  status: PaymentStatus;
  amount: number;
  tracking_code: string | null;
  source_card_last4: string | null;
  destination_card_number: string | null;
  receipt_image_url: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AdminOrderEvent {
  action: string;
  actor_role: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  created_at: string;
}

export interface AdminOrderDetail {
  id: string;
  status: OrderStatus;
  created_at: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  items: {
    id: string;
    product_id: string;
    product_title: string | null;
    variant_name_snapshot: string | null;
    quantity: number;
    unit_price: number;
  }[];
  total_amount: number;
  discount_amount: number;
  discount_code: string | null;
  shipping_cost: number;
  payable_amount: number;
  recipient_name: string | null;
  recipient_phone: string | null;
  shipping_province: string | null;
  shipping_city: string | null;
  shipping_address: string | null;
  shipping_postal_code: string | null;
  shipping_courier_code: string | null;
  shipping_service_name: string | null;
  shipping_eta: string | null;
  shipping_collection_type: string | null;
  shipping_package: Record<string, unknown> | null;
  tracking_code: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  admin_note: string | null;
  inventory_status: string;
  payments: AdminOrderPayment[];
  events: AdminOrderEvent[];
  allowed_transitions: OrderStatus[];
}

export interface SiteContact {
  contact_email: string | null;
  instagram: string | null;
  telegram: string | null;
}


export interface SiteContactPhone {
  id: string;
  label: string;
  phone_number: string;
  sort_order: number;
}
