import { useEffect, useState } from 'react';

export type IphoneSizeClass = 'none' | 'compact' | 'standard' | 'pro' | 'max';

export interface IphoneLayoutInfo {
  isIphone: boolean;
  sizeClass: IphoneSizeClass;
  modelLabel: string;
  isStandalone: boolean;
}

function detectIphoneLayout(): IphoneLayoutInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isIphone: false, sizeClass: 'none', modelLabel: '', isStandalone: false };
  }

  const ua = navigator.userAgent || '';
  const isIphoneUA = /iPhone|iPod/i.test(ua);
  if (!isIphoneUA) {
    return { isIphone: false, sizeClass: 'none', modelLabel: '', isStandalone: false };
  }

  // Use portrait logical dimensions so rotation does not misclassify the model.
  const w = Math.min(window.screen.width || window.innerWidth, window.screen.height || window.innerHeight);
  const h = Math.max(window.screen.width || window.innerWidth, window.screen.height || window.innerHeight);
  const dpr = window.devicePixelRatio || 2;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

  if (w <= 320) {
    return { isIphone: true, sizeClass: 'compact', modelLabel: 'iPhone SE', isStandalone };
  }
  if (w <= 375 && h <= 667) {
    return { isIphone: true, sizeClass: 'compact', modelLabel: 'iPhone SE / 8', isStandalone };
  }
  if (w <= 375) {
    return { isIphone: true, sizeClass: 'compact', modelLabel: 'iPhone Mini / X', isStandalone };
  }
  if (w <= 390) {
    return { isIphone: true, sizeClass: 'standard', modelLabel: 'iPhone 12–14', isStandalone };
  }
  if (w <= 402) {
    return { isIphone: true, sizeClass: 'pro', modelLabel: w >= 400 ? 'iPhone 16 Pro' : 'iPhone 14–16', isStandalone };
  }
  if (w === 414 && h >= 896 && dpr === 2) {
    return { isIphone: true, sizeClass: 'max', modelLabel: 'iPhone XR / 11', isStandalone };
  }
  if (w === 414 && h >= 896) {
    return { isIphone: true, sizeClass: 'max', modelLabel: 'iPhone 11 Pro Max', isStandalone };
  }
  if (w >= 430) {
    return {
      isIphone: true,
      sizeClass: 'max',
      modelLabel: w >= 440 ? 'iPhone 16 Pro Max' : 'iPhone Plus / Max',
      isStandalone,
    };
  }
  return { isIphone: true, sizeClass: 'max', modelLabel: 'iPhone Plus / Max', isStandalone };
}

export function useIphoneLayout(): IphoneLayoutInfo {
  const [info, setInfo] = useState<IphoneLayoutInfo>(() => detectIphoneLayout());

  useEffect(() => {
    const apply = () => {
      const next = detectIphoneLayout();
      setInfo(next);
      const root = document.documentElement;
      if (next.isIphone) {
        root.setAttribute('data-device', 'iphone');
        root.setAttribute('data-iphone-class', next.sizeClass);
        root.setAttribute('data-iphone-model', next.modelLabel);
      } else {
        root.removeAttribute('data-device');
        root.removeAttribute('data-iphone-class');
        root.removeAttribute('data-iphone-model');
      }
    };

    apply();
    window.addEventListener('orientationchange', apply);
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('orientationchange', apply);
      window.removeEventListener('resize', apply);
    };
  }, []);

  return info;
}
