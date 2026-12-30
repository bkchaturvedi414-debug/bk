import React, { useEffect, useId, useRef, useState } from 'react';

export type BatteryIconStyle = 'classic' | 'vertical' | 'ios_pill' | 'miui_inside';

export const StatusBatteryIcon: React.FC<{
  pct: number;
  charging?: boolean;
  styleVariant: BatteryIconStyle;
  size?: 'bar' | 'preview';
}> = ({ pct, charging = false, styleVariant, size = 'bar' }) => {
  const safeId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clamped = Math.max(1, Math.min(100, Math.round(pct)));
  const isLow = clamped <= 15 && !charging;
  const fillColor = charging ? '#1e8e3e' : isLow ? '#d93025' : '#1c1e21';
  const isPreview = size === 'preview';

  if (styleVariant === 'vertical') {
    const innerH = 14.2;
    const fillH = Math.max(2, (innerH * clamped) / 100);
    const fillY = 4 + (innerH - fillH);
    return (
      <div className={`flex items-center shrink-0 ${isPreview ? 'gap-1.5' : 'gap-[0.25rem]'}`}>
        <span
          className={`font-semibold tabular-nums leading-none text-current ${
            isPreview ? 'text-[13.5px]' : 'text-[0.75rem]'
          }`}
        >
          {clamped}%
        </span>
        <svg
          viewBox="0 0 13 20"
          fill="none"
          aria-label={`Battery ${clamped}%`}
          className={isPreview ? 'w-[14px] h-[22px] shrink-0' : 'w-[0.71875rem] h-[1.125rem] shrink-0'}
        >
          <rect x="4" y="0.6" width="5" height="2" rx="0.8" fill="currentColor" fillOpacity="0.85" />
          <rect
            x="1.25"
            y="2.75"
            width="10.5"
            height="16.5"
            rx="2.1"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeOpacity="0.88"
          />
          {!charging && (
            <rect
              x="2.6"
              y={fillY}
              width="7.8"
              height={fillH}
              rx="1"
              fill={fillColor}
            />
          )}
          {charging && (
            <>
              <rect
                x="2.6"
                y={fillY}
                width="7.8"
                height={fillH}
                rx="1"
                fill="#1e8e3e"
                fillOpacity="0.28"
              />
              <path
                d="M7.3 5.7 4.2 11h2.2l-.7 4.3 3.2-5.4H6.7l.6-4.2Z"
                fill="#1e8e3e"
              />
            </>
          )}
        </svg>
      </div>
    );
  }

  if (styleVariant === 'ios_pill') {
    const bodyW = 24;
    const fillW = Math.max(4, (bodyW * clamped) / 100);
    const clipId = `bat-pill-${safeId}`;
    return (
      <svg
        viewBox="0 0 28 14"
        fill="none"
        aria-label={`Battery ${clamped}%`}
        className={isPreview ? 'w-[38px] h-[19px] shrink-0' : 'w-[1.75rem] h-[0.875rem] shrink-0'}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0.5" y="0.75" width={fillW} height="12.5" rx="3.4" />
          </clipPath>
        </defs>
        <rect
          x="0.5"
          y="0.75"
          width={bodyW}
          height="12.5"
          rx="3.4"
          fill="currentColor"
          fillOpacity="0.22"
        />
        <rect
          x="0.5"
          y="0.75"
          width={fillW}
          height="12.5"
          rx="3.4"
          fill={fillColor}
        />
        <path
          d="M25.6 4.7a1.55 1.55 0 0 1 0 4.6v-4.6Z"
          fill="currentColor"
          fillOpacity="0.55"
        />
        <text
          x="12.5"
          y="9.9"
          textAnchor="middle"
          fill="currentColor"
          fontSize={clamped >= 100 ? '7.6' : '8.4'}
          fontWeight="800"
          fontFamily="inherit"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {clamped}
        </text>
        <text
          x="12.5"
          y="9.9"
          textAnchor="middle"
          fill="#ffffff"
          fontSize={clamped >= 100 ? '7.6' : '8.4'}
          fontWeight="800"
          fontFamily="inherit"
          clipPath={`url(#${clipId})`}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {clamped}
        </text>
      </svg>
    );
  }

  if (styleVariant === 'miui_inside') {
    const strokeCol = charging ? '#1e8e3e' : isLow ? '#d93025' : 'currentColor';
    return (
      <div className={`flex items-center shrink-0 ${isPreview ? 'gap-0.5' : 'gap-[0.125rem]'}`}>
        <svg
          viewBox="0 0 28 14"
          fill="none"
          aria-label={`Battery ${clamped}%`}
          className={isPreview ? 'w-[38px] h-[19px] shrink-0' : 'w-[1.75rem] h-[0.875rem] shrink-0'}
        >
          <rect
            x="0.9"
            y="1.2"
            width="23.2"
            height="11.6"
            rx="2.4"
            stroke={strokeCol}
            strokeWidth="1.45"
            strokeOpacity={charging || isLow ? '1' : '0.88'}
          />
          <rect
            x="25.1"
            y="4.6"
            width="2"
            height="4.8"
            rx="0.8"
            fill={strokeCol}
            fillOpacity={charging || isLow ? '1' : '0.85'}
          />
          <text
            x="12.5"
            y="9.9"
            textAnchor="middle"
            fill={charging || isLow ? strokeCol : 'currentColor'}
            fontSize={clamped >= 100 ? '7.5' : '8.3'}
            fontWeight="700"
            fontFamily="inherit"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {clamped}
          </text>
        </svg>
        {charging && (
          <svg
            viewBox="0 0 10 14"
            fill="#1e8e3e"
            aria-hidden="true"
            className={isPreview ? 'w-[10px] h-[14px] shrink-0' : 'w-[0.46875rem] h-[0.6875rem] shrink-0'}
          >
            <path d="M6.2 0.8 1.5 7.4h3l-.8 5.8 4.8-6.9h-3l.7-5.5Z" />
          </svg>
        )}
      </div>
    );
  }

  // Default: Classic Android horizontal battery + percentage
  const innerW = 16.6;
  const fillW = Math.max(2.2, (innerW * clamped) / 100);
  return (
    <div className={`flex items-center shrink-0 ${isPreview ? 'gap-1.5' : 'gap-[0.25rem]'}`}>
      <svg
        viewBox="0 0 24 12"
        fill="none"
        aria-label={`Battery ${clamped}%`}
        className={isPreview ? 'w-[30px] h-[15px] shrink-0' : 'w-[1.5rem] h-[0.75rem] shrink-0'}
      >
        <rect
          x="0.75"
          y="1"
          width="19.5"
          height="10"
          rx="2.1"
          stroke={charging ? '#1e8e3e' : isLow ? '#d93025' : 'currentColor'}
          strokeOpacity={charging || isLow ? '1' : '0.82'}
          strokeWidth="1.4"
        />
        <rect
          x="2.2"
          y="2.4"
          width={fillW}
          height="7.2"
          rx="0.95"
          fill={fillColor}
        />
        <rect
          x="21.2"
          y="3.9"
          width="1.9"
          height="4.2"
          rx="0.75"
          fill={charging ? '#1e8e3e' : isLow ? '#d93025' : 'currentColor'}
          fillOpacity={charging || isLow ? '1' : '0.78'}
        />
      </svg>
      <span
        className={`font-semibold tabular-nums leading-none text-current ${
          isPreview ? 'text-[13px]' : 'text-[0.75rem]'
        }`}
      >
        {clamped}%
      </span>
    </div>
  );
};

