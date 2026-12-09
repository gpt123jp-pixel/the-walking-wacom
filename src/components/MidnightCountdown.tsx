import React, { useEffect, useState } from 'react';
import { BAC_NINH_TIMEZONE } from '../config/gameRules';
import { getBacNinhMidnightCountdown } from '../utils/scoring';

interface MidnightCountdownProps {
  timezone?: string;
}

/**
 * Lightweight self-contained 1-second countdown component (HH:mm:ss until 00:00 GMT+7).
 * Isolates the 1-second interval here so the root App tree does not re-render every second.
 */
export const MidnightCountdown: React.FC<MidnightCountdownProps> = React.memo(
  ({ timezone = BAC_NINH_TIMEZONE }) => {
    const [countdown, setCountdown] = useState<string>(() =>
      getBacNinhMidnightCountdown(timezone)
    );

    useEffect(() => {
      setCountdown(getBacNinhMidnightCountdown(timezone));
      const id = window.setInterval(() => {
        setCountdown(getBacNinhMidnightCountdown(timezone));
      }, 1000);
      return () => window.clearInterval(id);
    }, [timezone]);

    return <>{countdown}</>;
  }
);

MidnightCountdown.displayName = 'MidnightCountdown';
