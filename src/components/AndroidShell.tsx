import React, { useEffect, useId, useState } from 'react';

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
  onPressRecents?: () => void;
  onPressHome?: () => void;
  onPressBack?: () => void;
}

interface NetworkInfoLike {
  effectiveType?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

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
  onPressRecents,
  onPressHome,
  onPressBack,
}) => {
  const [timeStr, setTimeStr] = useState(() => formatDeviceTime12h(new Date()));
  const [networkLabel, setNetworkLabel] = useState<string>('5G');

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

  useEffect(() => {
    const nav = navigator as unknown as { connection?: NetworkInfoLike };
    const conn = nav.connection;

    const updateNetwork = () => {
      if (conn?.effectiveType) {
        const et = conn.effectiveType;
        setNetworkLabel(et === '4g' ? '5G' : et.toUpperCase());
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') updateNetwork();
    };

    updateNetwork();
    conn?.addEventListener?.('change', updateNetwork);
    window.addEventListener('online', updateNetwork);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      conn?.removeEventListener?.('change', updateNetwork);
      window.removeEventListener('online', updateNetwork);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const visibleNotifIcons = statusNotifIcons.slice(0, 4);
  const shouldShowOverflowDot = showNotifMoreDot || statusNotifIcons.length > 4;

  const statusBarBg = isDarkTheme ? 'bg-white text-[#1c1e21]' : 'bg-transparent text-[#1c1e21]';

  const lightCanvasStyle: React.CSSProperties | undefined = isDarkTheme
    ? undefined
    : {
        backgroundColor: '#e9edf5',
        backgroundImage:
          'radial-gradient(ellipse 58% 36% at 0% 10%, #f5e1ed 0%, rgba(245, 225, 237, 0) 76%), radial-gradient(ellipse 52% 32% at 5% 28%, #f2e3ee 0%, rgba(242, 227, 238, 0) 74%), radial-gradient(ellipse 54% 34% at 48% 12%, #ebe4f6 0%, rgba(235, 228, 246, 0) 74%), radial-gradient(ellipse 62% 44% at 100% 14%, #dfe8fb 0%, rgba(223, 232, 251, 0) 76%), radial-gradient(ellipse 54% 38% at 96% 36%, #e1e9ff 0%, rgba(225, 233, 255, 0) 74%), radial-gradient(ellipse 60% 34% at 15% 88%, #efe9f2 0%, rgba(239, 233, 242, 0) 74%), linear-gradient(180deg, #ede4f4 0%, #e7e5f7 28%, #e8ebf7 46%, #e9edf5 66%, #eeebf4 100%)',
      };

  return (
    <div
      className={`h-[100dvh] w-full flex justify-center overflow-hidden ${
        isDarkTheme ? 'bg-[#1a2831] sm:bg-[#131d24]' : 'bg-[#e9edf5] sm:bg-[#dce1ec]'
      }`}
    >
      <div
        className={`relative w-full h-[100dvh] sm:max-w-[416px] flex flex-col overflow-hidden sm:shadow-[0_10px_36px_rgba(16,24,40,0.12)] ${
          isDarkTheme ? 'bg-[#1a2831]' : 'bg-[#e9edf5]'
        }`}
        style={lightCanvasStyle}
      >
        {/* Android Status Bar */}
        {showTopStatusBar && (
          <div
            className={`shrink-0 h-[2.0625rem] px-[1.125rem] flex items-center justify-between text-[0.75rem] font-semibold select-none ${statusBarBg}`}
          >
            {/* Left: 12-hour Clock + Distinct Notification App Icons */}
            <div className="flex items-center gap-[0.3125rem] leading-none min-w-0">
              <span className="tabular-nums tracking-tight leading-none mr-[0.125rem] text-[0.75rem] font-semibold shrink-0">
                {timeStr}
              </span>

              {visibleNotifIcons.map((iconId) => (
                <StatusNotifGlyph
                  key={iconId}
                  id={iconId}
                  className="w-[0.78125rem] h-[0.78125rem] shrink-0 text-[#1c1e21]/90"
                />
              ))}

              {shouldShowOverflowDot && (
                <span className="w-[0.1875rem] h-[0.1875rem] rounded-full bg-[#1c1e21]/65 shrink-0" aria-hidden="true" />
              )}
            </div>

            {/* Right: 5G + Dual Signal + Battery + Percentage */}
            <div className="flex items-center gap-[0.3125rem] leading-none shrink-0">
              <span className="text-[0.65625rem] font-semibold tracking-tight leading-none text-[#1c1e21]">
                {networkLabel}
              </span>

              {/* Primary Cellular Signal Bars */}
              <svg viewBox="0 0 14 11" fill="currentColor" aria-label="Signal strength" className="w-[0.78125rem] h-[0.625rem] shrink-0">
                <rect x="0.5" y="7.5" width="2" height="3" rx="0.4" />
                <rect x="4" y="5.5" width="2" height="5" rx="0.4" />
                <rect x="7.5" y="3" width="2" height="7.5" rx="0.4" />
                <rect x="11" y="0.5" width="2" height="10" rx="0.4" opacity="0.35" />
              </svg>

              {/* Secondary Signal Bars */}
              <svg viewBox="0 0 11 11" fill="currentColor" aria-label="Mobile network" className="w-[0.59375rem] h-[0.625rem] shrink-0">
                <rect x="0.5" y="7" width="2" height="3.5" rx="0.4" opacity="0.4" />
                <rect x="4" y="4.5" width="2" height="6" rx="0.4" opacity="0.4" />
                <rect x="7.5" y="2" width="2" height="8.5" rx="0.4" opacity="0.4" />
              </svg>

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