export type StatusNotifIconId =
  | 'whatsapp'
  | 'messages'
  | 'messenger'
  | 'telegram'
  | 'instagram'
  | 'facebook'
  | 'gmail';

export const ALL_STATUS_NOTIF_ICONS: { id: StatusNotifIconId; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'messages', label: 'Messages' },
  { id: 'messenger', label: 'Messenger' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'gmail', label: 'Gmail' },
];

export const DEFAULT_STATUS_NOTIF_ICONS: StatusNotifIconId[] = [
  'whatsapp',
  'messages',
  'instagram',
  'facebook',
];

export const StatusNotifGlyph: React.FC<{
  id: StatusNotifIconId;
  className?: string;
}> = ({ id, className = 'w-[0.75rem] h-[0.75rem] shrink-0' }) => {
  switch (id) {
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M12.04 2a9.93 9.93 0 0 0-8.6 14.87L2 22l5.28-1.38A9.94 9.94 0 1 0 12.04 2Zm0 18.14a8.2 8.2 0 0 1-4.18-1.14l-.3-.18-3.13.82.84-3.05-.2-.31a8.21 8.21 0 1 1 6.97 3.86Zm4.5-6.15c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.64.8-.78.97-.14.16-.29.19-.54.06a6.75 6.75 0 0 1-1.99-1.23 7.5 7.5 0 0 1-1.38-1.71c-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.66.31-.22.25-.86.84-.86 2.05 0 1.21.88 2.38 1 2.54.13.17 1.73 2.64 4.19 3.7.59.25 1.04.4 1.4.52.59.19 1.12.16 1.54.1.47-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.1-.23-.16-.47-.29Z" />
        </svg>
      );
    case 'messages':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <path
            d="M4.5 4.2h15a2.3 2.3 0 0 1 2.3 2.3v9a2.3 2.3 0 0 1-2.3 2.3H9l-4.2 3v-3h-.3a2.3 2.3 0 0 1-2.3-2.3v-9a2.3 2.3 0 0 1 2.3-2.3Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <line x1="7.2" y1="9.2" x2="16.8" y2="9.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <line x1="7.2" y1="13" x2="13.4" y2="13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'messenger':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M12 2C6.37 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78a.8.8 0 0 0 1.12.71l1.98-.87c.17-.08.36-.09.54-.04.9.25 1.88.38 2.9.38 5.63 0 10-4.13 10-9.7C22 6.13 17.63 2 12 2Zm6.01 7.47-2.94 4.66a1.5 1.5 0 0 1-2.17.4l-2.34-1.75a.6.6 0 0 0-.72 0l-3.16 2.4c-.42.32-.97-.19-.69-.64l2.94-4.66a1.5 1.5 0 0 1 2.17-.4l2.34 1.75a.6.6 0 0 0 .72 0l3.16-2.4c.42-.32.97.19.69.64Z" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M20.67 3.72 2.93 10.56c-1.21.48-1.2 1.16-.22 1.46l4.55 1.42 10.54-6.65c.5-.3.95-.14.58.19l-8.54 7.71-.31 4.69c.46 0 .66-.21.92-.46l2.21-2.15 4.6 3.4c.85.47 1.46.23 1.67-.79l3.02-14.23c.31-1.24-.47-1.8-1.28-1.43Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="2.1" />
          <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
          <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M12 2C6.477 2 2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.879V14.89h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.989C18.343 21.129 22 16.99 22 12c0-5.523-4.477-10-10-10z" />
        </svg>
      );
    case 'gmail':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
          <rect x="2.5" y="4.8" width="19" height="14.4" rx="2.4" stroke="currentColor" strokeWidth="2.1" />
          <path
            d="m3.5 6.4 8.5 6.3 8.5-6.3"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};

