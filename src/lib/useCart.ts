import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_DELIVERY_FEE_IQD,
  makeCartKey,
  normalizeOrderSource,
  type CartItem,
  type CustomerInfo,
  type OrderRecord,
  type OrderSource,
  type PaymentMethod,
} from '../shared/orderTypes.ts';

const LEGACY_STORAGE_KEY = 'makhzani_smart_cart_v1';
export const CART_MESSAGE_DRAFT_KEY = 'makhzani_cart_message_draft_v1';

function getStorageKey(userId?: number | null): string {
  return userId ? `makhzani_smart_cart_u_${userId}_v2` : LEGACY_STORAGE_KEY;
}

export function getCartMessageDraftKey(userId?: number | null): string {
  return userId ? `makhzani_cart_message_draft_u_${userId}_v2` : CART_MESSAGE_DRAFT_KEY;
}

interface PersistedCartState {
  items: CartItem[];
  deliveryFee: number;
  discount: number;
  paymentMethod: PaymentMethod;
  customer: CustomerInfo;
  orderSource: OrderSource;
  orderSourceOther: string;
  clientRequestId: string;
}

const EMPTY_CUSTOMER: CustomerInfo = {
  name: '',
  phone: '',
  phone2: '',
  governorate: '',
  area: '',
  address: '',
  notes: '',
};

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyCartState(): PersistedCartState {
  return {
    items: [],
    deliveryFee: DEFAULT_DELIVERY_FEE_IQD,
    discount: 0,
    paymentMethod: 'cod',
    customer: { ...EMPTY_CUSTOMER },
    orderSource: 'direct',
    orderSourceOther: '',
    clientRequestId: createRequestId(),
  };
}

function normalizePaymentMethod(v: unknown): PaymentMethod {
  if (v === 'zaincash' || v === 'card' || v === 'transfer') return v;
  return 'cod';
}

function loadCartForUser(userId?: number | null): PersistedCartState {
  if (typeof window === 'undefined') return emptyCartState();
  try {
    const key = getStorageKey(userId);
    let raw = window.localStorage.getItem(key);
    // One-time seamless migration from legacy global key if per-user key is empty
    if (!raw && userId) {
      const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        raw = legacyRaw;
        window.localStorage.setItem(key, legacyRaw);
      }
    }
    if (!raw) return emptyCartState();

    const parsed = JSON.parse(raw) as Partial<PersistedCartState>;
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter(
          (it): it is CartItem =>
            Boolean(it) &&
            typeof it.productId === 'string' &&
            typeof it.productName === 'string' &&
            typeof it.quantity === 'number' &&
            it.quantity > 0
        )
      : [];
    const fee =
      typeof parsed.deliveryFee === 'number' && Number.isFinite(parsed.deliveryFee) && parsed.deliveryFee >= 0
        ? Math.round(parsed.deliveryFee)
        : DEFAULT_DELIVERY_FEE_IQD;
    const discount =
      typeof parsed.discount === 'number' && Number.isFinite(parsed.discount) && parsed.discount >= 0
        ? Math.round(parsed.discount)
        : 0;
    const customer: CustomerInfo = {
      name: typeof parsed.customer?.name === 'string' ? parsed.customer.name : '',
      phone: typeof parsed.customer?.phone === 'string' ? parsed.customer.phone : '',
      phone2: typeof parsed.customer?.phone2 === 'string' ? parsed.customer.phone2 : '',
      governorate: typeof parsed.customer?.governorate === 'string' ? parsed.customer.governorate : '',
      area: typeof parsed.customer?.area === 'string' ? parsed.customer.area : '',
      address: typeof parsed.customer?.address === 'string' ? parsed.customer.address : '',
      notes: typeof parsed.customer?.notes === 'string' ? parsed.customer.notes : '',
    };
    const orderSource = normalizeOrderSource(parsed.orderSource);
    const orderSourceOther =
      typeof parsed.orderSourceOther === 'string' ? parsed.orderSourceOther : '';
    const reqId =
      typeof parsed.clientRequestId === 'string' && parsed.clientRequestId.length >= 8
        ? parsed.clientRequestId
        : createRequestId();
    return {
      items,
      deliveryFee: fee,
      discount,
      paymentMethod: normalizePaymentMethod(parsed.paymentMethod),
      customer,
      orderSource,
      orderSourceOther,
      clientRequestId: reqId,
    };
  } catch {
    return emptyCartState();
  }
}

function writeCartToStorage(userId: number | null | undefined, snapshot: PersistedCartState) {
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(snapshot));
  } catch {
    // ignore storage quota failures
  }
}

