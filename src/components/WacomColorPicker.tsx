import React from 'react';
import { Check } from 'lucide-react';
import { WACOM_CHART_COLORS } from '../config/gameRules';

interface WacomColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  size?: 'sm' | 'md';
  label?: string;
}

export const WacomColorPicker: React.FC<WacomColorPickerProps> = ({
  value,
  onChange,
  size = 'sm',
  label,
}) => {
  const activeHex = value.trim().toUpperCase();
  const btnSize = size === 'md' ? 'w-8 h-8' : 'w-6 h-6';
  const iconSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      {label && <span className="text-xs font-medium text-ink-muted">{label}</span>}
      <div
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-surface-sub border border-line"
        role="radiogroup"
        aria-label={label || 'Chọn màu cột biểu đồ Wacom'}
      >
        {WACOM_CHART_COLORS.map((swatch) => {
          const isSelected = activeHex === swatch.hex.toUpperCase();
          const isLightColor = swatch.hex.toUpperCase() === '#F9D00E';
          return (
            <button
              key={swatch.hex}
              type="button"
              role="radio"
              aria-checked={isSelected}
              title={`${swatch.label} (${swatch.hex})`}
              aria-label={swatch.label}
              onClick={() => onChange(swatch.hex)}
              style={{ backgroundColor: swatch.hex }}
              className={`${btnSize} rounded-full flex items-center justify-center cursor-pointer transition-transform ${
                isSelected
                  ? 'ring-2 ring-offset-2 ring-offset-surface-sub ring-ink scale-110 shadow-sm'
                  : 'opacity-80 hover:opacity-100 hover:scale-105'
              }`}
            >
              {isSelected && (
                <Check
                  className={`${iconSize} ${isLightColor ? 'text-[#0F1115]' : 'text-white'}`}
                  strokeWidth={3}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