export interface DeviceBatteryState {
  supported: boolean;
  checked: boolean;
  pct: number;
  charging: boolean;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export function useDeviceBattery(): DeviceBatteryState {
  const [state, setState] = useState<DeviceBatteryState>({
    supported: false,
    checked: false,
    pct: 76,
    charging: false,
  });

  useEffect(() => {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<BatteryManagerLike>;
    };

    if (typeof nav.getBattery !== 'function') {
      setState((prev) => ({ ...prev, supported: false, checked: true }));
      return;
    }

    let cancelled = false;
    let batteryRef: BatteryManagerLike | null = null;

    const syncFromBattery = () => {
      if (cancelled || !batteryRef) return;
      const pct = Math.max(1, Math.min(100, Math.round(batteryRef.level * 100)));
      setState({
        supported: true,
        checked: true,
        pct,
        charging: Boolean(batteryRef.charging),
      });
    };

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        syncFromBattery();
      }
    };

    nav
      .getBattery()
      .then((bat) => {
        if (cancelled) return;
        batteryRef = bat;
        syncFromBattery();
        bat.addEventListener?.('levelchange', syncFromBattery);
        bat.addEventListener?.('chargingchange', syncFromBattery);
        document.addEventListener('visibilitychange', handleResume);
        window.addEventListener('focus', syncFromBattery);
      })
      .catch(() => {
        if (!cancelled) {
          setState((prev) => ({ ...prev, supported: false, checked: true }));
        }
      });

