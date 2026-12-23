"use client";
import { createContext, useContext } from "react";
import { DEFAULT_PIX_DISCOUNT_PERCENT, normalizePixDiscountPercent } from "@/lib/pixDiscount";
import { DEFAULT_FREE_SHIPPING_THRESHOLD, normalizeFreeShippingThreshold } from "@/lib/freeShipping";

// 根布局在服务端读后台 pixDiscountPercent 后注入，客户端首屏即用正确百分比（无闪烁/无额外请求）。
const PixDiscountContext = createContext<number>(DEFAULT_PIX_DISCOUNT_PERCENT);
const FreeShippingContext = createContext<number>(DEFAULT_FREE_SHIPPING_THRESHOLD);

export default function PixDiscountProvider({ percent, freeShippingThreshold, children }: { percent?: unknown; freeShippingThreshold?: unknown; children: React.ReactNode }) {
  return (
    <PixDiscountContext.Provider value={normalizePixDiscountPercent(percent)}>
      <FreeShippingContext.Provider value={normalizeFreeShippingThreshold(freeShippingThreshold)}>
        {children}
      </FreeShippingContext.Provider>
    </PixDiscountContext.Provider>
  );
}

export function usePixDiscountPercent(): number {
  return useContext(PixDiscountContext);
}

export function useFreeShippingThreshold(): number {
  return useContext(FreeShippingContext);
}
