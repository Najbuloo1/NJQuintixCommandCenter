import { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  value: number;
  formatter: (val: number) => string;
  className?: string;
  hideValue?: boolean;
  maskedText?: string;
  flashOnChange?: boolean;
}

export function AnimatedNumber({
  value,
  formatter,
  className = '',
  hideValue = false,
  maskedText = '••••••',
  flashOnChange = true,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const [flashClass, setFlashClass] = useState<string>('');
  const prevValueRef = useRef(value);
  const isFirstRender = useRef(true);

  useEffect(() => {
    const startVal = isFirstRender.current ? value * 0.88 : prevValueRef.current;
    const endVal = value;
    const diff = endVal - prevValueRef.current;

    if (!isFirstRender.current && flashOnChange && Math.abs(diff) > 1e-9) {
      setFlashClass(diff > 0 ? 'flash-up' : 'flash-down');
      const timer = window.setTimeout(() => setFlashClass(''), 780);
      prevValueRef.current = endVal;

      // Fast tween (~260ms) so live updates feel crisp without delaying data
      const duration = 260;
      const startTime = performance.now();
      let rafId = 0;

      const step = (now: number) => {
        const progress = Math.min(1, (now - startTime) / duration);
        const eased = 1 - (1 - progress) ** 3;
        setDisplayValue(startVal + (endVal - startVal) * eased);
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        }
      };
      rafId = requestAnimationFrame(step);

      return () => {
        window.clearTimeout(timer);
        cancelAnimationFrame(rafId);
      };
    }

    isFirstRender.current = false;
    prevValueRef.current = endVal;

    // Initial mount quick count-up (~380ms)
    const duration = 380;
    const startTime = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setDisplayValue(startVal + (endVal - startVal) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);

    return () => cancelAnimationFrame(rafId);
  }, [value, flashOnChange]);

  if (hideValue) {
    return <span className={`font-mono-num ${className}`}>{maskedText}</span>;
  }

  return (
    <span className={`font-mono-num inline-block ${flashClass} ${className}`}>
      {formatter(displayValue)}
    </span>
  );
}