    return () => {
      cancelled = true;
      batteryRef?.removeEventListener?.('levelchange', syncFromBattery);
      batteryRef?.removeEventListener?.('chargingchange', syncFromBattery);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', syncFromBattery);
    };
  }, []);

  return state;
}

function formatDeviceTime12h(d: Date): string {
  const h = d.getHours() % 12 || 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export type SimCount = 1 | 2;
export type NetworkMode = 'auto' | '5G' | '4G+' | '4G' | '3G' | 'wifi';
export type DataSpeedMode = 'off' | 'traffic' | 'link';

export interface SimNetworkPrefs {
  simCount: SimCount;
  simLabel: string;
  networkMode: NetworkMode;
  showVoLTE: boolean;
  speedMode: DataSpeedMode;
}

export const DEFAULT_SIM_NETWORK_PREFS: SimNetworkPrefs = {
  simCount: 2,
  simLabel: '',
  networkMode: 'auto',
  showVoLTE: false,
  speedMode: 'traffic',
};

export interface DeviceNetworkState {
  online: boolean;
  connectionApiSupported: boolean;
  connectionType: string;
  effectiveType: string;
  networkLabel: string;
  isWifi: boolean;
  downlinkMbps: number | null;
  rttMs: number | null;
  signalBars: number;
  trafficBytesPerSec: number;
}

interface NetworkInfoLike {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function deriveNetworkSnapshot(
  online: boolean,
  conn: NetworkInfoLike | undefined,
  trafficBytesPerSec: number
): DeviceNetworkState {
  const connectionApiSupported = Boolean(
    conn &&
      (typeof conn.effectiveType === 'string' ||
        typeof conn.downlink === 'number' ||
        typeof conn.type === 'string')
  );

  if (!online) {
    return {
      online: false,
      connectionApiSupported,
      connectionType: 'none',
      effectiveType: 'none',
      networkLabel: '',
      isWifi: false,
      downlinkMbps: 0,
      rttMs: null,
      signalBars: 0,
      trafficBytesPerSec: 0,
    };
  }

  const connectionType = typeof conn?.type === 'string' ? conn.type : 'unknown';
  const effectiveType = typeof conn?.effectiveType === 'string' ? conn.effectiveType : '';
  const downlinkMbps =
    typeof conn?.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : null;
  const rttMs = typeof conn?.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : null;
  const isWifi = connectionType === 'wifi' || connectionType === 'ethernet';

  let networkLabel = '4G';
  if (effectiveType === 'slow-2g') {
    networkLabel = 'E';
  } else if (effectiveType === '2g') {
    networkLabel = '2G';
  } else if (effectiveType === '3g') {
    networkLabel = '3G';
  } else if (effectiveType === '4g') {
    if (downlinkMbps !== null && downlinkMbps >= 10) {
      networkLabel = '5G';
    } else if (downlinkMbps !== null && downlinkMbps >= 5) {
      networkLabel = '4G+';
    } else {
      networkLabel = '4G';
    }
  } else if (!connectionApiSupported) {
    networkLabel = '4G';
  }

  let signalBars = 4;
  if (connectionApiSupported) {
    if (effectiveType === 'slow-2g' || (rttMs !== null && rttMs > 600)) {
      signalBars = 1;
    } else if (effectiveType === '2g' || (rttMs !== null && rttMs > 300)) {
      signalBars = 2;
    } else if (
      effectiveType === '3g' ||
      (rttMs !== null && rttMs > 120) ||
      (downlinkMbps !== null && downlinkMbps < 2)
    ) {
      signalBars = 3;
    } else {
      signalBars = 4;
    }
  }

  return {
    online: true,
    connectionApiSupported,
    connectionType,
    effectiveType,
    networkLabel,
    isWifi,
    downlinkMbps,
    rttMs,
    signalBars,
    trafficBytesPerSec,
  };
}

export function useDeviceNetwork(trackTraffic: boolean): DeviceNetworkState {
  const samplesRef = useRef<{ ts: number; bytes: number }[]>([]);
  const [state, setState] = useState<DeviceNetworkState>(() => {
    const nav = typeof navigator !== 'undefined'
      ? (navigator as unknown as { onLine?: boolean; connection?: NetworkInfoLike })
      : { onLine: true };
    return deriveNetworkSnapshot(nav.onLine !== false, nav.connection, 0);
  });

  useEffect(() => {
    const nav = navigator as unknown as { onLine?: boolean; connection?: NetworkInfoLike };
    const conn = nav.connection;

    const readTrafficRate = (): number => {
      if (nav.onLine === false) {
        samplesRef.current = [];
        return 0;
      }
      const now = performance.now();
      const windowMs = 1500;
      samplesRef.current = samplesRef.current.filter((s) => now - s.ts <= windowMs);
      let totalBytes = 0;
      for (const s of samplesRef.current) {
        totalBytes += s.bytes;
      }
      return Math.round((totalBytes * 1000) / windowMs);
    };

    const syncSnapshot = () => {
      const rate = trackTraffic ? readTrafficRate() : 0;
      setState(deriveNetworkSnapshot(nav.onLine !== false, conn, rate));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncSnapshot();
      }
    };

    syncSnapshot();
    conn?.addEventListener?.('change', syncSnapshot);
    window.addEventListener('online', syncSnapshot);
    window.addEventListener('offline', syncSnapshot);
    window.addEventListener('focus', syncSnapshot);
    document.addEventListener('visibilitychange', handleVisibility);

    let observer: PerformanceObserver | null = null;
    let tickTimer: number | null = null;

    if (trackTraffic) {
      try {
        if (typeof PerformanceObserver === 'function') {
          observer = new PerformanceObserver((list) => {
            const now = performance.now();
            for (const entry of list.getEntries()) {
              const res = entry as PerformanceResourceTiming;
              const bytes =
                typeof res.transferSize === 'number' && res.transferSize > 0 ? res.transferSize : 0;
              if (bytes > 0) {
                const ts = res.responseEnd > 0 ? res.responseEnd : now;
                if (now - ts <= 2000) {
                  samplesRef.current.push({ ts, bytes });
                }
              }
            }
          });
          observer.observe({ type: 'resource', buffered: true });
        }
      } catch {
        // Ignore PerformanceObserver restriction
      }

      tickTimer = window.setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        const rate = readTrafficRate();
        setState((prev) =>
          prev.trafficBytesPerSec === rate ? prev : { ...prev, trafficBytesPerSec: rate }
        );
      }, 1000);
    } else {
      samplesRef.current = [];
    }

    return () => {
      conn?.removeEventListener?.('change', syncSnapshot);
      window.removeEventListener('online', syncSnapshot);
      window.removeEventListener('offline', syncSnapshot);
      window.removeEventListener('focus', syncSnapshot);
      document.removeEventListener('visibilitychange', handleVisibility);
      observer?.disconnect();
      if (tickTimer !== null) window.clearInterval(tickTimer);
    };
  }, [trackTraffic]);

  return state;
}

