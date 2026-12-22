import type { Role } from '@/auth/roles';
import type { AccountReview } from '@/auth/account-review';
export type Id = string | number;
export interface User {
  userId: Id;
  id?: Id;
  user_id?: Id;
  role: Role;
  token: string;
  firstName?: string;
  secondName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  country?: string;
  address?: string;
  accountStatus?: string;
  status?: string;
  priceListId?: Id;
  dollarBalance?: number | null;
  balanceUpdatedAt?: number;
  balanceStale?: boolean;
  withdrawnAmount?: number | null;
  withdrawnUpdatedAt?: number;
  withdrawnStale?: boolean;
  [key: string]: unknown;
}
export interface Product {
  id: Id;
  productCode: Id;
  name: string;
  title: string;
  price: number;
  image?: string;
  imageUrl?: string;
  category: string;
  stock: number;
  merchantSellPrice?: number;
  effectiveExpectedSellPrice?: number;
  expectedSellPrice?: number | null;
  videoUrl?: string;
  updatedAt?: string;
  categoryProvided?: boolean;
  stockKnown?: boolean;
  description?: string;
  [key: string]: unknown;
}
export interface Order {
  deliveryMode?: string | null;
  oliveryStatus?: string | null;
  deliveryStatus?: string | null;
  orderType?: string | null;
  userId?: Id | null;
  /** Set when a MerchantEmployee created the order (userId is then the owner merchant). */
  createdByMerchantEmployeeId?: Id | null;
  createdByMerchantEmployeeName?: string | null;
  /** Persisted routing ("Internal", "Olivery", "AlBasha"…); wins over the area's own type. */
  deliveryType?: string | null;
  /** External shipping company: Zuhal ("olivery") or Al Basha. Null for internal/unknown. */
  deliveryCarrier?: 'olivery' | 'albasha' | null;
  alBashaStatus?: string | null;
  alBashaReference?: string | null;
  /** Why Zuhal put the shipment on hold. */
  oliveryRejectReason?: string | null;
  /** Order note entered at creation (mobile or dashboard). */
  note?: string | null;
  orderId: Id;
  customerName: string;
  status: string;
  createdAt?: string;
  customerMobile?: string;
  secondCustomerPhone?: string | null;
  customerArea?: string;
  customerAddress?: string;
  orderTotalUSD: number;
  deliveryFee?: number;
  totalMerchantProfitUSD?: number;
  items: Record<string, unknown>[];
  [key: string]: unknown;
}
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
}
export interface PageParams {
  page?: number;
  pageSize?: number;
}
export interface ApiError {
  status: number | string;
  message: string;
  accountReview?: AccountReview;
}
export interface DeliveryArea {
  deliveryAreaId: Id;
  city: string;
  fee: number | null;
  isInternalDelivery?: boolean;
  oliveryAreaId?: number | null;
  oliveryAreaName?: string | null;
}
export interface OrderInput {
  customerName: string;
  customerMobile: string;
  secondCustomerPhone?: string;
  customerArea: string;
  customerAddress: string;
  /** Order note. On PUT it is always sent; an empty string clears it. */
  note?: string;
  items: { productCode: number; quantity: number; actualSellPriceUSD: number; color: string }[];
}
export interface StatusInput {
  orderId: Id;
  status: string;
  notes?: string;
  expectedStatus?: string;
  expectedReturnSettlement?: string;
}
export interface OrderIssue {
  orderId: Id | null;
  assignedToEmployeeId: Id | null;
  assignedToEmployeeName: string | null;
  canResolve: boolean | null;
  orderIssueId: Id | null;
  note: string;
  createdAt: string | null;
  createdById: Id | null;
  createdByName: string | null;
  createdByRole: string | null;
  createdByActorType: string | null;
  status: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
}