export function clearCartMessageDraftStorage(userId?: number | null) {
  try {
    window.localStorage.removeItem(getCartMessageDraftKey(userId));
    window.localStorage.removeItem(CART_MESSAGE_DRAFT_KEY);
  } catch {
    // ignore storage errors
  }
}

export function useCart(userId?: number | null) {
  const [state, setState] = useState<PersistedCartState>(() => loadCartForUser(userId));
  const [lastConfirmedOrder, setLastConfirmedOrder] = useState<OrderRecord | null>(null);
  const [customerSyncVersion, setCustomerSyncVersion] = useState(0);
  const [draftResetVersion, setDraftResetVersion] = useState(0);

  const userIdRef = useRef<number | null | undefined>(userId);
  const stateRef = useRef(state);
  stateRef.current = state;
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);

  // Switch active cart seamlessly when logged-in employee changes
  useEffect(() => {
    if (userIdRef.current !== userId) {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        writeCartToStorage(userIdRef.current, stateRef.current);
      }
      userIdRef.current = userId;
      const loaded = loadCartForUser(userId);
      stateRef.current = loaded;
      setState(loaded);
      setCustomerSyncVersion((v) => v + 1);
    }
  }, [userId]);

  const flushStorage = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (dirtyRef.current) {
      dirtyRef.current = false;
      writeCartToStorage(userIdRef.current, stateRef.current);
    }
  }, []);

  const scheduleStorageSave = useCallback((immediate = false) => {
    dirtyRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (immediate) {
      dirtyRef.current = false;
      writeCartToStorage(userIdRef.current, stateRef.current);
      return;
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      if (dirtyRef.current) {
        dirtyRef.current = false;
        writeCartToStorage(userIdRef.current, stateRef.current);
      }
    }, 250);
  }, []);

  const isFirstMountRef = useRef(true);
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    scheduleStorageSave(false);
  }, [state, scheduleStorageSave]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushStorage();
    };
    window.addEventListener('beforeunload', flushStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
      flushStorage();
    };
  }, [flushStorage]);

  const addItem = useCallback(
    (payload: {
      productId: string;
      nodeId: string | null;
      productName: string;
      productCode: string;
      branchPath: string;
      unitPrice: number;
      quantity?: number;
      imageId: string | null;
      maxAvailable?: number;
    }): { ok: boolean; reason?: string; newQty?: number } => {
      const addQty = Math.max(1, Math.floor(payload.quantity ?? 1));
      const key = makeCartKey(payload.productId, payload.nodeId);
      const currentExisting = stateRef.current.items.find((it) => it.key === key);
      const currentQty = currentExisting?.quantity ?? 0;
      const desiredQty = currentQty + addQty;

      if (typeof payload.maxAvailable === 'number' && Number.isFinite(payload.maxAvailable)) {
        if (payload.maxAvailable <= 0) {
          return { ok: false, reason: 'هذه القطعة غير متوفرة حالياً في المخزن.' };
        }
        if (desiredQty > payload.maxAvailable) {
          return {
            ok: false,
            reason: `الكمية المتوفرة بالمخزن ${payload.maxAvailable} فقط (في السلة الآن ${currentQty}).`,
          };
        }
      }

      setState((prev) => {
        const idx = prev.items.findIndex((it) => it.key === key);
        const nextItems = [...prev.items];
        if (idx >= 0) {
          nextItems[idx] = {
            ...nextItems[idx],
            productName: payload.productName,
            branchPath: payload.branchPath,
            unitPrice: payload.unitPrice,
            imageId: payload.imageId ?? nextItems[idx].imageId,
            quantity: nextItems[idx].quantity + addQty,
          };
        } else {
          nextItems.push({
            key,
            productId: payload.productId,
            nodeId: payload.nodeId,
            productName: payload.productName,
            productCode: payload.productCode,
            branchPath: payload.branchPath,
            unitPrice: payload.unitPrice,
            quantity: addQty,
            imageId: payload.imageId,
          });
        }
        return {
          ...prev,
          items: nextItems,
          clientRequestId: createRequestId(),
        };
      });
      return { ok: true, newQty: desiredQty };
    },
    []
  );

  const updateItemQty = useCallback((key: string, nextQty: number) => {
    const qty = Math.floor(nextQty);
    setState((prev) => {
      if (qty <= 0) {
        return {
          ...prev,
          items: prev.items.filter((it) => it.key !== key),
          clientRequestId: createRequestId(),
        };
      }
      return {
        ...prev,
        items: prev.items.map((it) => (it.key === key ? { ...it, quantity: qty } : it)),
        clientRequestId: createRequestId(),
      };
    });
  }, []);

  const removeItem = useCallback((key: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.key !== key),
      clientRequestId: createRequestId(),
    }));
  }, []);

  const setDeliveryFee = useCallback((fee: number) => {
    const safe = Number.isFinite(fee) && fee >= 0 ? Math.round(fee) : 0;
    setState((prev) => (prev.deliveryFee === safe ? prev : { ...prev, deliveryFee: safe }));
  }, []);

  const setDiscount = useCallback((discount: number) => {
    const safe = Number.isFinite(discount) && discount >= 0 ? Math.round(discount) : 0;
    setState((prev) => (prev.discount === safe ? prev : { ...prev, discount: safe }));
  }, []);

  const setPaymentMethod = useCallback((method: PaymentMethod) => {
    const safe = normalizePaymentMethod(method);
    setState((prev) => (prev.paymentMethod === safe ? prev : { ...prev, paymentMethod: safe }));
  }, []);

  const updateCustomer = useCallback((patch: Partial<CustomerInfo>, syncForm = false) => {
    setState((prev) => {
      const next: CustomerInfo = { ...prev.customer, ...patch };
      if (
        next.name === prev.customer.name &&
        next.phone === prev.customer.phone &&
        next.phone2 === prev.customer.phone2 &&
        next.governorate === prev.customer.governorate &&
        next.area === prev.customer.area &&
        next.address === prev.customer.address &&
        next.notes === prev.customer.notes
      ) {
        return prev;
      }
      return {
        ...prev,
        customer: next,
      };
    });
    if (syncForm) {
      setCustomerSyncVersion((v) => v + 1);
    }
  }, []);

  const setOrderSource = useCallback((source: OrderSource, otherText?: string) => {
    const safe = normalizeOrderSource(source);
    setState((prev) => ({
      ...prev,
      orderSource: safe,
      orderSourceOther:
        safe === 'other'
          ? otherText !== undefined
            ? otherText
            : prev.orderSourceOther
          : '',
    }));
  }, []);

  const setOrderSourceOther = useCallback((text: string) => {
    setState((prev) => (prev.orderSourceOther === text ? prev : { ...prev, orderSourceOther: text }));
  }, []);

  const clearCart = useCallback(() => {
    const fresh = emptyCartState();
    stateRef.current = fresh;
    setState(fresh);
    setCustomerSyncVersion((v) => v + 1);
    setDraftResetVersion((v) => v + 1);
    clearCartMessageDraftStorage(userIdRef.current);
    scheduleStorageSave(true);
  }, [scheduleStorageSave]);

  const totalUnits = useMemo(
    () => state.items.reduce((sum, it) => sum + it.quantity, 0),
    [state.items]
  );

  const distinctCount = state.items.length;

  const subtotal = useMemo(
    () => state.items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0),
    [state.items]
  );

  const effectiveDiscount = useMemo(
    () => Math.min(Math.max(0, state.discount), subtotal),
    [state.discount, subtotal]
  );

  const totalAmount = useMemo(
    () => Math.max(0, subtotal - effectiveDiscount) + state.deliveryFee,
    [subtotal, effectiveDiscount, state.deliveryFee]
  );

  return useMemo(
    () => ({
      items: state.items,
      deliveryFee: state.deliveryFee,
      discount: state.discount,
      effectiveDiscount,
      paymentMethod: state.paymentMethod,
      customer: state.customer,
      orderSource: state.orderSource,
      orderSourceOther: state.orderSourceOther,
      clientRequestId: state.clientRequestId,
      customerSyncVersion,
      draftResetVersion,
      distinctCount,
      totalUnits,
      subtotal,
      totalAmount,
      lastConfirmedOrder,
      setLastConfirmedOrder,
      addItem,
      updateItemQty,
      removeItem,
      setDeliveryFee,
      setDiscount,
      setPaymentMethod,
      updateCustomer,
      setOrderSource,
      setOrderSourceOther,
      clearCart,
      flushStorage,
    }),
    [
      state.items,
      state.deliveryFee,
      state.discount,
      effectiveDiscount,
      state.paymentMethod,
      state.customer,
      state.orderSource,
      state.orderSourceOther,
      state.clientRequestId,
      customerSyncVersion,
      draftResetVersion,
      distinctCount,
      totalUnits,
      subtotal,
      totalAmount,
      lastConfirmedOrder,
      addItem,
      updateItemQty,
      removeItem,
      setDeliveryFee,
      setDiscount,
      setPaymentMethod,
      updateCustomer,
      setOrderSource,
      setOrderSourceOther,
      clearCart,
      flushStorage,
    ]
  );
}