export function formatSpeedParts(
  mode: DataSpeedMode,
  network: DeviceNetworkState
): { value: string; unit: string } | null {
  if (mode === 'off') return null;

  if (!network.online) {
    return { value: '0.0', unit: mode === 'link' ? 'Kb/s' : 'KB/s' };
  }

  if (mode === 'link') {
    const mbps = network.downlinkMbps;
    if (mbps === null) {
      return { value: '—', unit: 'Mb/s' };
    }
    if (mbps >= 1) {
      return {
        value: mbps < 10 ? mbps.toFixed(1) : String(Math.round(mbps)),
        unit: 'Mb/s',
      };
    }
    return { value: String(Math.max(0, Math.round(mbps * 1000))), unit: 'Kb/s' };
  }

  const bps = Math.max(0, network.trafficBytesPerSec);
  if (bps < 1024 * 1024) {
    const kb = bps / 1024;
    return {
      value: kb < 10 ? kb.toFixed(1) : String(Math.round(kb)),
      unit: 'KB/s',
    };
  }
  const mb = bps / (1024 * 1024);
  return {
    value: mb < 10 ? mb.toFixed(1) : String(Math.round(mb)),
    unit: 'MB/s',
  };
}

export const StatusSignalBars: React.FC<{
  simCount: SimCount;
  bars: number;
  offline?: boolean;
  size?: 'bar' | 'preview';
}> = ({ simCount, bars, offline = false, size = 'bar' }) => {
  const isPreview = size === 'preview';
  const primaryBars = offline ? 0 : Math.max(1, Math.min(4, bars));
  const secondaryBars = offline ? 0 : Math.max(1, Math.min(4, primaryBars - 1));
  const svgClass = isPreview ? 'w-[16px] h-[13px] shrink-0' : 'w-[0.78125rem] h-[0.625rem] shrink-0';

  const renderGroup = (active: number, key: string, dim = false) => (
    <svg
      key={key}
      viewBox="0 0 14 11"
      fill="currentColor"
      aria-hidden="true"
      className={svgClass}
    >
      <rect x="0.5" y="7.5" width="2" height="3" rx="0.4" opacity={active >= 1 ? (dim ? 0.72 : 1) : 0.25} />
      <rect x="4" y="5.5" width="2" height="5" rx="0.4" opacity={active >= 2 ? (dim ? 0.72 : 1) : 0.25} />
      <rect x="7.5" y="3" width="2" height="7.5" rx="0.4" opacity={active >= 3 ? (dim ? 0.72 : 1) : 0.25} />
      <rect x="11" y="0.5" width="2" height="10" rx="0.4" opacity={active >= 4 ? (dim ? 0.72 : 1) : 0.25} />
      {offline && key === 'sim1' && (
        <path
          d="M1 1.2 4.6 4.8M4.6 1.2 1 4.8"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      )}
    </svg>
  );

  return (
    <span
      className={`inline-flex items-center shrink-0 ${isPreview ? 'gap-1' : 'gap-[0.1875rem]'}`}
      aria-label={offline ? 'No network signal' : `Signal strength ${primaryBars} of 4`}
    >
      {renderGroup(primaryBars, 'sim1')}
      {simCount === 2 && renderGroup(secondaryBars, 'sim2', true)}
    </span>
  );
};

