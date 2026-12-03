// src/types/index.ts

export interface Address {
  name: string;
  phone?: string;
  street: string;
  area: string;
  block?: string;
  avenue?: string;
  building?: string;
  floor?: string;
  apartment?: string;
  city: string;
  governorate: string;
  country: string;
  instructions?: string;
  isDefault?: boolean;
}

export interface ShippingAddress {
  id?: string;
  label?: string;
  name?: string;          // legacy single-name field
  firstName?: string;     // Kuwait checkout style
  lastName?: string;
  phone?: string;
  email?: string;
  address1?: string;      // Kuwait: "Block X, Street Y, Building Z"
  street?: string;        // legacy
  area?: string;          // legacy
  block?: string;
  avenue?: string;
  building?: string;
  floor?: string;
  apartment?: string;
  city: string;
  governorate?: string;
  country: string;
  instructions?: string;
  isDefault?: boolean;
}

export interface Category {
  id: string;
  name: string;
  nameAr?: string;          // Arabic name (optional; falls back to English)
  descriptionAr?: string;
  slug: string;
  description?: string;
  image?: string;
  icon?: string;
  parentId?: string;
  parentName?: string;
  isActive: boolean;
  showOnHome: boolean;     // show in homepage category grid
  showOnNav: boolean;      // show in header navigation bar
  sortOrder: number;
  metaTitle?: string;
  metaDesc?: string;
  metaTitleAr?: string;
  metaDescAr?: string;
  tags?: string[];
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Brand {
  id: string;
  name: string;
  nameAr?: string;
  slug: string;
  description?: string;
  descriptionAr?: string;
  image?: string;           // logo
  imageAlt?: string;
  imageAltAr?: string;
  website?: string;
  isActive: boolean;
  showOnHome: boolean;
  sortOrder: number;
  metaTitle?: string;
  metaDesc?: string;
  metaTitleAr?: string;
  metaDescAr?: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

/** An extra way to sell a product (box of 12, carton...). `factor` = base units per unit; `price` is per unit. */
export interface ProductUnit {
  id: string;
  name: string;
  nameAr?: string;
  factor: number;
  price: number;
}

export interface ProductVariant {
  id: string;
  name: string;
  nameAr?: string;
  value: string;
  valueAr?: string;
  price?: number;
  stock: number;
  sku?: string;
}

export interface Product {
  id: string;
  name: string;
  nameAr?: string;
  descriptionAr?: string;
  shortDescriptionAr?: string;
  categoryNameAr?: string;
  slug: string;
  description: string;
  shortDescription?: string;
  sku: string;
  barcode?: string;
  price: number;
  comparePrice?: number;
  costPrice?: number;
  stock: number;
  lowStockAlert?: number;
  weight?: number;
  categoryId: string;
  categoryName: string;
  brand?: string;
  images: string[];
  tags?: string[];
  variants?: ProductVariant[];
  isFeatured: boolean;
  isNewArrival: boolean;
  isOnSale: boolean;
  isActive: boolean;
  isReturnable: boolean;
  returnDays?: number;
  freeShipping?: boolean;
  metaTitle?: string;
  metaDesc?: string;
  metaTitleAr?: string;
  metaDescAr?: string;
  avgRating: number;
  totalReviews: number;
  totalSold: number;
  aiTags?: string[];
  unit?: string;
  unitQty?: number;
  uomId?: string;
  uomName?: string;
  uomAbbr?: string;
  uomNameAr?: string;
  uomAbbrAr?: string;
  units?: ProductUnit[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  productNameAr?: string;
  variantNameAr?: string;
  productSku: string;
  variantId?: string;
  variantName?: string;
  price: number;
  quantity: number;
  total: number;
  image?: string;
  isReturnable?: boolean;
  freeShipping?: boolean;
  categoryId?: string;
  categoryName?: string;
  bundleItems?: Array<{ productId: string; quantity: number }>;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  couponCode?: string;
  couponId?: string;
  shippingCost: number;
  tax: number;
  total: number;
  currency: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentReference?: string;
  stripePaymentId?: string;
  shippingAddress: ShippingAddress;
  shippingMethod?: string;
  trackingNumber?: string;
  shippingCarrier?: string;
  notes?: string;
  adminNotes?: string;
  statusHistory?: Array<{ status: string; note: string; createdAt: string }>;
  deliveredAt?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  role: 'customer' | 'admin' | 'staff' | 'superadmin';
  addresses?: Address[];
  totalOrders?: number;
  totalSpent?: number;
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id?: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  isApproved: boolean;
  images?: string[];
  createdAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percentage' | 'fixed' | 'free_shipping' | 'buy_x_get_y';
  value: number;
  minOrderAmount: number;
  startsAt?: string | null;
  productIds?: string[];
  categoryIds?: string[];
  segment?: 'all' | 'new' | 'returning' | 'vip' | 'inactive';
  /** show the code in the matching customers' account page */
  showInAccount?: boolean;
  buyQty?: number;
  getQty?: number;
  maxDiscount?: number;
  usageLimit?: number;
  /** max uses per customer; 1 = once per customer; empty/0 = unlimited */
  perUserLimit?: number | null;
  usedCount: number;
  isActive: boolean;
  expiresAt?: string;
  description?: string;
  createdAt: string;
}

export interface Banner {
  id: string;
  title: string;
  titleAr?: string;
  subtitleAr?: string;
  subtitle?: string;
  image: string;
  mobileImage?: string;
  imageAlt?: string; imageAltAr?: string;
  /** 'background' = picture fills the banner; 'side' = small picture beside the text on a coloured background */
  imageMode?: 'background' | 'side';
  link?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface Offer {
  id: string;
  title: string;
  titleAr?: string;
  descriptionAr?: string;
  description?: string;
  image?: string;
  link?: string;
  isActive: boolean;
  startDate: string;
  endDate: string;
  createdAt: string;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  userName: string;
  userEmail: string;
  items?: OrderItem[];
  reason: string;
  description?: string;
  images?: string[];
  adminImages?: string[];
  status: string;
  refundAmount?: number;
  adminNote?: string;
  isRefundable?: boolean;
  autoApproved?: boolean;
  photoVerified?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductFilters {
  categoryId?: string;
  categorySlug?: string;
  minPrice?: number;
  maxPrice?: number;
  brand?: string;
  inStock?: boolean;
  stockStatus?: 'in' | 'out' | 'low';
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isOnSale?: boolean;
  search?: string;
  sortBy?: 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'name_desc' | 'popular' | 'rating';
  page?: number;
  pageSize?: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface DashboardStats {
  computedAt?: string;   // when the stored figures were built
  totalRevenue: number;
  totalOrders: number;
  totalProducts: number;
  totalCustomers: number;
  revenueChange: number;
  ordersChange: number;
  recentOrders: Order[];
  topProducts: Array<{ id: string; name: string; revenue: number; units: number; image?: string }>;
  categoryPerformance?: Array<{ name: string; revenue: number; units: number }>;
  deadStock?: Array<{ id: string; name: string; stock: number; price?: number; image?: string }>;
  topCustomers?: Array<{ id: string; name: string; email?: string; totalSpent: number; orderCount: number }>;
  warnings?: string[];
  avgOrderValue?: number;
  ordersByStatus: Record<string, number>;
  revenueByDay: Array<{ date: string; revenue: number; orders: number; placed?: number }>;
  /** Money actually earned: delivered, return window over, not returned/cancelled/refunded. */
  recognized?: { today: number; last7: number; last30: number; thisMonth: number; lastMonth: number; orders30: number; shipping30: number; discount30: number };
  /** Money not yet earned: still on its way, or delivered but inside the return window / being returned. */
  pendingRevenue?: { inProgress: number; inProgressCount: number; held: number; heldCount: number };
  refunds?: { last30: number; count30: number };
  /** Gross value of orders placed (before any return/cancel). */
  placed?: { last30: number; orders30: number };
}

export interface Notification {
  id?: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

// Kuwait governorates — used in checkout and shipping admin
export const KUWAIT_GOVERNORATES = [
  'Al Asimah (Capital)',
  'Hawalli',
  'Farwaniya',
  'Ahmadi',
  'Jahra',
  'Mubarak Al-Kabeer',
] as const;

export type KuwaitGovernorate = typeof KUWAIT_GOVERNORATES[number];

export type ReturnStatus = 'pending' | 'photo_submitted' | 'approved' | 'rejected' | 'picked_up' | 'returned' | 'completed' | 'refunded';

// Cart item — used by checkout and cart store
export interface CartItem {
  id: string;
  productId: string;
  name: string;
  slug: string;
  price: number;
  image: string;
  quantity: number;
  sku?: string;
  variantId?: string;
  variantName?: string;
  stock: number;
  isReturnable?: boolean;
  freeShipping?: boolean;
  categoryId?: string;
}

// Product recommendation with reason
export interface ProductRecommendation extends Product {
  reason?: string;
  score?: number;
}

// Flash deal type
export interface FlashDeal {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  productImage: string;
  originalPrice: number;
  dealPrice: number;
  discount: number;
  stock: number;
  soldCount: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
}

// UOM type
export interface UOM {
  id: string;
  name: string;
  nameAr?: string;
  abbreviationAr?: string;
  abbreviation: string;
  isActive: boolean;
  createdAt: string;
}

// Shipping zone type
export interface ShippingZone {
  id: string;
  name: string;
  nameAr?: string;
  governorates: string[];
  baseRate: number;
  freeShippingThreshold?: number;
  estimatedDays: string;
  isActive: boolean;
  createdAt: string;
}
