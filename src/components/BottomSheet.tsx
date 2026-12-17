import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  dark?: boolean;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  children,
  dark = false,
}) => {
  const [rendered, setRendered] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    const timer = setTimeout(() => setRendered(false), 220);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!rendered) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-end justify-center bg-black/50 backdrop-blur-[1px] ${
        open
          ? 'animate-[fadeIn_220ms_ease-out]'
          : 'pointer-events-none animate-[fadeOut_220ms_ease-in_forwards]'
      }`}
      onClick={open ? onClose : undefined}
    >
      <div
        className={`w-full sm:max-w-[416px] rounded-t-[1rem] shadow-2xl max-h-[84vh] flex flex-col ${
          open
            ? 'animate-[slideUp_280ms_cubic-bezier(0.22,1,0.36,1)]'
            : 'animate-[slideDown_220ms_cubic-bezier(0.4,0,1,1)_forwards]'
        } ${dark ? 'bg-[#1a2831] text-white' : 'bg-white text-[#1c1e21]'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="relative flex items-center justify-center px-[3rem] pt-[1rem] pb-[0.625rem] shrink-0">
            <h2 className="text-[1.0625rem] font-medium tracking-tight text-center truncate">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={`absolute right-[0.75rem] w-[2rem] h-[2rem] flex items-center justify-center rounded-full ${
                dark ? 'hover:bg-white/10 text-white/80' : 'hover:bg-black/5 text-[#4b4f56]'
              }`}
            >
              <X className="w-[1.25rem] h-[1.25rem] stroke-[1.8]" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto overscroll-contain pb-[1.25rem]">{children}</div>
      </div>
    </div>
  );
};