const StatusWifiIcon: React.FC<{ bars: number; className?: string }> = ({
  bars,
  className = 'w-[0.78125rem] h-[0.65625rem] shrink-0',
}) => {
  const level = Math.max(1, Math.min(4, bars));
  return (
    <svg viewBox="0 0 16 12" fill="none" aria-label="Wi-Fi" className={className}>
      <path
        d="M1.2 4.1a10.2 10.2 0 0 1 13.6 0"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeOpacity={level >= 4 ? 0.95 : 0.25}
      />
      <path
        d="M3.7 6.8a6.6 6.6 0 0 1 8.6 0"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeOpacity={level >= 3 ? 0.95 : 0.25}
      />
      <path
        d="M6.1 9.2a3.1 3.1 0 0 1 3.8 0"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeOpacity={level >= 2 ? 0.95 : 0.25}
      />
      <circle cx="8" cy="11" r="1.05" fill="currentColor" fillOpacity={0.95} />
    </svg>
  );
};

interface AndroidShellProps {
  children: React.ReactNode;
  isDarkTheme?: boolean;
  showTopStatusBar?: boolean;
  showBottomNavBar?: boolean;
  batteryStyle?: BatteryIconStyle;
  batteryPct?: number;
  batteryCharging?: boolean;
  statusNotifIcons?: StatusNotifIconId[];
  showNotifMoreDot?: boolean;
  liveNetwork?: DeviceNetworkState;
  simNetworkPrefs?: SimNetworkPrefs;
  onPressRecents?: () => void;
  onPressHome?: () => void;
  onPressBack?: () => void;
}

const FALLBACK_NETWORK_STATE: DeviceNetworkState = {
  online: true,
  connectionApiSupported: false,
  connectionType: 'unknown',
  effectiveType: '',
  networkLabel: '4G',
  isWifi: false,
  downlinkMbps: null,
  rttMs: null,
  signalBars: 4,
  trafficBytesPerSec: 0,
};

