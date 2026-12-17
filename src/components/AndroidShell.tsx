import React, { useEffect, useState } from 'react';

interface AndroidShellProps {
  children: React.ReactNode;
  isDarkTheme?: boolean;
  showTopStatusBar?: boolean;
  showBottomNavBar?: boolean;
  onPressRecents?: () => void;
  onPressHome?: () => void;
  onPressBack?: () => void;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export const AndroidShell: React.FC<AndroidShellProps> = ({
  children,
  isDarkTheme = false,
  showTopStatusBar = true,
  showBottomNavBar = true,
  onPressRecents,
  onPressHome,
  onPressBack,
}) => {
  const [timeStr, setTimeStr] = useState(() => {
    const d = new Date();
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  });
  const [batteryPct, setBatteryPct] = useState<number>(59);
  const [networkLabel, setNetworkLabel] = useState<string>('5G');

  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      setTimeStr(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));
    };
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<BatteryManagerLike>;
      connection?: { effectiveType?: string };
    };

    let batteryRef: BatteryManagerLike | null = null;
    const handleBatteryChange = () => {
      if (batteryRef) {
        setBatteryPct(Math.round(batteryRef.level * 100));
      }
    };

    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat) => {
          batteryRef = bat;
          setBatteryPct(Math.round(bat.level * 100));
          bat.addEventListener?.('levelchange', handleBatteryChange);
        })
        .catch(() => {});
    }

    if (nav.connection?.effectiveType) {
      const et = nav.connection.effectiveType;
      setNetworkLabel(et === '4g' ? '5G' : et.toUpperCase());
    }

    return () => {
      batteryRef?.removeEventListener?.('levelchange', handleBatteryChange);
    };
  }, []);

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
            className={`shrink-0 h-[1.875rem] px-[1.125rem] flex items-center justify-between text-[0.75rem] font-semibold select-none ${statusBarBg}`}
          >
            {/* Left: Clock + Notification App Icons */}
            <div className="flex items-center gap-[0.3125rem] leading-none">
              <span className="tabular-nums tracking-tight leading-none mr-[0.125rem] text-[0.75rem] font-semibold">
                {timeStr}
              </span>

              {/* Facebook */}
              <svg viewBox="0 0 24 24" fill="#1c1e21" aria-hidden="true" className="w-[0.75rem] h-[0.75rem] shrink-0">
                <path d="M12 2C6.477 2 2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.879V14.89h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.989C18.343 21.129 22 16.99 22 12c0-5.523-4.477-10-10-10z" />
              </svg>

              {/* Instagram */}
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="w-[0.71875rem] h-[0.71875rem] shrink-0 text-[#1c1e21]/85">
                <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="2.1" />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" />
              </svg>

              {/* Instagram / Message notification icon */}
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="w-[0.71875rem] h-[0.71875rem] shrink-0 text-[#1c1e21]/80">
                <rect x="3" y="3" width="18" height="18" rx="4.5" stroke="currentColor" strokeWidth="1.9" />
                <circle cx="12" cy="12" r="3.8" stroke="currentColor" strokeWidth="1.9" />
                <circle cx="17.2" cy="6.8" r="1.15" fill="currentColor" />
              </svg>

              {/* Notification dot */}
              <span className="w-[0.1875rem] h-[0.1875rem] rounded-full bg-[#1c1e21]/65 shrink-0" aria-hidden="true" />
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
              <div className="flex items-center gap-[0.21875rem] shrink-0">
                <svg
                  viewBox="0 0 24 12"
                  fill="none"
                  aria-label={`Battery ${batteryPct}%`}
                  className="w-[1.25rem] h-[0.65625rem] shrink-0"
                >
                  <rect
                    x="0.75"
                    y="1"
                    width="19.5"
                    height="10"
                    rx="2"
                    stroke="currentColor"
                    strokeOpacity="0.75"
                    strokeWidth="1.3"
                  />
                  <rect
                    x="2.2"
                    y="2.4"
                    width={Math.max(2, (16.6 * Math.max(8, Math.min(100, batteryPct))) / 100)}
                    height="7.2"
                    rx="0.9"
                    fill="#3c4043"
                  />
                  <rect
                    x="21.2"
                    y="4"
                    width="1.8"
                    height="4"
                    rx="0.7"
                    fill="currentColor"
                    fillOpacity="0.7"
                  />
                </svg>
                <span className="text-[0.6875rem] font-medium tabular-nums leading-none text-[#1c1e21]">
                  {batteryPct}
                </span>
              </div>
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