export const AndroidShell: React.FC<AndroidShellProps> = ({
  children,
  isDarkTheme = false,
  showTopStatusBar = true,
  showBottomNavBar = true,
  batteryStyle = 'classic',
  batteryPct = 76,
  batteryCharging = false,
  statusNotifIcons = DEFAULT_STATUS_NOTIF_ICONS,
  showNotifMoreDot = true,
  liveNetwork = FALLBACK_NETWORK_STATE,
  simNetworkPrefs = DEFAULT_SIM_NETWORK_PREFS,
  onPressRecents,
  onPressHome,
  onPressBack,
}) => {
  const [timeStr, setTimeStr] = useState(() => formatDeviceTime12h(new Date()));

  useEffect(() => {
    let alignTimer: number | null = null;
    let minuteTimer: number | null = null;

    const updateClock = () => setTimeStr(formatDeviceTime12h(new Date()));

    const scheduleClock = () => {
      if (alignTimer !== null) window.clearTimeout(alignTimer);
      if (minuteTimer !== null) window.clearInterval(minuteTimer);
      updateClock();
      const now = new Date();
      const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50;
      alignTimer = window.setTimeout(() => {
        updateClock();
        minuteTimer = window.setInterval(updateClock, 60000);
      }, Math.max(250, msUntilNextMinute));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') scheduleClock();
    };

    scheduleClock();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', scheduleClock);

    return () => {
      if (alignTimer !== null) window.clearTimeout(alignTimer);
      if (minuteTimer !== null) window.clearInterval(minuteTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', scheduleClock);
    };
  }, []);

  const cleanSimLabel = simNetworkPrefs.simLabel.trim().slice(0, 10);
  const maxNotifIcons = cleanSimLabel ? 3 : 4;
  const visibleNotifIcons = statusNotifIcons.slice(0, maxNotifIcons);
  const shouldShowOverflowDot = showNotifMoreDot || statusNotifIcons.length > maxNotifIcons;

  const isOffline = !liveNetwork.online;
  const showWifiIcon =
    !isOffline &&
    (simNetworkPrefs.networkMode === 'wifi' ||
      (simNetworkPrefs.networkMode === 'auto' && liveNetwork.isWifi));
  const resolvedNetworkLabel = isOffline
    ? ''
    : showWifiIcon
      ? ''
      : simNetworkPrefs.networkMode === 'auto'
        ? liveNetwork.networkLabel
        : simNetworkPrefs.networkMode;
  const speedParts = formatSpeedParts(simNetworkPrefs.speedMode, liveNetwork);

  const statusBarBg = isDarkTheme ? 'bg-white text-[#1c1e21]' : 'bg-transparent text-[#1c1e21]';

  const lightCanvasStyle: React.CSSProperties | undefined = isDarkTheme
    ? undefined
    : {
        backgroundColor: '#eef4fe',
        backgroundImage:
          'radial-gradient(ellipse 52% 46% at 0% 14%, #fef7f4 0%, rgba(254, 247, 244, 0) 72%), radial-gradient(ellipse 46% 36% at 0% 56%, #fcf5f6 0%, rgba(252, 245, 246, 0) 72%), radial-gradient(ellipse 48% 36% at 0% 88%, #f3f3fa 0%, rgba(243, 243, 250, 0) 72%), radial-gradient(ellipse 58% 42% at 100% 12%, #f0f7ff 0%, rgba(240, 247, 255, 0) 72%), radial-gradient(ellipse 52% 38% at 100% 58%, #edf7fc 0%, rgba(237, 247, 252, 0) 74%), radial-gradient(ellipse 56% 42% at 100% 86%, #edfaf5 0%, rgba(237, 250, 245, 0) 74%), linear-gradient(180deg, #eff4fe 0%, #eef4fe 24%, #ebf2fc 48%, #ecf4fd 68%, #e5edf3 84%, #eef6f7 100%)',
      };

  return (
    <div
      className={`h-[100dvh] w-full flex justify-center overflow-hidden ${
        isDarkTheme ? 'bg-[#1a2831] sm:bg-[#131d24]' : 'bg-[#eef4fe] sm:bg-[#dce6f0]'
      }`}
    >
      <div
        className={`relative w-full h-[100dvh] sm:max-w-[416px] flex flex-col overflow-hidden sm:shadow-[0_10px_36px_rgba(16,24,40,0.12)] ${
          isDarkTheme ? 'bg-[#1a2831]' : 'bg-[#eef4fe]'
        }`}
        style={lightCanvasStyle}
      >
        {/* Android Status Bar */}
        {showTopStatusBar && (
          <div
            className={`shrink-0 h-[2.0625rem] px-[0.9375rem] flex items-center justify-between gap-2 text-[0.75rem] font-semibold select-none overflow-hidden whitespace-nowrap ${statusBarBg}`}
          >
            {/* Left: 12-hour Clock + Optional SIM Name + Distinct Notification App Icons */}
            <div className="flex items-center gap-[0.25rem] leading-none min-w-0">
              <span className="tabular-nums tracking-tight leading-none mr-[0.125rem] text-[0.75rem] font-semibold shrink-0">
                {timeStr}
              </span>

              {cleanSimLabel && (
                <span className="text-[0.65625rem] font-semibold tracking-tight leading-none text-[#1c1e21]/85 truncate max-w-[3.75rem] mr-[0.0625rem]">
                  {cleanSimLabel}
                </span>
              )}

              {visibleNotifIcons.map((iconId) => (
                <StatusNotifGlyph
                  key={iconId}
                  id={iconId}
                  className="w-[0.75rem] h-[0.75rem] shrink-0 text-[#1c1e21]/90"
                />
              ))}

              {shouldShowOverflowDot && (
                <span className="w-[0.1875rem] h-[0.1875rem] rounded-full bg-[#1c1e21]/65 shrink-0" aria-hidden="true" />
              )}
            </div>

            {/* Right: Live Data Speed + VoLTE + Wi-Fi/Network + SIM Signal + Battery */}
            <div className="flex items-center gap-[0.25rem] leading-none shrink-0">
              {speedParts && (
                <span
                  className="inline-flex flex-col items-end justify-center leading-none tabular-nums text-[#1c1e21] min-w-[1.5rem] shrink-0"
                  aria-label={`Data speed ${speedParts.value} ${speedParts.unit}`}
                >
                  <span className="text-[0.53125rem] font-bold leading-[0.95] tracking-[-0.02em]">
                    {speedParts.value}
                  </span>
                  <span className="text-[0.4375rem] font-semibold leading-[0.95] tracking-[-0.02em] opacity-85">
                    {speedParts.unit}
                  </span>
                </span>
              )}

              {simNetworkPrefs.showVoLTE && !isOffline && (
                <span
                  className="inline-flex flex-col items-center justify-center leading-none text-[#1c1e21] shrink-0"
                  aria-label="VoLTE"
                >
                  <span className="text-[0.4375rem] font-extrabold leading-[0.92] tracking-[-0.02em]">
                    Vo
                  </span>
                  <span className="text-[0.40625rem] font-extrabold leading-[0.92] tracking-[-0.02em]">
                    LTE
                  </span>
                </span>
              )}

              {showWifiIcon && <StatusWifiIcon bars={liveNetwork.signalBars} />}

              {resolvedNetworkLabel && (
                <span className="text-[0.625rem] font-bold tracking-[-0.02em] leading-none text-[#1c1e21] shrink-0">
                  {resolvedNetworkLabel}
                </span>
              )}

              <StatusSignalBars
                simCount={simNetworkPrefs.simCount}
                bars={liveNetwork.signalBars}
                offline={isOffline}
                size="bar"
              />

              {/* Battery Icon + Percentage */}
              <StatusBatteryIcon
                pct={batteryPct}
                charging={batteryCharging}
                styleVariant={batteryStyle}
                size="bar"
              />
            </div>
          </div>
        )}

        {/* Active Screen Content */}
        <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
          {children}
        </div>

        {/* Android Bottom Navigation Bar (Square, Circle, Back matching reference video) */}
        {showBottomNavBar && (
          <div className="shrink-0 h-[2.125rem] bg-white text-[#5f6368] border-t border-black/[0.04] flex items-center select-none">
            <div className="w-full h-full grid grid-cols-3 items-center px-6">
              <button
                type="button"
                onClick={onPressRecents}
                aria-label="Recent apps"
                className="h-full flex items-center justify-center active:opacity-60"
              >
                <span className="w-[0.75rem] h-[0.75rem] rounded-[2px] border-[1.5px] border-current" />
              </button>
              <button
                type="button"
                onClick={onPressHome}
                aria-label="Home"
                className="h-full flex items-center justify-center active:opacity-60"
              >
                <span className="w-[0.8125rem] h-[0.8125rem] rounded-full border-[1.5px] border-current" />
              </button>
              <button
                type="button"
                onClick={onPressBack}
                aria-label="Back"
                className="h-full flex items-center justify-center active:opacity-60"
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="w-[0.8125rem] h-[0.8125rem]"
                >
                  <path d="M10.5 3.2 5.5 8l5 4.8" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
